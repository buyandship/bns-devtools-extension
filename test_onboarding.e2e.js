// E2E check for the ⚙️ Onboarding page switch on an INCOGNITO tab: flipping the
// popup switch sets localStorage show_onboarding_page live, it comes back
// on every page load after the page clears it (what /onboarding does once
// used), and toggling off removes it.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_onboarding.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");

const KEY = "show_onboarding_page";

runIncognitoTest(async ({ sitePage, openPopup, sleep }) => {
  const flag = () => sitePage.evaluate((k) => localStorage.getItem(k), KEY);
  const before = await flag();

  const popup = await openPopup();
  await sleep(500); // initSettings' storage read
  await popup.evaluate(`document.querySelector('#set-ob').click()`);
  await sleep(500); // storage write → content script onChanged
  const live = await flag();

  // the page consumes the flag; the next load must set it again
  await sitePage.evaluate((k) => localStorage.removeItem(k), KEY);
  await sitePage.reload();
  await sleep(500);
  const afterReload = await flag();

  await popup.evaluate(`document.querySelector('#set-ob').click()`);
  await sleep(500);
  const off = await flag();

  console.log({ before, live, afterReload, off });
  return (
    before === null && live === "true" && afterReload === "true" && off === null
  );
});
