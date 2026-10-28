// E2E self-check for the Build Version badge — run `node test_build_version.js`.
// Loads the unpacked extension in headless Chromium and serves a fixture
// page on a real storefront URL via route interception (the badge's
// content script deliberately skips localhost, so a local server can't
// exercise it). Covers: 2024 detection from the Nuxt inline config text,
// the default-ON storage read, the storage.onChanged live toggle both
// ways, the live layout switch, the tab-scoped click-to-hide (survives
// reload, cleared by toggle off→on), the host scope (test-* staging shows
// it, other buynship.com hosts don't), and that localhost stays badge-free.
// Uses the repo's playwright dev dependency (package.json; setup once with
// `npm install && npx playwright install chromium`).
const os = require("os");
const path = require("path");
const fs = require("fs");

const { chromium } = require("playwright");

const EXT = __dirname;
const BADGE = "bns-appversion-badge";

// replica of the Nuxt runtime-config inline script the 2024 storefronts emit
const PAGE = `<!doctype html><title>fixture</title><script>
  window.__NUXT__={};window.__NUXT__.config={public:{deployEnv:"production",appVersion:"v999-test"},app:{}}
</script>fixture`;
// preview deploys ship an empty appVersion; the badge falls back to buildId
const PREVIEW_ID = "f50d0d5c-bf5b-43b8-9cf5-91dac7e66b6d";
const PREVIEW_PAGE = `<!doctype html><title>fixture</title><script>
  window.__NUXT__={};window.__NUXT__.config={public:{deployEnv:"preview",appVersion:""},app:{baseURL:"/",buildId:"${PREVIEW_ID}"}}
</script>fixture`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bns-ext-test-"));
  let ctx;
  const failures = [];
  try {
    ctx = await chromium.launchPersistentContext(userDataDir, {
      // extensions only work headless in Chrome's "new" headless — plain
      // headless:true would launch the extension-less headless shell
      channel: "chromium",
      headless: true,
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });
    await ctx.route(
      (url) =>
        [
          "www.buyandship.today",
          "test-my.buynship.com",
          "www.buynship.com",
          "localhost",
        ].includes(url.hostname),
      (route) =>
        route.fulfill({
          contentType: "text/html",
          body: route.request().url().includes("?preview")
            ? PREVIEW_PAGE
            : PAGE,
        }),
    );

    let [sw] = ctx.serviceWorkers();
    if (!sw) sw = await ctx.waitForEvent("serviceworker", { timeout: 10000 });
    const setFlag = (v) =>
      sw.evaluate((v) => chrome.storage.local.set({ buildBadge: v }), v);

    const page = await ctx.newPage();
    const badgeText = () =>
      page.evaluate(
        (id) => document.getElementById(id)?.textContent ?? null,
        BADGE,
      );
    const becomes = async (probe, want) => {
      for (let i = 0; i < 20; i++) {
        if ((await probe()) === want) return true;
        await wait(100);
      }
      return false;
    };
    const badgeBecomes = (want) => becomes(badgeText, want);

    // storage unset → default ON, badge shows the Nuxt appVersion
    await page.goto("https://www.buyandship.today/");
    if (!(await badgeBecomes("2024: v999-test")))
      failures.push(`no default-on badge, got ${await badgeText()}`);

    // the popup's status line asks the tab for its version over messaging
    const detected = await sw.evaluate(async () => {
      const [tab] = await chrome.tabs.query({
        url: "https://www.buyandship.today/*",
      });
      return chrome.tabs.sendMessage(tab.id, "bv-version");
    });
    if (detected?.repo !== "2024" || detected?.version !== "v999-test")
      failures.push(`bv-version answered ${JSON.stringify(detected)}`);

    // live toggle via storage.onChanged, no reload
    await setFlag(false);
    if (!(await badgeBecomes(null)))
      failures.push("badge survived live-toggle off");
    await setFlag(true);
    if (!(await badgeBecomes("2024: v999-test")))
      failures.push("badge did not return on live-toggle on");

    // layout switch restyles the visible badge live (default is the
    // corner tab, flush at left 0; centered pill sits at left 50%)
    await sw.evaluate(() =>
      chrome.storage.local.set({ badgeLayout: "center" }),
    );
    const badgeLeft = () =>
      page.evaluate((id) => document.getElementById(id)?.style.left, BADGE);
    if (!(await becomes(badgeLeft, "50%")))
      failures.push("center layout did not apply live");

    // click-to-hide is tab-scoped: survives a reload, cleared by toggle
    // off→on (the "bring it back" path)
    await page.click(`#${BADGE}`);
    if (!(await badgeBecomes(null)))
      failures.push("click did not hide the badge");
    await page.reload();
    await wait(600);
    if ((await badgeText()) !== null)
      failures.push("hidden badge returned after reload");
    await setFlag(false);
    await setFlag(true);
    if (!(await badgeBecomes("2024: v999-test")))
      failures.push("toggle off→on did not clear the tab hide");

    // host scope: test-* staging shows the badge; other buynship.com
    // hosts load the content script but badgeCovers stops the render
    await page.goto("https://test-my.buynship.com/");
    if (!(await badgeBecomes("2024: v999-test")))
      failures.push("no badge on test-my.buynship.com");
    await page.goto("https://www.buynship.com/");
    await wait(600);
    if ((await badgeText()) !== null)
      failures.push("badge appeared on www.buynship.com");

    // same fixture on localhost: content script not injected, no badge
    await page.goto("http://localhost/");
    await wait(600);
    if ((await badgeText()) !== null)
      failures.push("badge appeared on localhost");

    // preview deploy: empty appVersion, badge shows the buildId instead,
    // tinted amber so a preview tab stands out without reading it
    await page.goto("https://www.buyandship.today/?preview");
    if (!(await badgeBecomes(`2024: Preview - ${PREVIEW_ID}`)))
      failures.push(`preview badge got ${await badgeText()}`);
    const badgeBg = () =>
      page.evaluate(
        (id) => document.getElementById(id)?.style.background,
        BADGE,
      );
    if (!(await becomes(badgeBg, "rgba(180, 83, 9, 0.9)")))
      failures.push(`preview badge background was ${await badgeBg()}`);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }

  if (failures.length) {
    console.log(`FAIL: ${failures.join("; ")}`);
    process.exit(1);
  }
  console.log("build version badge OK");
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
