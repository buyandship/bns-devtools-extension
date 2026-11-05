// E2E check for the WP Editor card, against REAL staging (no credentials:
// the harness profile is logged in nowhere). The real popup over an
// INCOGNITO staging tab locks the card — the editors would open in the
// regular profile's jar. Then, from the regular-profile extension page, the
// batch message the card's button sends, for a path that exists nowhere,
// must open no tabs and report "not logged in" for every market (hk twice)
// — the harness profile has no WordPress login, so no page has an admin bar.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_wp_editor.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { isDeepStrictEqual } = require("util");
const { runIncognitoTest } = require("./e2e_harness");

const BASIC = require("./rules.json").find((r) => r.id === 4).action
  .requestHeaders[0].value;
const MARKETS = require("./site-scope").MARKETS.map(([code]) => code);

runIncognitoTest(async ({ ext, sitePage, openPopup, sleep }) => {
  await ext.evaluate(() =>
    chrome.storage.local.set({ devMode: true, showWpe: true }),
  );
  // in scope for the card in every way but incognito
  await sitePage.goto("https://test-tw.buynship.com/terms/", {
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

  const PATH = "/zz-bns-devtools-e2e-nowhere/";
  const { reply, tabs, kept } = await ext.evaluate(
    async ({ PATH, BASIC, MARKETS }) => {
      const win = await chrome.windows.create({
        url: `https://test-tw.buynship.com${PATH}`,
      });
      const [tab] = await chrome.tabs.query({ windowId: win.id });
      const reply = await chrome.runtime.sendMessage({
        editOnMarkets: {
          env: "staging",
          markets: MARKETS,
          path: PATH,
          basic: BASIC,
          tabId: tab.id,
          windowId: win.id,
        },
      });
      const tabs = await chrome.tabs.query({ windowId: win.id });
      // kept for the next popup: a run that opens tabs closes this one
      const { wpeReport } = await chrome.storage.session.get("wpeReport");
      return { reply, tabs: tabs.length, kept: wpeReport };
    },
    { PATH, BASIC, MARKETS },
  );
  console.log("batch reply:", JSON.stringify(reply));
  console.log("tabs in the source window afterwards:", tabs);
  console.log(
    "report kept for the next popup:",
    JSON.stringify(kept)?.slice(0, 80),
  );

  const results = reply?.result?.results ?? [];
  return (
    lock.summary === "not available in incognito" &&
    lock.na &&
    !lock.hidden &&
    lock.go &&
    reply?.ok === true &&
    reply.result.path === PATH &&
    isDeepStrictEqual(kept, reply.result) && // storage reorders keys
    results.length === MARKETS.length + 1 && // hk twice
    results.filter((r) => r.market === "hk").length === 2 &&
    results.every((r) => r.error === "not logged in") && // harness is logged out
    tabs === 1
  );
});
