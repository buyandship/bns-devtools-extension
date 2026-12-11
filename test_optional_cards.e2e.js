// E2E check for the four cards that start hidden. Localhost Accounts, WP
// Editor and Langkey Finder are shown by ticking them under ⚙️ → Optional
// cards, still shown when the popup reopens, and hidden again once
// unticked. Test Shipments sits in the developer group: 7 taps on the
// version show the group, ticking it there shows the card, both survive a
// reopen, and "turn off" hides the group and the card.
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
        ["acct", "wpe", "lk", "ship"].filter(
          (id) => !document.getElementById(id).hidden,
        ),
      );

    await ready();
    const fresh = await shown();
    await popup.click("#menu-btn");
    await popup.click("#set-accts");
    const ticked = await shown();
    await popup.click("#set-wpe");
    await popup.click("#set-lk");
    const all = await shown();
    const reopen = async () => {
      await popup.reload();
      await ready();
      return shown();
    };
    const reopened = await reopen();
    await popup.click("#menu-btn");
    await popup.click("#set-wpe");
    const unticked = await shown();
    const reopenedAgain = await reopen();

    const dev = () =>
      popup.evaluate(() => !document.getElementById("dev-group").hidden);
    const devFresh = await dev();
    for (let i = 0; i < 7; i++) await popup.click("#ver");
    const devOn = await dev();
    await popup.click("#menu-btn");
    await popup.click("#set-ship");
    const shipOn = await shown();
    const shipKept = await reopen();
    const devKept = await dev();
    await popup.click("#menu-btn");
    await popup.click("#dev-off");
    const devOff = await dev();
    const shipOff = await reopen();

    console.log(
      JSON.stringify({
        fresh,
        ticked,
        all,
        reopened,
        unticked,
        reopenedAgain,
        dev: [devFresh, devOn, devKept, devOff],
        shipOn,
        shipKept,
        shipOff,
      }),
    );
    const ok =
      fresh.length === 0 &&
      ticked.join() === "acct" &&
      all.join() === "acct,wpe,lk" &&
      reopened.join() === "acct,wpe,lk" &&
      unticked.join() === "acct,lk" &&
      reopenedAgain.join() === "acct,lk" &&
      [devFresh, devOn, devKept, devOff].join() === "false,true,true,false" &&
      shipOn.join() === "acct,lk,ship" &&
      shipKept.join() === "acct,lk,ship" &&
      shipOff.join() === "acct,lk";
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
