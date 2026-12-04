// Promo image generator: renders the real popup.html in light + dark (chrome.*
// stubbed, same trick as test_contrast.e2e.js), lays both into promo.html and
// screenshots it.
//   promo/bns-devtools.png        English, 1440px — the README image (committed)
//   promo/out/bns-devtools-*.png  zh + en at 2x for Slack (gitignored)
//   promo/out/bns-devtools-store.png  English, exactly 1280x800 — the Chrome
//                                 Web Store screenshot (gitignored)
//   promo/out/bns-devtools-tile.png   440x280, its small promo tile (gitignored)
// Rerun after visible popup changes, not on every version bump.
// Run: npm run promo   (needs Node >= 22 + npx playwright install chromium)
// Regenerate on macOS: the emoji nudges below are measured against Apple
// Color Emoji, and promo.html's font stack expects -apple-system/PingFang.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..");
const OUT = path.join(__dirname, "out");
const manifest = JSON.parse(fs.readFileSync(REPO + "/manifest.json", "utf8"));

// the state the screenshots show: a staging tab with every tool live, an A/B
// bucket forced, and the two cards with a body worth showing expanded
const stub = ({ scheme, hostPerms, version, rules }) => {
  const store = {
    theme: scheme,
    eventConsole: true,
    buildBadge: true,
    badgeLayout: "corner",
    openCards: { auth: false, ab: true, bv: false, mkt: true },
  };
  const get = async (d) =>
    typeof d === "string"
      ? { [d]: store[d] }
      : Array.isArray(d)
        ? Object.fromEntries(d.map((k) => [k, store[k]]))
        : Object.fromEntries(
            Object.entries(d).map(([k, v]) => [k, store[k] ?? v]),
          );
  const cookies = { local_rand_0to9_force: "7", local_rand_0to9: "4" };
  globalThis.chrome = {
    runtime: {
      // fetch() of a file:// rules.json fails, so hand popup.js a data URL
      getURL: (p) =>
        p === "rules.json"
          ? "data:application/json," + encodeURIComponent(rules)
          : "./" + p,
      getManifest: () => ({ host_permissions: hostPerms, version }),
    },
    tabs: {
      query: async () => [
        { id: 1, windowId: 1, url: "https://test-tw.buynship.com/shop" },
      ],
      sendMessage: async () => ({ repo: "2024", version: "v166" }),
      reload: async () => {},
      create: async () => {},
      update: async () => {},
    },
    declarativeNetRequest: {
      getEnabledRulesets: async () => ["rules"],
      getDisabledRuleIds: async () => [],
      updateStaticRules: async () => {},
      updateEnabledRulesets: async () => {},
    },
    action: { setIcon: async () => {}, setTitle: async () => {} },
    cookies: {
      getAllCookieStores: async () => [{ id: "0", tabIds: [1] }],
      get: async ({ name }) =>
        cookies[name] ? { name, value: cookies[name] } : null,
      set: async () => {},
      remove: async () => {},
      onChanged: { addListener() {} },
    },
    storage: {
      local: { get, set: async (o) => Object.assign(store, o) },
      session: { get: async () => ({}) },
      onChanged: { addListener() {}, removeListener() {} },
    },
  };
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  for (const scheme of ["light", "dark"]) {
    const page = await browser.newPage({
      colorScheme: scheme,
      // anything at least as wide as the 360px body
      viewport: { width: 400, height: 1200 },
      deviceScaleFactor: 3,
    });
    // popup.js's Promise.allSettled turns a failed card init (e.g. a chrome.*
    // call this stub lacks) into a console.error and still clears preload —
    // without this the half-rendered card would be screenshotted silently
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.addInitScript(stub, {
      scheme,
      hostPerms: manifest.host_permissions,
      version: manifest.version,
      rules: fs.readFileSync(REPO + "/rules.json", "utf8"),
    });
    await page.goto("file://" + path.join(REPO, "popup.html"));
    await page.waitForFunction(
      () => !document.body.classList.contains("preload"),
    );
    // Capture-only nudge, popup.html is untouched: Apple Color Emoji paints
    // ~2px left and ~1.2px low of its box at 15px (☀️ 1.8px low, 🌙 1.5px)
    // — invisible at 1x, obvious at 3x. Padding moves a grid-centred glyph
    // by half its value. Flags only get the horizontal fix: their vertical
    // slot is shared with the market code under them.
    await page.addStyleTag({
      content: `
        #theme { padding: 0 0 ${scheme === "dark" ? 3 : 3.66}px 3.66px; }
        #menu-btn { padding: 0 0 2.4px 4px; }
        .mod-icon { padding: 0 0 2.4px 4px; }
        .mkt-grid button::before { position: relative; left: 2px; }
      `,
    });
    await page.waitForTimeout(300);
    if (errors.length)
      throw new Error(
        `${scheme} popup failed to render:\n  ${errors.join("\n  ")}`,
      );
    await page.locator("body").screenshot({
      path: path.join(OUT, `popup-${scheme}.png`),
    });
    await page.close();
  }

  for (const [lang, scale, file, store] of [
    ["zh", 2, path.join(OUT, "bns-devtools-zh.png")],
    ["en", 2, path.join(OUT, "bns-devtools-en.png")],
    // GitHub shows README images at ~900px max — 1x keeps the repo light
    ["en", 1, path.join(__dirname, "bns-devtools.png")],
    ["en", 1, path.join(OUT, "bns-devtools-store.png"), [1280, 800]],
    ["en", 1, path.join(OUT, "bns-devtools-tile.png"), [440, 280]],
  ]) {
    const [width, height] = store ?? [1280, 800];
    const page = await browser.newPage({
      deviceScaleFactor: scale,
      viewport: { width, height },
    });
    await page.goto(
      `file://${path.join(__dirname, "promo.html")}?v=${manifest.version}&lang=${lang}`,
    );
    await page.waitForLoadState("networkidle");
    if (store) {
      // The store takes these sizes and nothing else, full bleed: shoot the
      // viewport, whose size is exact whatever the layout rounds to. The
      // screenshot widens the canvas to that shape at the height its
      // content gives it and zooms it to fit; the tile has room for the
      // brand and the headline alone, and no version: nobody re-uploads it
      // per release. No CTA on either: it sends the reader
      // to Slack to install, and these are read on the store's own install
      // page.
      await page.evaluate((tile) => {
        const canvas = document.getElementById("canvas");
        canvas.querySelector(".cta").remove();
        if (tile) {
          for (const el of canvas.querySelectorAll(
            ".shots, .sub, .feats, .ver",
          ))
            el.remove();
          canvas.style.cssText = "width: 440px; height: 280px; padding: 40px";
          canvas.querySelector("h1").style.cssText =
            "font-size: 36px; margin-top: 24px";
        } else {
          canvas.style.width = `${canvas.offsetHeight * 1.6}px`;
          document.body.style.zoom = 1280 / canvas.offsetWidth;
        }
      }, width === 440);
      await page.screenshot({ path: file });
    } else await page.locator("#canvas").screenshot({ path: file });
    await page.close();
    console.log("wrote", path.relative(REPO, file));
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
