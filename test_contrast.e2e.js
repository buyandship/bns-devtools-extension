// Guards the popup's contrast tokens: renders popup.html in both colour
// schemes, forces every card through live / off / locked, then shows the
// code screen that replaces them, and fails any text under WCAG AA (4.5:1)
// against what actually paints.
//
// Token maths alone is not enough here — the cards stack translucent fills
// over translucent heroes and .na/.off multiply their opacities, so the
// painted result reads several points lower than the raw values suggest.
//
// Unlike test_incognito_ab.e2e.js this needs no real Chrome profile and no
// extension install: the popup is a plain page once chrome.* is stubbed.
// Run: npm run test:contrast   (needs Node >= 22 + npx playwright install chromium)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const POPUP = "file://" + path.join(__dirname, "popup.html");
const RULES = fs.readFileSync(path.join(__dirname, "rules.json"), "utf8");
const FLOOR = 4.5;

// documented exception: white on --orange #f97316 is 2.80:1 and the accent is
// pinned by docs/design/popup.md, so anything painted on it is excluded by design
const BRAND = "rgb(249, 115, 22)";

// enough of chrome.* for popup.js to reach the end of its init; the card
// states themselves are forced below rather than coaxed out of the stub
const stub = ({ scheme, rules, wait }) => {
  const events = { addListener() {}, removeListener() {} };
  const store = {
    theme: scheme,
    eventConsole: true,
    buildBadge: true,
    // a saved account, so the Localhost Accounts rows render and get measured
    // (the card itself is optional, ticked in the settings menu)
    accounts: [{ email: "qa@example.com", password: "x" }],
    // the ⚙️ Gmail switch on, so its sub-line (the mailbox) is measured
    gmailOn: "qa@example.com",
    showAccounts: true,
    showWpe: true,
    showLangkey: true,
    devMode: true,
  };
  const get = async (d) =>
    typeof d === "string"
      ? { [d]: store[d] }
      : Array.isArray(d)
        ? Object.fromEntries(d.map((k) => [k, store[k]]))
        : Object.fromEntries(
            Object.entries(d).map(([k, v]) => [k, store[k] ?? v]),
          );
  globalThis.chrome = {
    runtime: {
      // fetch() of a file:// rules.json fails, and initAuth would reject
      // silently (Promise.allSettled) — leaving the Basic Auth card's status
      // line and path chips unrendered and unmeasured
      getURL: (p) =>
        p === "rules.json"
          ? "data:application/json," + encodeURIComponent(rules)
          : "./" + p,
      getManifest: () => ({ host_permissions: ["https://*.buynship.com/*"] }),
    },
    tabs: {
      query: async () => [{ id: 1, url: "https://test-shop.buynship.com/" }],
      sendMessage: async () => ({ repo: "2024", version: "v166" }),
      reload: async () => {},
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
      get: async () => ({ value: "7" }),
      set: async () => {},
      remove: async () => {},
      onChanged: events,
    },
    storage: {
      local: { get, set: async (o) => Object.assign(store, o) },
      // initWpEditor reads its last report here; without it the card's
      // init throws and its checkboxes and links go unmeasured. loginWait:
      // a login waiting for its code, which turns the popup into the code
      // screen (initCode)
      session: {
        get: async () => (wait ? { loginWait: wait } : {}),
        remove: async () => {},
      },
      onChanged: events,
    },
  };
};

// force one state onto every card, open all bodies, then measure every text
// node against its real composited backdrop
const probe = (args) => {
  const { classes, brand } = args;
  // the settings menu, developer group included (the stub has devMode on)
  document.getElementById("menu").hidden = false;
  // a failure in a card's status slot (--warn), never shown at rest
  document.getElementById("acct-msg").classList.add("err");
  for (const d of document.querySelectorAll("details.module")) {
    d.classList.remove("na", "off");
    for (const c of classes) d.classList.add(c);
    d.open = true;
  }

  const px = (c) => c.match(/[\d.]+/g).map(Number);
  const lin = (v) =>
    (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const lum = ([r, g, b]) =>
    0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const over = (fg, bg) => {
    const a = fg[3] ?? 1;
    return [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a));
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  // composite every translucent ancestor down to the page
  const backdrop = (el) => {
    const stack = [];
    for (let n = el; n; n = n.parentElement) {
      const c = px(getComputedStyle(n).backgroundColor);
      if ((c[3] ?? 1) > 0) stack.push(c);
    }
    return stack.reduceRight((acc, c) => over(c, acc), [255, 255, 255]);
  };
  // .na and .off dim whole subtrees — fold that into what the eye sees
  const stackedOpacity = (el) => {
    let o = 1;
    for (let n = el; n; n = n.parentElement)
      o *= Number(getComputedStyle(n).opacity);
    return o;
  };

  const out = [];
  for (const el of document.querySelectorAll("body *")) {
    const s = getComputedStyle(el);
    // not painted — including under a display: none ancestor, which the
    // element's own computed display doesn't show (a locked card's body)
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    if (
      ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    )
      continue;
    const bd = backdrop(el);
    if (getComputedStyle(el).backgroundColor === brand) continue;
    const c = px(s.color);
    out.push({
      what: `${el.className || el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 24)}"`,
      r: ratio(
        over([...c.slice(0, 3), (c[3] ?? 1) * stackedOpacity(el)], bd),
        bd,
      ),
    });
  }
  return out;
};

// the code screen replaces the cards: a refused code with what the user can
// do next, and the Gmail switch reading for them
const WAIT = {
  email: "qa@example.com",
  host: "test-hk.buynship.com",
  step: 2,
  of: 3,
};
const STATES = [
  ["live", []],
  ["off", ["off"]],
  ["locked", ["na"]],
  ["code", [], { ...WAIT, wrong: true }],
  ["code gmail", [], { ...WAIT, gmail: "qa@example.com" }],
  ["code gmail error", [], { ...WAIT, gmailError: "Gmail: login_required" }],
];

(async () => {
  const browser = await chromium.launch();
  const failures = [];

  for (const scheme of ["dark", "light"]) {
    for (const [name, classes, wait] of STATES) {
      const page = await browser.newPage({
        colorScheme: scheme,
        viewport: { width: 400, height: 900 },
      });
      await page.addInitScript(stub, {
        scheme,
        rules: RULES,
        wait: wait && { ...wait, until: Date.now() + 170_000 },
      });
      await page.goto(POPUP);
      await page.waitForFunction(
        () => !document.body.classList.contains("preload"),
      );
      const rows = await page.evaluate(probe, { classes, brand: BRAND });
      await page.close();

      if (!rows.length) {
        failures.push(`${scheme}/${name}: measured nothing`);
        continue;
      }
      const worst = rows.reduce((m, x) => (x.r < m.r ? x : m));
      const under = rows.filter((x) => x.r < FLOOR);
      console.log(
        `${scheme.padEnd(5)} ${name.padEnd(10)} ${rows.length} items, worst ${worst.r.toFixed(2)}:1 (${worst.what})`,
      );
      for (const u of under)
        failures.push(
          `${scheme}/${name}: ${u.r.toFixed(2)}:1 on ${u.what} (floor ${FLOOR})`,
        );
    }
  }

  await browser.close();

  if (failures.length) {
    console.log(`FAIL:\n  ${failures.join("\n  ")}`);
    process.exit(1);
  }
  console.log("popup contrast OK");
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
