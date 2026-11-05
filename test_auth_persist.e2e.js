// E2E check for the Basic Auth switches: the toolbar icon (checked via its
// tooltip) follows the per-scope switches, and the switches survive an
// extension update (the ⚙️ Onboarding page switch included). Chrome
// resets DNR's enabled rulesets / disabled rule ids on every update (⟳ on
// chrome://extensions included — how colleagues update); bg.js restoreRulesets
// re-applies what popup.js mirrored into chrome.storage.local.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_auth_persist.e2e.js
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const http = require("http");
const os = require("os");
const path = require("path");
const fs = require("fs");

const { chromium } = require("playwright");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const server = http.createServer((req, res) =>
    res.end("<title>bns dev site</title>"),
  );
  await new Promise((r) => server.listen(0, "localhost", r));
  const SITE = `http://localhost:${server.address().port}/`;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bns-auth-test-"));
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    // extensions only work headless in Chrome's "new" headless
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${__dirname}`,
      `--load-extension=${__dirname}`,
    ],
  });
  try {
    let sw =
      ctx.serviceWorkers()[0] ??
      (await ctx.waitForEvent("serviceworker", { timeout: 10000 }));
    const extId = new URL(sw.url()).host;

    // since Chrome 134, runtime.reload() leaves an unpacked extension
    // disabled unless developer mode is on — as it is for every colleague
    const setup = await ctx.newPage();
    await setup.goto("chrome://extensions");
    await setup.evaluate(
      () =>
        new Promise((r) =>
          chrome.developerPrivate.updateProfileConfiguration(
            { inDeveloperMode: true },
            r,
          ),
        ),
    );

    const site = await ctx.newPage();
    await site.goto(SITE);
    let popup;
    const openPopup = async () => {
      popup = await ctx.newPage();
      await popup.goto(`chrome-extension://${extId}/popup.html`);
      await popup.waitForFunction(
        () => document.querySelector("#chips").childElementCount,
      );
    };
    await openPopup();

    // popup.html in a tab sees itself as the active tab — not a BNS site — so
    // the card is locked (inputs disabled); call the handlers directly
    const flip = (sel, checked) =>
      popup.evaluate(
        ([sel, checked]) => {
          const el = document.querySelector(sel);
          el.checked = checked;
          return el.onchange({ target: el });
        },
        [sel, checked],
      );
    // the tooltip stands in for the icon: chrome.action has no getter for
    // the image, and bg.js refreshTabIcon picks both from the same `active`
    const siteTitle = async () => {
      await sleep(500); // bg.js refreshAll runs off the storage write
      return sw.evaluate(async (SITE) => {
        const tabs = await chrome.tabs.query({});
        const tab = tabs.find((t) => t.url?.startsWith(SITE));
        return chrome.action.getTitle({ tabId: tab.id });
      }, SITE);
    };

    // reload the extension the way colleagues update it; the popup tab
    // closes with it
    const update = async () => {
      const next = ctx.waitForEvent("serviceworker", { timeout: 15000 });
      await sw
        .evaluate(() => setTimeout(() => chrome.runtime.reload(), 50))
        .catch(() => {});
      sw = await next;
      await sleep(1500); // onInstalled → restoreRulesets → refreshAll
    };

    const failures = [];
    const expect = (what, got, want) => {
      console.log(`${what}:`, JSON.stringify(got));
      if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(what);
    };

    // fresh install: Basic Auth on, the Cloudflare bypass off
    expect(
      "enabled rulesets on install",
      await sw.evaluate(() =>
        chrome.declarativeNetRequest.getEnabledRulesets(),
      ),
      ["rules"],
    );
    expect(
      "tooltip, all on",
      await siteTitle(),
      "BNS DevTools — Basic Auth ON",
    );
    await flip('[data-rule="1"]', false);
    expect(
      "tooltip, localhost scope off",
      await siteTitle(),
      "BNS DevTools — Basic Auth OFF",
    );
    await flip('[data-rule="1"]', true);
    expect(
      "tooltip, localhost scope back on",
      await siteTitle(),
      "BNS DevTools — Basic Auth ON",
    );

    // switch both off, plus the Cloudflare bypass in the settings menu,
    // then update the extension the way colleagues do
    await flip('[data-rule="1"]', false);
    await flip("#master", false);
    await flip("#set-ua", false);
    await update();

    expect(
      "enabled rulesets after update",
      await sw.evaluate(() =>
        chrome.declarativeNetRequest.getEnabledRulesets(),
      ),
      [],
    );
    expect(
      "disabled rules after update",
      await sw.evaluate(() =>
        chrome.declarativeNetRequest.getDisabledRuleIds({ rulesetId: "rules" }),
      ),
      [1],
    );
    expect(
      "tooltip after update",
      await siteTitle(),
      "BNS DevTools — Basic Auth OFF",
    );

    // Basic Auth's master switch must not take the Cloudflare UA ruleset
    // down: with only the bypass back on, it alone survives the next update
    await openPopup();
    await flip("#set-ua", true);
    // the Onboarding page switch is a registered content script, not a
    // ruleset — bg.js syncOnboarding must have it back after an update too
    await flip("#set-ob", true);
    await sleep(500); // storage write → bg.js registers the script
    await update();
    expect(
      "enabled rulesets after update, bypass back on",
      await sw.evaluate(() =>
        chrome.declarativeNetRequest.getEnabledRulesets(),
      ),
      ["ua"],
    );
    expect(
      "onboarding script registered after update",
      await sw.evaluate(async () =>
        (await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id),
      ),
      ["onboarding"],
    );
    await site.goto(SITE);
    expect(
      "flag set on the next load after update",
      await site.evaluate(() => localStorage.getItem("show_onboarding_page")),
      "true",
    );

    console.log(failures.length ? `FAIL: ${failures.join("; ")}` : "PASS");
    process.exitCode = failures.length ? 1 : 0;
  } finally {
    await ctx.close().catch(() => {});
    server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error("HARNESS ERROR:", e);
  process.exit(2);
});
