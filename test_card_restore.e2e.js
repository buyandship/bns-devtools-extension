// E2E check for restoring expanded cards: with every card saved as open the
// popup overflows, and it must still open at the top. The restore's queued
// toggle events fire after a setTimeout(0), so a timer-based "restoring" flag
// let each restored card scrollIntoView and the popup opened scrolled down.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_card_restore.e2e.js
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const os = require("os");
const path = require("path");
const fs = require("fs");

const { chromium } = require("playwright");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bns-cards-test-"));
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    // extensions only work headless in Chrome's "new" headless
    channel: "chromium",
    headless: true,
    // Chrome caps a popup at 600px tall
    viewport: { width: 360, height: 600 },
    args: [
      `--disable-extensions-except=${__dirname}`,
      `--load-extension=${__dirname}`,
    ],
  });
  try {
    const sw =
      ctx.serviceWorkers()[0] ??
      (await ctx.waitForEvent("serviceworker", { timeout: 10000 }));
    const extId = new URL(sw.url()).host;

    const popup = await ctx.newPage();
    await popup.goto(`chrome-extension://${extId}/popup.html`);
    await popup.evaluate(() => {
      const ids = [...document.querySelectorAll("details.module")].map(
        (d) => d.id,
      );
      return chrome.storage.local.set({
        openCards: Object.fromEntries(ids.map((id) => [id, true])),
      });
    });
    await popup.reload();
    await sleep(1000); // smooth scrollIntoView would have finished by now

    const got = await popup.evaluate(() => ({
      open: document.querySelectorAll("details.module[open]").length,
      overflows: document.documentElement.scrollHeight > innerHeight,
      scrollY,
    }));
    console.log(JSON.stringify(got));
    const atTop = got.open > 1 && got.overflows && got.scrollY === 0;
    console.log(atTop ? "PASS" : "FAIL: popup opened scrolled down");

    // the restore guard must not swallow a real expand: opening the bottom
    // card still scrolls it into view
    const last = await popup.evaluate(async () => {
      const ids = [...document.querySelectorAll("details.module")]
        .filter((d) => !d.hidden)
        .map((d) => d.id);
      const last = ids.at(-1);
      await chrome.storage.local.set({
        openCards: Object.fromEntries(ids.map((id) => [id, id !== last])),
      });
      return last;
    });
    await popup.reload();
    await sleep(1000);
    // DOM click, not popup.click(): Playwright scrolls its target into view
    // first, which would pass this check even with the scroll removed
    await popup.evaluate(
      (id) => document.querySelector(`#${id} summary`).click(),
      last,
    );
    await sleep(1000);
    const expandY = await popup.evaluate(() => scrollY);
    console.log(JSON.stringify({ expanded: last, scrollY: expandY }));
    const scrolls = expandY > 0;
    console.log(scrolls ? "PASS" : "FAIL: expanding a card didn't scroll");
    process.exitCode = atTop && scrolls ? 0 : 1;
  } finally {
    await ctx.close().catch(() => {});
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error("HARNESS ERROR:", e);
  process.exit(2);
});
