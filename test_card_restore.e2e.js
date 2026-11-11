// E2E check for restoring expanded cards: with every card saved as open the
// popup overflows, and it must still open at the top. The restore's queued
// toggle events fire after a setTimeout(0), so a timer-based "restoring" flag
// let each restored card scrollIntoView and the popup opened scrolled down.
//
// Runs on the harness's localhost tab, not popup.html in a tab of its own:
// there no site is in scope, every card is locked, and a locked card is a
// slim row that doesn't open — nothing would overflow. On localhost Basic
// Auth, the A/B card and the Market Switcher are live.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_card_restore.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");

runIncognitoTest(async ({ ext, openPopup, sleep }) => {
  await ext.evaluate(() => {
    const ids = [...document.querySelectorAll("details.module")].map(
      (d) => d.id,
    );
    return chrome.storage.local.set({
      openCards: Object.fromEntries(ids.map((id) => [id, true])),
    });
  });
  const popup = await openPopup();
  await sleep(1000); // smooth scrollIntoView would have finished by now

  const got = await popup.evaluate(`({
    open: document.querySelectorAll("details.module[open]:not(.na)").length,
    overflows: document.documentElement.scrollHeight > innerHeight,
    scrollY,
  })`);
  console.log(JSON.stringify(got));
  const atTop = got.open > 1 && got.overflows && got.scrollY === 0;
  console.log(atTop ? "ok" : "FAIL: popup opened scrolled down");

  // the restore guard must not swallow a real expand: collapsing the bottom
  // card (restored open above) and opening it again scrolls it into view
  const last = await popup.evaluate(`(async () => {
    const last = [...document.querySelectorAll("details.module")]
      .filter((d) => !d.hidden && !d.classList.contains("na"))
      .at(-1);
    last.open = false;
    await new Promise((r) => setTimeout(r, 300));
    scrollTo(0, 0);
    // a DOM click: a driver's click scrolls its target into view first,
    // which would pass this check even with the scroll removed
    last.querySelector("summary").click();
    return last.id;
  })()`);
  await sleep(1000);
  const expandY = await popup.evaluate(`scrollY`);
  console.log(JSON.stringify({ expanded: last, scrollY: expandY }));
  const scrolls = expandY > 0;
  console.log(scrolls ? "ok" : "FAIL: expanding a card didn't scroll");

  // a locked card stays a slim row: its saved "open" must not show a body,
  // and a click must not open it (Build Version is locked on localhost)
  const locked = await popup.evaluate(`(() => {
    const bv = document.querySelector("#bv");
    const body = () => bv.querySelector(".mod-body").getClientRects().length;
    const before = body();
    bv.open = false;
    bv.querySelector("summary .mod-text").click();
    return { na: bv.classList.contains("na"), before, opened: bv.open,
             summary: document.querySelector("#bv-summary").textContent };
  })()`);
  console.log(JSON.stringify(locked));
  const slim =
    locked.na &&
    locked.before === 0 &&
    !locked.opened &&
    locked.summary === "staging · production only";
  console.log(slim ? "ok" : "FAIL: a locked card opened");

  return atTop && scrolls && slim;
});
