// E2E check for the two cards that start hidden. Localhost Accounts: shown
// by ticking it under ⚙️ → Optional cards with no developer-options unlock,
// and still shown when the popup reopens. WP Editor: its tick only counts
// while developer options are on, and turning them off clears it.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_optional_cards.e2e.js
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const os = require("os");
const path = require("path");
const fs = require("fs");

const { chromium } = require("playwright");

(async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bns-opt-test-"));
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    // extensions only work headless in Chrome's "new" headless
    channel: "chromium",
    headless: true,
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
    const popup = await ctx.newPage();
    await popup.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`);
    const ready = () =>
      popup.waitForFunction(() => !document.body.classList.contains("preload"));
    const shown = () =>
      popup.evaluate(() =>
        ["acct", "wpe"].filter((id) => !document.getElementById(id).hidden),
      );

    await ready();
    const fresh = await shown();
    await popup.click("#menu-btn");
    await popup.click("#set-accts");
    const ticked = await shown();
    const reopen = async (patch) => {
      await popup.evaluate((p) => chrome.storage.local.set(p), patch);
      await popup.reload();
      await ready();
      return shown();
    };
    const reopened = await reopen({});
    const locked = await reopen({ showWpe: true });
    const unlocked = await reopen({ devMode: true });
    // turning developer options off unticks WP Editor (unlocking again
    // doesn't bring it back) and leaves Localhost Accounts alone
    await popup.click("#menu-btn");
    await popup.click("#dev-off");
    const devOff = await shown();
    const relocked = await reopen({ devMode: true });

    console.log(
      JSON.stringify({
        fresh,
        ticked,
        reopened,
        locked,
        unlocked,
        devOff,
        relocked,
      }),
    );
    const ok =
      fresh.length === 0 &&
      ticked.join() === "acct" &&
      reopened.join() === "acct" &&
      locked.join() === "acct" &&
      unlocked.join() === "acct,wpe" &&
      devOff.join() === "acct" &&
      relocked.join() === "acct";
    console.log(ok ? "PASS" : "FAIL: a hidden card didn't follow its rule");
    process.exitCode = ok ? 0 : 1;
  } finally {
    await ctx.close().catch(() => {});
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error("HARNESS ERROR:", e);
  process.exit(2);
});
