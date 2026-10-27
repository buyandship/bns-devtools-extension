// E2E check for the Market Switcher on an INCOGNITO tab. The popup runs in
// the regular profile, so both tab-affecting calls must name their target:
// a plain click has to navigate *that* tab (chrome.tabs.update by id), and
// ⌘/Ctrl-click has to create the background tab in *that* window — the
// default "current window" would land it in the regular profile.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_market.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");
const { MARKETS } = require("./site-scope");

// long enough that the hover hint's destination URL wraps past one line
const PATH = "/a/path/long/enough/that/the/hover/hint/wraps/onto/a/second/line";

runIncognitoTest(async ({ ext, sitePage, win, SITE, openPopup, sleep }) => {
  await sitePage.goto(new URL(PATH, SITE).href);
  const popup = await openPopup();

  // the chips are built by initMarkets after the tab query resolves
  let ready = false;
  for (let i = 0; i < 20 && !ready; i++) {
    ready = await popup.evaluate(
      `document.querySelectorAll('#mkt-grid button').length === ${MARKETS.length}`,
    );
    if (!ready) await sleep(250);
  }
  if (!ready) throw new Error("Market Switcher card never rendered");
  const summary = await popup.evaluate(
    `document.querySelector('#mkt-summary').textContent`,
  );
  console.log("status line:", JSON.stringify(summary));

  // hovering a chip swaps the hint for the destination URL; the document
  // must not change height while it does — a hint that grew moved the chips
  // out from under the cursor (Chrome re-sizes the popup to its document),
  // reset itself on mouseleave, shrank back, and re-fired mouseenter
  const hover = await popup.evaluate(`(() => {
    document.querySelector("#mkt").open = true; // collapsed on a fresh profile
    const height = () => document.documentElement.scrollHeight;
    const chip = document.querySelector('#mkt-grid button[data-code="cn"]');
    const before = height();
    chip.dispatchEvent(new Event("mouseenter"));
    const r = { before, after: height(),
                hint: document.querySelector("#mkt-hint").textContent };
    chip.dispatchEvent(new Event("mouseleave"));
    return r;
  })()`);
  console.log("hover cn:", JSON.stringify(hover));

  const before = await ext.evaluate(
    (id) => chrome.tabs.query({ windowId: id }),
    win.id,
  );
  const siteTabId = before.find((t) => (t.url ?? "").startsWith(SITE))?.id;
  if (!siteTabId) throw new Error("incognito site tab not found");

  // ⌘-click "tw" (staging is the segment default on localhost): a new
  // background tab must appear in the INCOGNITO window
  await popup.evaluate(
    `document.querySelector('#mkt-grid button[data-code="tw"]')
       .dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }))`,
  );
  await sleep(1000);
  const after = await ext.evaluate(
    (id) => chrome.tabs.query({ windowId: id }),
    win.id,
  );
  const created = after.find((t) => !before.some((b) => b.id === t.id));
  const createdUrl = created?.pendingUrl ?? created?.url;
  console.log(
    "⌘-click created:",
    createdUrl ?? "(no new tab in the incognito window)",
    created ? `active=${created.active} incognito=${created.incognito}` : "",
  );

  // plain click "hk": the incognito site tab itself must navigate, and the
  // popup must close (every other card captured the old host at init)
  await popup.evaluate(
    `document.querySelector('#mkt-grid button[data-code="hk"]').click()`,
  );
  await sleep(1000);
  const siteTab = await ext.evaluate((id) => chrome.tabs.get(id), siteTabId);
  const siteUrl = siteTab.pendingUrl ?? siteTab.url;
  const popupsOpen = await ext.evaluate(() =>
    chrome.runtime
      .getContexts({ contextTypes: ["POPUP"] })
      .then((cs) => cs.length),
  );
  console.log("plain click navigated the site tab to:", siteUrl);
  console.log("popups still open:", popupsOpen);

  return (
    summary === `localhost · ${PATH}` &&
    hover.hint.startsWith("https://test-cn.buynship.com/") &&
    hover.after === hover.before &&
    createdUrl?.startsWith("https://test-tw.buynship.com/") === true &&
    created.incognito === true &&
    created.active === false &&
    siteUrl.startsWith("https://test-hk.buynship.com/") &&
    popupsOpen === 0
  );
});
