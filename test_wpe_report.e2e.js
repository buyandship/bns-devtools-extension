// E2E check for where the WP Editor card's last report lives: over the tab
// it ran from, until that tab navigates or reloads — then nowhere, not even
// back on the page. No editor account needed: bg.js's fetch is stubbed to
// answer as a logged-in market would (admin bar with an Edit link), and the
// jar holds a login cookie for the saved editor's username, so no login
// runs. The run itself is the real card's button in the real popup.
//   1. run from the popup: the report shows; the editor opens in a new
//      background tab. Switching to that tab and back, and that tab
//      navigating, leave it — a reopened popup still shows it. A popup over
//      another tab doesn't.
//   2. the tab reloads: dropped.
//   3. the tab goes to another page: dropped, and still gone back on the
//      first page (a reopened popup shows the hint).
//   4. runs from two tabs at once: each tab keeps its own report.
//   5. the tab navigates while batch A is still running, then starts batch
//      B: A's report is never kept (not even while B runs), B's is.
//
// Loads real staging URLs (any response will do — only the tabs matter).
// Setup once: npm install && npx playwright install chromium
// Usage: node test_wpe_report.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");
const { MARKETS } = require("./site-scope");

const HOST = "test-tw.buynship.com";
const PAGE = `https://${HOST}/terms/`;
const OTHER = `https://${HOST}/pricing/`;
const BASIC = require("./rules.json").find((r) => r.id === 4).action
  .requestHeaders[0].value;
// what a market's page answers an editor with (an old-template page)
const ADMIN_BAR = `<div id="wpadminbar"><ul><li id='wp-admin-bar-edit'><a class='ab-item' href='https://${HOST}/wp-admin/post.php?post=1&#038;action=edit'>Edit Page</a></li></ul></div>`;

runIncognitoTest(async ({ ext, openPopup, worker, sleep }) => {
  // the card shown, tw alone ticked, and tw already logged in as the editor
  await ext.evaluate(
    async ({ HOST, excluded }) => {
      await chrome.storage.local.set({
        showWpe: true,
        wpeExcluded: excluded,
        wpeAccount: {
          email: "e@x",
          password: "p",
          usernames: { [HOST]: "ed" },
        },
      });
      await chrome.cookies.set({
        url: `https://${HOST}/`,
        name: "wordpress_logged_in_e2e",
        value: encodeURIComponent("ed|9999999999|token|hmac"),
        secure: true,
      });
    },
    { HOST, excluded: MARKETS.map(([c]) => c).filter((c) => c !== "tw") },
  );
  const { winId, tabId } = await ext.evaluate(async (url) => {
    const win = await chrome.windows.create({ url, focused: true });
    return { winId: win.id, tabId: win.tabs[0].id };
  }, PAGE);

  // right before each run: Chrome restarts an idle worker, stub and all.
  // gated: each page fetch waits for a releaseFetch(), so a batch can be
  // held open while the tab moves
  const stubFetch = async (gated = false) =>
    (await worker()).evaluate(
      ({ body, gated }) => {
        const held = [];
        // the page fetches only: chrome.action.setIcon fetches its icon
        // through this too, on every tab navigation
        globalThis.realFetch ??= fetch;
        globalThis.fetch = (url, ...rest) =>
          !String(url).includes("?format=json")
            ? realFetch(url, ...rest)
            : gated
              ? new Promise((r) => held.push(() => r(new Response(body))))
              : Promise.resolve(new Response(body));
        globalThis.releaseFetch = async () => {
          while (!held.length) await new Promise((r) => setTimeout(r, 50));
          held.shift()();
        };
      },
      { body: ADMIN_BAR, gated },
    );
  const releaseFetch = async () =>
    (await worker()).evaluate(() => globalThis.releaseFetch());
  // a tab settled on a page, and bg.js's onUpdated handler with it
  const settle = async (id = tabId) => {
    for (let i = 0; i < 80; i++) {
      await sleep(250);
      const status = await ext.evaluate(
        async (id) => (await chrome.tabs.get(id)).status,
        id,
      );
      if (status === "complete") break;
    }
    await sleep(500);
  };
  const tabs = (call, ...args) =>
    ext.evaluate(({ call, args }) => chrome.tabs[call](...args), {
      call,
      args,
    });
  const go = async (url, id = tabId) => {
    await tabs("update", id, { url });
    await settle(id);
  };
  // a tab's report as bg.js keeps it (wpeReportKey: the extension page is
  // popup.html, which loads site-scope.js)
  const kept = (id = tabId) =>
    ext.evaluate(async (id) => {
      const key = wpeReportKey(id);
      return (await chrome.storage.session.get(key))[key] ?? null;
    }, id);
  // a finished run's report for the tab
  const seed = () =>
    ext.evaluate(
      (tabId) =>
        chrome.storage.session.set({
          [wpeReportKey(tabId)]: {
            env: "staging",
            path: "/terms/",
            results: [{ market: "tw", post: "1" }],
          },
        }),
      tabId,
    );
  // the batch message the card's button sends, its reply left on the
  // extension page as window[name]
  const send = (name, id, path) =>
    ext.evaluate(
      async ({ name, id, path, winId, BASIC }) => {
        const { wpeAccount: account } =
          await chrome.storage.local.get("wpeAccount");
        window[name] = chrome.runtime.sendMessage({
          editOnMarkets: {
            env: "staging",
            markets: ["tw"],
            path,
            account,
            basic: BASIC,
            tabId: id,
            windowId: winId,
          },
        });
      },
      { name, id, path, winId, BASIC },
    );
  const reply = (name) => ext.evaluate((name) => window[name], name);
  const slot = `({
    summary: document.querySelector('#wpe-summary').textContent,
    report: document.querySelector('#wpe-msg').classList.contains('report'),
    msg: document.querySelector('#wpe-msg').textContent,
  })`;
  // the card's status slot in a popup opened over the window's active tab,
  // optionally after pressing the card's button
  const card = async ({ run = false } = {}) => {
    const popup = await openPopup(winId);
    let seen;
    for (let i = 0; i < 20; i++) {
      seen = await popup.evaluate(slot);
      if (seen.summary) break;
      await sleep(250);
    }
    if (run) {
      await popup.evaluate("document.querySelector('#wpe-go').click()");
      for (let i = 0; i < 60; i++) {
        await sleep(250);
        seen = await popup.evaluate(slot);
        if (seen.report) break;
      }
    }
    await popup.evaluate("window.close()").catch(() => {});
    await sleep(500);
    return seen;
  };

  // 1.
  await settle();
  await stubFetch();
  const ran = await card({ run: true });
  console.log("after the run:", JSON.stringify(ran));
  const opened = await ext.evaluate(
    async ({ winId, tabId }) =>
      (await chrome.tabs.query({ windowId: winId }))
        .filter((t) => t.id !== tabId)
        .map((t) => ({ id: t.id, url: t.pendingUrl || t.url })),
    { winId, tabId },
  );
  console.log("opened:", JSON.stringify(opened));
  const editor = opened[0]?.id;
  if (editor) {
    await tabs("update", editor, { active: true });
    await go(OTHER, editor);
  }
  const overOther = await card();
  await tabs("update", tabId, { active: true });
  await sleep(500);
  const reopened = await card();
  console.log("over the other tab:", JSON.stringify(overOther));
  console.log("reopened over its tab:", JSON.stringify(reopened));

  // 2.
  await tabs("reload", tabId);
  await settle();
  const reloaded = await kept();

  // 3.
  await seed();
  await go(OTHER);
  const moved = await kept();
  await go(PAGE);
  const back = await card();
  console.log("back on the page:", JSON.stringify(back));

  // 4. the other tab is the one the first run opened
  await stubFetch();
  await send("ownA", tabId, "/terms/");
  await send("ownB", editor, "/pricing/");
  await reply("ownA");
  await reply("ownB");
  const own = { a: await kept(), b: await kept(editor) };
  console.log("two tabs:", JSON.stringify(own));

  // 5. each batch has one page fetch, held until released
  await stubFetch(true);
  await send("runA", tabId, "/terms/");
  await go(OTHER);
  await send("runB", tabId, "/pricing/");
  await releaseFetch();
  await reply("runA");
  const duringB = await kept();
  await releaseFetch();
  await reply("runB");
  const afterB = await kept();
  console.log("moved mid-batch:", JSON.stringify({ duringB, afterB }));

  const checks = {
    "the run reports in the popup":
      ran.report && ran.msg.includes("✓ 1 opened"),
    "the editor opened in a new tab": opened.length === 1,
    "not shown over another tab": !overOther.report,
    "still shown over its tab after the popup closed":
      reopened.report && reopened.msg.includes("✓ 1 opened"),
    "dropped on a reload": !reloaded,
    "dropped on another page": !moved,
    "still gone back on the page": !back.report,
    "each tab keeps its own report":
      own.a?.path === "/terms/" && own.b?.path === "/pricing/",
    "a batch the tab moved during keeps no report": duringB === null,
    "the run started after the move keeps its own":
      afterB?.path === "/pricing/",
  };
  for (const [name, ok] of Object.entries(checks))
    console.log(`${ok ? "✓" : "✗"} ${name}`);
  return Object.values(checks).every(Boolean);
});
