// E2E check for the Langkey Finder's page tags — which pages a key is on.
// They come from langkey-routes.json, a file bns-web-member's build writes
// beside its entry script; langkey-routes.js fetches it and joins it to
// the live vue-router. So this serves a member centre in miniature with a
// real vue-router (the same major as bns-web-member's, as in
// test_langkey.e2e.js) and a file written by hand in that format, and asks
// the real panel. Whether the build writes the file right is tested in
// bns-web-member (src/tests/unit/langkeyRoutes.spec.ts) — there is no
// build here any more.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_langkey_routes.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const fs = require("fs");
const path = require("path");
const { runIncognitoTest } = require("./e2e_harness");
const { VERSION } = require("./langkey-routes");

const BASE = "/account/v2020";
const LIBS = {
  "/lib/vue.js": "vue/dist/vue.global.prod.js",
  "/lib/vue-i18n.js": "vue-i18n/dist/vue-i18n.global.prod.js",
  "/lib/vue-router.js": "vue-router/dist/vue-router.global.prod.js",
};
const MESSAGES = {
  nav_account: "Account",
  account_nav: "Your account",
  account_title: "Overview",
  address_title: "Address",
  settings_title: "Settings",
  shipments_new_title: "Declare a shipment",
  shipments_new_error: "Something is missing",
  shipments_status_title: "Your shipments",
  reason_lost: "Lost",
  demo_title: "Demo",
  orphan_key: "In no page's code",
};
// what bns-web-member's scripts/langkey-routes.ts emits for this app
const FILE = {
  version: VERSION,
  routes: [
    { path: "/account", children: true }, // 0: the layout
    { path: "/account", children: false }, // 1: its index page, same path
    { path: "/account/settings", children: false }, // 2
    { path: "/shipments/new", children: false }, // 3
    { path: "/shipments/status/:status", children: false }, // 4
    { path: "/demo", children: false }, // 5: not in this router
  ],
  keys: {
    account_nav: [0],
    account_title: [1],
    address_title: [1, 3],
    settings_title: [2],
    shipments_new_title: [3],
    shipments_new_error: [3],
    shipments_status_title: [4],
    demo_title: [5],
  },
  likely: { reason_lost: [4] },
  shared: ["nav_account"],
  sharedLikely: [],
};
// what the server answers for the file: FILE, another version of it, or
// nothing at all (a build from before the plugin)
let served = FILE;

// the build's entry script, where bns-web-member's is: js/app.js
const APP = `
  const view = (template, data) => ({ template, data: () => data ?? {} });
  const router = VueRouter.createRouter({
    history: VueRouter.createWebHistory("${BASE}"),
    routes: [
      {
        path: "/account",
        component: view('<section><h2 id="account-nav">{{ $t("account_nav") }}</h2><router-view /></section>'),
        children: [
          { path: "", component: view('<h1 id="account">{{ $t("account_title") }} {{ $t("address_title") }}</h1>') },
          { path: "settings", component: view('<h1 id="settings">{{ $t("settings_title") }}</h1>') },
        ],
      },
      {
        path: "/shipments/new",
        component: view(
          '<main><h1 id="new">{{ $t("shipments_new_title") }} {{ $t("address_title") }}</h1><p v-if="failed">{{ $t("shipments_new_error") }}</p></main>',
          { failed: false },
        ),
      },
      {
        path: "/shipments/status/:status",
        component: view('<h1 id="status">{{ $t("shipments_status_title") }}</h1>'),
      },
    ],
  });
  const i18n = VueI18n.createI18n({ legacy: false, locale: "en_US" });
  i18n.global.setLocaleMessage("en_US", ${JSON.stringify(MESSAGES)});
  Vue.createApp({
    template: '<nav id="nav">{{ $t("nav_account") }}</nav><router-view />',
  })
    .use(router)
    .use(i18n)
    .mount("#app");
`;
const PAGE = `<!doctype html><meta charset="utf-8"><title>MCR fixture</title>
<div id="app"></div>
<script src="/lib/vue.js"></script>
<script src="/lib/vue-i18n.js"></script>
<script src="/lib/vue-router.js"></script>
<script type="module" src="${BASE}/js/app.js"></script>`;

function serve(req, res) {
  const url = req.url.split("?")[0];
  const send = (type, body, status = 200) => {
    res.writeHead(status, { "Content-Type": type });
    res.end(body);
    return true;
  };
  if (LIBS[url])
    return send(
      "text/javascript",
      fs.readFileSync(path.join(__dirname, "node_modules", LIBS[url])),
    );
  if (url === `${BASE}/js/app.js`) return send("text/javascript", APP);
  if (url === `${BASE}/js/langkey-routes.json`)
    return served
      ? send("application/json", JSON.stringify(served))
      : send("text/plain", "not found", 404);
  // any other path there is the app's page: the routes are deep
  if (url.startsWith(BASE)) return send("text/html", PAGE);
  return false;
}

runIncognitoTest(
  async ({ ext, sitePage, win, SITE, worker, sleep }) => {
    let pass = true;
    const check = (name, ok, detail = "") => {
      if (!ok) pass = false;
      console.log(
        `${ok ? "ok  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`,
      );
    };
    const until = async (what, fn) => {
      for (let i = 0; i < 40; i++) {
        const v = await fn();
        if (v) return v;
        await sleep(250);
      }
      throw new Error(`timed out: ${what}`);
    };
    // the panel lives in an open shadow root; Playwright's CSS pierces it
    const panel = (sel, opts) =>
      sitePage.locator(`#__bns_langkey ${sel}`, opts);
    // a key's tags on the All tab, the page in front marked with *
    const tagsOf = (key) =>
      sitePage.evaluate(async (key) => {
        const root = document.getElementById("__bns_langkey").shadowRoot;
        root.querySelector('[data-tab="all"]').click();
        const q = root.querySelector(".lk-q");
        q.value = key;
        q.dispatchEvent(new Event("input"));
        await new Promise((r) => setTimeout(r, 250));
        const row = [...root.querySelectorAll(".lk-row")].find(
          (r) => r.querySelector(".lk-key").textContent === key,
        );
        return (
          row &&
          [...row.querySelectorAll(".lk-tag")]
            .map((t) =>
              t.classList.contains("here")
                ? `*${t.textContent}`
                : t.textContent,
            )
            .join(" | ")
        );
      }, key);
    const same = async (name, key, want) => {
      const got = await tagsOf(key);
      check(`${name} (${key})`, got === want, `${got}`);
    };
    const NONE = "no page — built at runtime, or unused";
    const [{ id: tabId }] = await ext.evaluate(
      (windowId) => chrome.tabs.query({ windowId }),
      win.id,
    );
    const toggle = async () =>
      (await worker()).evaluate((id) => toggleLangkey(id), tabId);
    const go = (to) =>
      sitePage.evaluate(
        (to) =>
          document
            .getElementById("app")
            .__vue_app__.config.globalProperties.$router.push(to),
        to,
      );

    sitePage.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
    await sitePage.goto(`${SITE}${BASE.slice(1)}/shipments/new`);
    await sitePage.waitForSelector("#new");
    check("the panel opens", (await toggle())?.open === true);
    await until("page tags", () => tagsOf("shipments_new_title"));

    // --- which pages a key is on ------------------------------------------
    await same("a page's own key", "shipments_new_title", "*/shipments/new");
    await same(
      "a key behind a state the page isn't in",
      "shipments_new_error",
      "*/shipments/new",
    );
    await same(
      "a key on two pages: this one first",
      "address_title",
      "*/shipments/new | /account ↗",
    );
    await same(
      "a layout's key is on every page under it",
      "account_nav",
      "/account/* ↗",
    );
    await same(
      "a layout's index page, under the same path",
      "account_title",
      "/account ↗",
    );
    await same(
      "shared code's key: shared, and this page vouches for itself",
      "nav_account",
      "*/shipments/new | shared",
    );
    await same(
      "a key built at runtime: a guess, and no link without an id",
      "reason_lost",
      "/shipments/status/:status ?",
    );
    await same("a route this build's router doesn't have", "demo_title", NONE);
    await same("a key in no page's code", "orphan_key", NONE);

    // a tag explains itself on hover
    await panel(".lk-q").fill("nav_account");
    await panel(".lk-tag", { hasText: "shared" }).first().hover();
    const tip = await panel(".lk-tip").last().textContent();
    check(
      "hovering “shared” says what it means",
      /every page loads/.test(tip),
      tip,
    );
    await panel(".lk-q").hover();
    check(
      "…and the tip goes with the pointer",
      (await panel(".lk-tip").count()) === 0,
    );

    // --- the Page code tab: what this page can show, rendered or not ------
    await panel(".lk-q").fill("");
    await panel('[data-tab="code"]').click();
    const code = await panel(".lk-key").allTextContents();
    const firstTags = await panel(".lk-row")
      .first()
      .locator(".lk-tag")
      .allTextContents();
    check(
      "Page code leads with what the page hasn't rendered",
      code[0] === "shipments_new_error" &&
        firstTags.join(" | ") === "not rendered | /shipments/new",
      `${code[0]}: ${firstTags.join(" | ")}`,
    );
    check(
      "…holds the page's keys and the shared ones",
      ["shipments_new_title", "address_title", "nav_account"].every((k) =>
        code.includes(k),
      ),
      code.join(" "),
    );
    check(
      "…and no other page's",
      !code.includes("account_title") && !code.includes("settings_title"),
      code.join(" "),
    );
    await panel('[data-tab="page"]').click();
    check(
      "On this page doesn't list the unrendered key",
      !(await panel(".lk-key").allTextContents()).includes(
        "shipments_new_error",
      ),
    );

    // --- a route change: the tags and the tab follow ----------------------
    await go("/account");
    await sitePage.waitForSelector("#account");
    await until(
      "the account page's tags",
      async () => (await tagsOf("account_title")) === "*/account",
    ).catch(() => {});
    await same("the page in front is marked", "account_title", "*/account");
    await same("…and so is its layout", "account_nav", "*/account/*");
    await same(
      "the page left behind is a link again",
      "shipments_new_title",
      "/shipments/new ↗",
    );
    await go("/account/settings");
    await sitePage.waitForSelector("#settings");
    await until(
      "the settings page's tags",
      async () => (await tagsOf("settings_title")) === "*/account/settings",
    ).catch(() => {});
    await same(
      "the layout's path isn't the index page's: not marked here",
      "account_title",
      "/account ↗",
    );
    await same("…while the layout still is", "account_nav", "*/account/*");
    await panel(".lk-q").fill("");
    await panel('[data-tab="code"]').click();
    const settings = await panel(".lk-key").allTextContents();
    check(
      "Page code follows the route",
      settings.includes("settings_title") &&
        settings.includes("account_nav") &&
        !settings.includes("account_title"),
      settings.join(" "),
    );

    // --- a build without the file: the finder it was, no page data --------
    const reopen = async (name) => {
      await sitePage.reload();
      await sitePage.waitForSelector("#settings");
      check(`the panel opens ${name}`, (await toggle())?.open === true);
      await panel('[data-tab="all"]').click();
      return until("the reader's answer", async () => {
        const note = await panel(".lk-note").textContent();
        return /No page tags/.test(note) && note;
      }).catch(() => panel(".lk-note").textContent());
    };
    served = null;
    const none = await reopen("on a build with no file");
    check(
      "…says there are no page tags, and why",
      /No page tags: this build has no langkey-routes\.json/.test(none),
      none,
    );
    check("…has no Page code tab", await panel('[data-tab="code"]').isHidden());
    check("…and tags nothing", (await tagsOf("settings_title")) === "");
    await panel(".lk-q").fill("");
    await panel('[data-tab="page"]').click();
    const on = await panel(".lk-key").allTextContents();
    check(
      "…while On this page still lists what is rendered",
      on.includes("settings_title") && on.includes("nav_account"),
      on.join(" "),
    );

    // --- a file in a format this finder doesn't know: refused, not misread -
    served = { ...FILE, version: VERSION + 1 };
    const newer = await reopen("on a build with a newer file");
    check(
      "…says to update the extension",
      /update the extension/.test(newer),
      newer,
    );
    check("…and tags nothing", (await tagsOf("settings_title")) === "");

    return pass;
  },
  { serve },
);
