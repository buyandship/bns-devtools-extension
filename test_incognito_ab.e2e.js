// E2E check for the A/B bucket switcher on an INCOGNITO tab — the one
// environment where chrome.cookies without a storeId silently targets the
// wrong cookie jar (see the popup-vs-tab context note in CLAUDE.md).
//
// Asserts the popup shows the incognito jar's bucket and that switching
// lands in the incognito jar, not the regular profile's.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_incognito_ab.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");

const COOKIE = "local_rand_0to9_force";
// the read-only server-assigned bucket the card's status line shows
const RAND = "local_rand_0to9";

runIncognitoTest(async ({ ext, sitePage, SITE, openPopup, sleep }) => {
  // seed DIFFERENT values in the regular jar so a wrong-store read shows
  await ext.evaluate(
    ({ SITE, COOKIE, RAND }) =>
      Promise.all([
        chrome.cookies.set({ url: SITE, name: COOKIE, value: "3", path: "/" }),
        chrome.cookies.set({ url: SITE, name: RAND, value: "9", path: "/" }),
      ]),
    { SITE, COOKIE, RAND },
  );
  // the incognito jar has the server-assigned bucket the popup should show
  await sitePage.evaluate(
    (RAND) => (document.cookie = `${RAND}=4; path=/`),
    RAND,
  );

  const popup = await openPopup();

  // wait until renderAb has painted the card: it either marks a bucket .on
  // or sets the card's off class — the 10 buttons alone exist before the
  // popup's cookie read resolves, and an unrendered card would show the
  // same "(none)" this test treats as a pass
  let rendered = false;
  for (let i = 0; i < 20 && !rendered; i++) {
    rendered = await popup.evaluate(
      `!!document.querySelector('#ab-seg button.on') ||
       document.querySelector('#ab').classList.contains('off')`,
    );
    if (!rendered) await sleep(250);
  }
  if (!rendered) throw new Error("A/B card never rendered");
  const heroHost = await popup.evaluate(
    `document.querySelector('#hero-host').textContent`,
  );
  console.log("popup hero host:", heroHost);
  if (heroHost !== new URL(SITE).host)
    throw new Error("popup did not resolve the site tab");

  // the displayed bucket on open: null (jar empty) is correct; "3" means the
  // popup read the REGULAR jar
  const shownOnOpen = await popup.evaluate(
    `document.querySelector('#ab-seg button.on')?.textContent ?? '(none)'`,
  );
  console.log("bucket shown on open:", shownOnOpen);
  // the status line reads the incognito jar's local_rand_0to9, not the
  // regular jar's "9"
  const shownRand = await popup.evaluate(
    `document.querySelector('#ab-summary').textContent`,
  );
  console.log("status line on open:", JSON.stringify(shownRand));

  // switch to bucket 7
  await popup.evaluate(
    `[...document.querySelectorAll('#ab-seg button')].find(b => b.textContent === '7').click()`,
  );
  await sleep(1500); // cookies.set + tabs.reload

  const pageCookie = await sitePage.evaluate(() => document.cookie);
  const regularJar = await ext.evaluate(
    ({ SITE, COOKIE }) => chrome.cookies.get({ url: SITE, name: COOKIE }),
    { SITE, COOKIE },
  );
  console.log("incognito page document.cookie:", pageCookie || "(empty)");
  console.log("regular-profile jar:", regularJar?.value ?? "(unset)");

  // toggle the card OFF — cookies.remove must also target the incognito jar
  await popup.evaluate(`document.querySelector('#ab-toggle').click()`);
  await sleep(1500); // cookies.remove + tabs.reload
  const pageCookieOff = await sitePage.evaluate(() => document.cookie);
  const regularJarOff = await ext.evaluate(
    ({ SITE, COOKIE }) => chrome.cookies.get({ url: SITE, name: COOKIE }),
    { SITE, COOKIE },
  );
  console.log(
    "after toggle off — incognito page cookie:",
    pageCookieOff || "(empty)",
    "; regular jar:",
    regularJarOff?.value ?? "(unset)",
  );

  // toggle back ON — pins the server-assigned bucket (the incognito jar's
  // local_rand_0to9=4), not 0
  await popup.evaluate(`document.querySelector('#ab-toggle').click()`);
  await sleep(1500); // cookies.get + cookies.set + tabs.reload
  const pageCookieOn = await sitePage.evaluate(() => document.cookie);
  console.log("after toggle on — incognito page cookie:", pageCookieOn);

  return (
    shownOnOpen === "(none)" && // didn't display the regular jar's "3"
    shownRand === `${RAND}=4` && // status line shows the incognito jar's bucket
    pageCookie.includes(`${COOKIE}=7`) && // switch reached the page
    regularJar?.value === "3" && // regular jar untouched
    !pageCookieOff.includes(COOKIE) && // toggle off removed the right cookie
    regularJarOff?.value === "3" && // ...and left the regular jar alone
    pageCookieOn.includes(`${COOKIE}=4`) // toggle on kept the server bucket
  );
});
