// E2E check for the WP Editor batch's logins (bg.js editOnMarkets /
// editorLogin). No editor account and no staging API: bg.js's fetch is
// stubbed as test-tw's API and page, whose "server" takes one login cookie
// only — the one its own login sets.
//   1. the jar holds a login cookie that names the editor and hasn't
//      expired, but the server has dropped that login: the page shows no
//      editor, so the market is logged in for real (one code) and its
//      editor opens.
//   2. the server shows no editor even to a fresh login (the account isn't
//      one on that market): "not logged in", once — no login loop, no
//      second code.
//
// Loads real staging URLs (any response will do — only the tabs matter).
// Setup once: npm install && npx playwright install chromium
// Usage: node test_wpe_login.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");

const HOST = "test-tw.buynship.com";
const BASIC = require("./rules.json").find((r) => r.id === 4).action
  .requestHeaders[0].value;
const ADMIN_BAR = `<div id="wpadminbar"><ul><li id='wp-admin-bar-edit'><a class='ab-item' href='https://${HOST}/wp-admin/post.php?post=1&#038;action=edit'>Edit Page</a></li></ul></div>`;
const cookieValue = (token) =>
  encodeURIComponent(`ed|9999999999|${token}|hmac`);

runIncognitoTest(async ({ ext, worker, sleep }) => {
  // tw already "logged in" as the editor, as far as the jar can tell
  await ext.evaluate(
    async ({ HOST, value }) => {
      await chrome.storage.local.set({
        wpeAccount: { email: "e@x", usernames: { [HOST]: "ed" } },
      });
      await chrome.cookies.set({
        url: `https://${HOST}/`,
        name: "wordpress_logged_in_e2e",
        value,
        secure: true,
      });
    },
    { HOST, value: cookieValue("dropped") },
  );
  const { winId, tabId } = await ext.evaluate(async (url) => {
    const win = await chrome.windows.create({ url, focused: true });
    return { winId: win.id, tabId: win.tabs[0].id };
  }, `https://${HOST}/terms/`);

  // right before each run: Chrome restarts an idle worker, stub and all —
  // so what the "server" remembers lives in storage.session (t_codes: codes
  // asked for; t_blind: it shows no editor to anyone) and the jar
  const stub = async () =>
    (await worker()).evaluate(
      ({ HOST, ADMIN_BAR, live }) => {
        globalThis.realFetch ??= fetch;
        const json = (status, body) =>
          new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        const cookie = {
          url: `https://${HOST}/`,
          name: "wordpress_logged_in_e2e",
        };
        globalThis.fetch = async (url, opts = {}) => {
          url = String(url);
          if (!url.startsWith(`https://${HOST}/`))
            return globalThis.realFetch(url, opts);
          const { t_codes = 0, t_blind } = await chrome.storage.session.get([
            "t_codes",
            "t_blind",
          ]);
          const loggedIn = (await chrome.cookies.get(cookie))?.value === live;
          if (url.includes("?format=json"))
            return new Response(loggedIn && !t_blind ? ADMIN_BAR : "<html>");
          const path = new URL(url).pathname.replace("/api", "");
          if (path === "/users/request-email-otp") {
            await chrome.storage.session.set({ t_codes: t_codes + 1 });
            return json(200, {});
          }
          if (path === "/users/email-otp")
            return json(200, { data: { token: "t" } });
          if (path === "/sessions") {
            await chrome.cookies.set({
              ...cookie,
              value: live,
              secure: true,
              httpOnly: true,
            });
            return json(200, { data: {} });
          }
          if (path === "/users/me")
            return loggedIn
              ? json(200, { data: { user_id: "ed" } })
              : json(401, {});
          return json(404, {});
        };
      },
      { HOST, ADMIN_BAR, live: cookieValue("live") },
    );
  // the batch message the card's button sends, any code asked for on the
  // way typed as the code screen sends it; resolves the batch's results
  const run = async () => {
    await stub();
    await ext.evaluate(
      async ({ tabId, winId, BASIC }) => {
        const { wpeAccount: account } =
          await chrome.storage.local.get("wpeAccount");
        window.batch = chrome.runtime.sendMessage({
          editOnMarkets: {
            env: "staging",
            markets: ["tw"],
            path: "/terms/",
            account,
            basic: BASIC,
            tabId,
            windowId: winId,
          },
        });
        window.batch.then(() => (window.batchDone = true));
        window.batchDone = false;
      },
      { tabId, winId, BASIC },
    );
    for (let i = 0; i < 80; i++) {
      await sleep(250);
      const done = await ext.evaluate(async () => {
        if (window.batchDone) return true;
        if ((await chrome.storage.session.get("loginWait")).loginWait)
          chrome.runtime.sendMessage({ loginCode: "123456" }).catch(() => {});
        return false;
      });
      if (done) break;
    }
    const reply = await ext.evaluate(() =>
      window.batchDone ? window.batch : null,
    );
    return reply?.result?.results ?? reply;
  };
  const codes = () =>
    ext.evaluate(
      async () => (await chrome.storage.session.get("t_codes")).t_codes ?? 0,
    );

  // 1.
  const dropped = await run();
  const codesAfterDropped = await codes();
  console.log("a dropped login:", JSON.stringify(dropped), codesAfterDropped);

  // 2.
  await ext.evaluate(() => chrome.storage.session.set({ t_blind: true }));
  const blind = await run();
  const codesAfterBlind = await codes();
  console.log("no editor there:", JSON.stringify(blind), codesAfterBlind);

  const checks = {
    "a login the server dropped is made again, and the editor opens":
      dropped?.[0]?.post === "1" && codesAfterDropped === 1,
    "a market that shows no editor to a fresh login is reported, once":
      blind?.[0]?.error === "not logged in" && codesAfterBlind === 1,
  };
  for (const [name, ok] of Object.entries(checks))
    console.log(`${ok ? "✓" : "✗"} ${name}`);
  return Object.values(checks).every(Boolean);
});
