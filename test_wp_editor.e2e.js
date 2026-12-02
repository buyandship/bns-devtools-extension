// E2E check for the WP Editor card, against REAL staging, logged in as a
// WordPress editor account. The harness profile starts logged in nowhere
// and its headless browser can't sign in to Google, so the first batch's
// Google sign-in window is sent straight back with a token made in your own
// browser: this prints the link for it and asks for the address it lands on.
// The real popup over an INCOGNITO staging tab locks the card — the editors
// would open in the regular profile's jar. Then, from the
// regular-profile extension page, with the editor account saved in storage
// as the card saves it, the batch message the card's button sends:
//   1. a page that exists on staging, hk and tw selected (my left out):
//      the one token — made for hk — logs the editor in on both, the login
//      cookie lands on each host, and one editor tab per page (hk has two)
//      opens at
//      post.php?post=…&action=edit, all in one group titled
//      "WP edit · <path> · staging", the source tab still active (the popup
//      stays open to show the report); none for my.
//   2. the same batch again: the markets are already logged in as the
//      editor (their usernames, taught by the 1st logins), so no login
//      happens — the login cookie values are unchanged.
//   3. a path that exists nowhere: "no page" (admin bar, no Edit item).
//   4. the source tab closed mid-batch: the editors still open, grouped, at
//      the end of the window, and the report is kept.
//
// Needs the editor account (not in the default test:e2e chain):
//   BNS_TEST_EDITOR_EMAIL=… npm run test:wp-editor
// and a browser signed in to that Google account, for the token
// (BNS_TEST_GOOGLE_TOKEN=… skips the question; a token lasts an hour).
// Usage: node test_wp_editor.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error (incl. missing env).
const { isDeepStrictEqual } = require("util");
const readline = require("readline/promises");
const { runIncognitoTest } = require("./e2e_harness");
const { WP_LOGIN } = require("./site-scope");

const EMAIL = process.env.BNS_TEST_EDITOR_EMAIL;
const BASIC = require("./rules.json").find((r) => r.id === 4).action
  .requestHeaders[0].value;
const PATH = "/terms/"; // exists on every staging market (probed 2026-11)
const SELECTED = ["hk", "tw"];
const LEFT_OUT = "my";

if (!EMAIL) {
  console.error("HARNESS ERROR: set BNS_TEST_EDITOR_EMAIL");
  process.exit(2);
}

runIncognitoTest(async ({ ext, sitePage, openPopup, worker, sleep }) => {
  await ext.evaluate(
    (wpeAccount) => chrome.storage.local.set({ showWpe: true, wpeAccount }),
    { email: EMAIL },
  );
  // in scope for the card in every way but incognito
  await sitePage.goto(`https://test-tw.buynship.com${PATH}`, {
    waitUntil: "commit",
  });
  const popup = await openPopup();
  let lock;
  for (let i = 0; i < 20; i++) {
    lock = await popup.evaluate(`({
      summary: document.querySelector('#wpe-summary').textContent,
      na: document.querySelector('#wpe').classList.contains('na'),
      hidden: document.querySelector('#wpe').hidden,
      go: document.querySelector('#wpe-go').disabled,
    })`);
    if (lock.summary) break;
    await sleep(250);
  }
  console.log("incognito card:", JSON.stringify(lock));

  // loaded before the first click, as under a real popup: bg.js drops a
  // tab's report on any load event, and the page fires them until complete
  const winId = await ext.evaluate(async (url) => {
    const win = await chrome.windows.create({ url });
    while (
      (await chrome.tabs.query({ windowId: win.id }))[0].status !== "complete"
    )
      await new Promise((r) => setTimeout(r, 250));
    return win.id;
  }, `https://test-tw.buynship.com${PATH}`);

  // one batch as the card's button sends it (the account as saved now), then
  // what a user could see: tabs, their group, the hosts' login cookies
  const batch = (path, markets) =>
    ext.evaluate(
      async ({ path, markets, BASIC, winId, WP_LOGIN }) => {
        const wpLogin = new RegExp(WP_LOGIN);
        const [source] = await chrome.tabs.query({ windowId: winId });
        const { wpeAccount: account } =
          await chrome.storage.local.get("wpeAccount");
        const reply = await chrome.runtime.sendMessage({
          editOnMarkets: {
            env: "staging",
            markets,
            path,
            account,
            basic: BASIC,
            tabId: source.id,
            windowId: winId,
          },
        });
        // the popup stays open over it only while it's still active
        const sourceActive = (await chrome.tabs.get(source.id)).active;
        const tabs = (await chrome.tabs.query({ windowId: winId }))
          .filter((t) => t.id !== source.id)
          .map((t) => ({
            id: t.id,
            url: t.pendingUrl || t.url,
            groupId: t.groupId,
          }));
        const groups = [...new Set(tabs.map((t) => t.groupId))];
        const titles = await Promise.all(
          groups
            .filter((g) => g !== -1)
            .map(async (g) => (await chrome.tabGroups.get(g)).title),
        );
        const cookies = {};
        for (const m of ["hk", "tw", "sg", "my"])
          cookies[m] = (
            await chrome.cookies.getAll({
              url: `https://test-${m}.buynship.com/`,
            })
          )
            .filter((c) => wpLogin.test(c.name))
            .map((c) => c.value);
        // leave the window as it was for the next batch
        if (tabs.length) await chrome.tabs.remove(tabs.map((t) => t.id));
        // kept for the next popup over the source tab: a click away
        // mid-batch closes this one (wpeReportKey: the extension page is
        // popup.html, which loads site-scope.js)
        const key = wpeReportKey(source.id);
        const kept = (await chrome.storage.session.get(key))[key];
        return {
          reply,
          sourceActive,
          tabs,
          groups,
          titles,
          cookies,
          kept,
          usernames: account?.usernames, // as sent (diagnostics only)
        };
      },
      { path, markets, BASIC, winId, WP_LOGIN: WP_LOGIN.source },
    );

  // The token bg.js's Google sign-in window would come back with, made in
  // your own browser with the storefront's staging client (GOOGLE_CLIENT in
  // bg.js) — the page it lands on logs that browser in on test-hk and then
  // takes the token out of the address, so the address is copied at once
  let token = process.env.BNS_TEST_GOOGLE_TOKEN;
  if (!token) {
    const link = await (
      await worker()
    ).evaluate(
      (email) =>
        `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
          client_id: GOOGLE_CLIENT.staging,
          redirect_uri:
            "https://test-hk.buynship.com/?panel=login&status=google-login-success",
          response_type: "token",
          scope: "https://www.googleapis.com/auth/userinfo.email",
          login_hint: email,
        })}`,
      EMAIL,
    );
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const pasted = await rl.question(
      `Open this link, signed in to Google as ${EMAIL}:\n\n${link}\n\nCopy the address it lands on at once (the page removes the token after a few seconds) and paste it here, or the access_token alone: `,
    );
    rl.close();
    token = /access_token=([^&\s]+)/.exec(pasted)?.[1] ?? pasted.trim();
  }
  // right before each batch: Chrome restarts an idle worker, stub and all
  const signedIn = async () =>
    (await worker()).evaluate((token) => {
      globalThis.realCreate ??= chrome.windows.create.bind(chrome.windows);
      chrome.windows.create = (opts) =>
        globalThis.realCreate(
          String(opts.url).startsWith("https://accounts.google.com/")
            ? {
                ...opts,
                url: `${new URL(opts.url).searchParams.get("redirect_uri")}#access_token=${token}`,
              }
            : opts,
        );
    }, token);

  await signedIn();
  const first = await batch(PATH, SELECTED);
  console.log("1st reply:", JSON.stringify(first.reply));
  console.log("1st tabs:", JSON.stringify(first.tabs.map((t) => t.url)));
  console.log("1st groups:", first.groups, first.titles);
  // the login cookies' shape, token and hmac redacted: username|expiry is
  // what the skip check reads (wpUsername)
  const shape = (cookies) =>
    Object.entries(cookies)
      .map(([m, values]) => {
        const parts = values.map((v) => {
          const f = decodeURIComponent(v).split("|");
          return `${f[0]}|${f[1]}|…(${f.length} fields)`;
        });
        return `${m}: ${parts.join(", ") || "none"}`;
      })
      .join("; ");
  console.log("1st login cookies:", shape(first.cookies));
  const second = await batch(PATH, SELECTED);
  console.log("2nd reply:", JSON.stringify(second.reply));
  console.log(
    "2nd sent usernames:",
    JSON.stringify(second.usernames) ?? "(none learned)",
  );
  console.log("2nd login cookies:", shape(second.cookies));
  const nowhere = await batch("/zz-bns-devtools-e2e-nowhere/", SELECTED);
  console.log("nowhere reply:", JSON.stringify(nowhere.reply));
  // Last, it costs the window its source tab: closed right after the batch
  // is sent — bg.js looks the tab up only after the page fetch, so it is
  // gone by then. A second tab keeps the window open.
  const closed = await ext.evaluate(
    async ({ path, markets, BASIC, winId }) => {
      const [source] = await chrome.tabs.query({ windowId: winId });
      await chrome.tabs.create({ windowId: winId, active: false });
      const { wpeAccount: account } =
        await chrome.storage.local.get("wpeAccount");
      const pending = chrome.runtime.sendMessage({
        editOnMarkets: {
          env: "staging",
          markets,
          path,
          account,
          basic: BASIC,
          tabId: source.id,
          windowId: winId,
        },
      });
      await chrome.tabs.remove(source.id);
      const reply = await pending;
      const tabs = (await chrome.tabs.query({ windowId: winId })).map((t) => ({
        url: t.pendingUrl || t.url,
        groupId: t.groupId,
      }));
      const key = wpeReportKey(source.id);
      const kept = (await chrome.storage.session.get(key))[key];
      return { reply, tabs, kept };
    },
    { path: PATH, markets: SELECTED, BASIC, winId },
  );
  console.log("closed-tab reply:", JSON.stringify(closed.reply));
  console.log("closed-tab tabs:", JSON.stringify(closed.tabs));

  const EDITOR =
    /^https:\/\/test-(\w+)\.buynship\.com\/wp-admin\/post\.php\?post=\d+&action=edit$/;
  const marketsOf = (tabs) => tabs.map((t) => EDITOR.exec(t.url)?.[1]);
  const opened = marketsOf(first.tabs);
  const loggedIn = (run) => SELECTED.every((m) => run.cookies[m].length);
  const checks = {
    "incognito card locked":
      lock.summary === "not available in incognito" &&
      lock.na &&
      !lock.hidden &&
      lock.go,
    "1st run ok": first.reply?.ok === true,
    // storage reorders keys
    "report kept for the next popup": isDeepStrictEqual(
      first.kept,
      first.reply?.result,
    ),
    "login cookie on every selected host": loggedIn(first),
    "no login cookie on the deselected host":
      first.cookies[LEFT_OUT].length === 0,
    "one editor per page, hk twice":
      JSON.stringify(opened) === JSON.stringify(["hk", "tw", "hk"]),
    "editors open unfocused (the popup stays open)": first.sourceActive,
    "one group with the title":
      first.groups.length === 1 &&
      first.titles[0] === `WP edit · ${PATH} · staging`,
    "2nd run opens the same editors":
      second.reply?.ok === true &&
      JSON.stringify(marketsOf(second.tabs)) === JSON.stringify(opened),
    "2nd run doesn't log in again (cookies unchanged)":
      JSON.stringify(second.cookies) === JSON.stringify(first.cookies),
    "nowhere: no tabs, no page":
      nowhere.tabs.length === 0 &&
      nowhere.reply?.result?.results?.[0]?.error === "no page",
    "source tab closed: editors still open, grouped, last in the window":
      closed.reply?.ok === true &&
      closed.tabs.length === 4 &&
      EDITOR.exec(closed.tabs.at(-1).url)?.[1] === "hk" &&
      closed.tabs.at(-1).groupId !== -1,
    // its report could never be shown again (bg.js drops it on close)
    "source tab closed: no report left behind": closed.kept === undefined,
  };
  for (const [name, ok] of Object.entries(checks))
    console.log(`${ok ? "✓" : "✗"} ${name}`);
  return Object.values(checks).every(Boolean);
});
