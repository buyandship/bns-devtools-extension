// E2E check for the Langkey Finder on an INCOGNITO member-centre tab: the
// real popup's card opens the panel on that tab (the popup runs in the
// regular profile, so the injection must name the tab), and the panel
// reads a real vue-i18n — the fixture page runs the same Vue, vue-i18n and
// vue-router majors as bns-web-member (test-only devDependencies), set up
// the way its i18n-setup.ts does (composition mode, messages set after
// creation). The hook the finder relies on is version-specific; a
// hand-written stand-in would only prove the finder against the stand-in.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_langkey.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const fs = require("fs");
const path = require("path");
const { runIncognitoTest } = require("./e2e_harness");

const LIBS = {
  "/lib/vue.js": "vue/dist/vue.global.prod.js",
  "/lib/vue-i18n.js": "vue-i18n/dist/vue-i18n.global.prod.js",
  "/lib/vue-router.js": "vue-router/dist/vue-router.global.prod.js",
};
const MCR = "account/v2020/account";

// Three keys read "Cancel"; one message has a placeholder, one markup, one
// goes through <i18n-t>, one into an attribute; two share a text node. The
// dialog's and the other route's keys aren't rendered at first, and
// unused_key never is — its text is on the page hardcoded, as a toast's
// would be (a separate Vue app handed a finished string).
const MESSAGES = {
  nav_account: "Account",
  nav_shipments: "Shipments",
  page_title: "Editor's picks",
  greeting: "Hi {firstName}!",
  order_cancel: "Cancel",
  address_cancel: "Cancel",
  account_cancel: "Cancel",
  blog_title: "Blog",
  news_title: "News",
  search_placeholder: "Search products",
  eta_html: "Ships in <b>7 - 14 days</b>",
  profile_link: "Edit profile",
  dialog_title: "Are you sure?",
  shipments_title: "Your shipments",
  unused_key: "Never rendered",
  hidden_title: "Hidden until shown",
  gender: { male: "Male" },
};
const ON_ACCOUNT = [
  "nav_account",
  "nav_shipments",
  "page_title",
  "greeting",
  "order_cancel",
  "address_cancel",
  "account_cancel",
  "blog_title",
  "news_title",
  "search_placeholder",
  "eta_html",
  "profile_link",
  "hidden_title",
];

const PAGE = `<!doctype html><meta charset="utf-8"><title>MCR fixture</title>
<style>body { font: 14px system-ui; margin: 24px } button, input { font: inherit; padding: 6px 12px }</style>
<div id="app"></div>
<script src="/lib/vue.js"></script>
<script src="/lib/vue-i18n.js"></script>
<script src="/lib/vue-router.js"></script>
<script>
  const Account = {
    data: () => ({ open: false, shown: false, ticks: 0 }),
    // re-renders on a timer, as MCR's countdown components do
    mounted() { setInterval(() => this.ticks++, 200); },
    template: \`<main>
      <h1 id="title">{{ $t("page_title") }}</h1>
      <p id="greeting">{{ $t("greeting", { firstName: "Angus" }) }}</p>
      <p><button id="cancel0">{{ $t("order_cancel") }}</button>
        <button id="cancel1">{{ $t("address_cancel") }}</button>
        <button id="cancel2">{{ $t("account_cancel") }}</button></p>
      <p id="two">{{ $t("blog_title") }} · {{ $t("news_title") }}</p>
      <p><input id="search" :placeholder="$t('search_placeholder')" /></p>
      <p id="eta" v-html="$t('eta_html')"></p>
      <i18n-t keypath="profile_link" tag="p" id="profile"></i18n-t>
      <p id="plain">Never rendered</p>
      <p id="none">Not a message at all</p>
      <p id="ticks">{{ ticks }}</p>
      <div v-show="shown" id="vshow">{{ $t("hidden_title") }}</div>
      <button id="reveal" @click="shown = true">reveal</button>
      <button id="open" @click="open = true">open dialog</button>
      <div v-if="open"><h3 id="dialog">{{ $t("dialog_title") }}</h3>
        <button id="shut" @click="open = false">x</button></div>
    </main>\`,
  };
  const Shipments = {
    template: \`<main><h1 id="shipments">{{ $t("shipments_title") }}</h1></main>\`,
  };
  const router = VueRouter.createRouter({
    history: VueRouter.createWebHistory("/account/v2020"),
    routes: [
      { path: "/account", component: Account },
      { path: "/shipments", component: Shipments },
    ],
  });
  const i18n = VueI18n.createI18n({
    legacy: false,
    warnHtmlMessage: false,
    locale: "en_US",
  });
  i18n.global.setLocaleMessage("en_US", ${JSON.stringify(MESSAGES)});
  Vue.createApp({
    template: \`<nav><router-link id="nav-account" to="/account">{{ $t("nav_account") }}</router-link> ·
      <router-link id="nav-shipments" to="/shipments">{{ $t("nav_shipments") }}</router-link></nav>
      <router-view />\`,
  })
    .use(router)
    .use(i18n)
    .mount("#app");
</script>`;

function serve(req, res) {
  const url = req.url.split("?")[0];
  if (LIBS[url]) {
    res.writeHead(200, { "Content-Type": "text/javascript" });
    res.end(fs.readFileSync(path.join(__dirname, "node_modules", LIBS[url])));
    return true;
  }
  if (url.startsWith("/account/v2020")) {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(PAGE);
    return true;
  }
  return false;
}

runIncognitoTest(
  async ({ ext, sitePage, win, SITE, openPopup, worker, sleep }) => {
    let pass = true;
    const check = (name, ok, detail = "") => {
      if (!ok) pass = false;
      console.log(
        `${ok ? "ok  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`,
      );
    };
    const until = async (what, fn) => {
      for (let i = 0; i < 20; i++) {
        const v = await fn();
        if (v) return v;
        await sleep(250);
      }
      throw new Error(`timed out: ${what}`);
    };
    // the panel lives in an open shadow root; Playwright's CSS pierces it
    const panel = (sel) => sitePage.locator(`#__bns_langkey ${sel}`);
    const keys = () => panel(".lk-key").allTextContents();
    const sorted = (a) => [...a].sort().join(" ");

    sitePage.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
    await sitePage.goto(SITE + MCR);
    await sitePage.waitForSelector("#title");

    // --- the card reads the page and opens the panel on the incognito tab
    // (an optional card: ticked under ⚙️ first)
    await ext.evaluate(() => chrome.storage.local.set({ showLangkey: true }));
    let popup = await openPopup();
    const status = await until("card status line", () =>
      popup.evaluate(`document.querySelector("#lk-summary").textContent`),
    );
    check(
      "card names the page's locale and key count",
      status === "en_US · 17 keys",
      status,
    );
    const bound = (await ext.evaluate(() => chrome.commands.getAll())).find(
      (c) => c.name === "toggle-langkey",
    )?.shortcut;
    const shown = await popup.evaluate(
      `document.querySelector("#lk-key").textContent + " | " + document.querySelector("#lk-rebind").textContent`,
    );
    check(
      "no key is bound by default, and the card says so and where to set one",
      !bound && shown === "not set | Set in Chrome ↗",
      shown,
    );
    // the button is in the summary row: it works with the card folded
    await popup.evaluate(
      `document.querySelector("#lk").open = false; document.querySelector("#lk-go").click()`,
    );
    await until("panel on the incognito tab", () => panel(".lk-row").count());
    const veil = () => panel(".lk-veil").count();
    check("opening lands on a pick", (await veil()) === 1);
    await sitePage.keyboard.press("Escape");
    check(
      "…which Esc drops, leaving the panel",
      (await veil()) === 0 && (await panel(".lk-row").count()) > 0,
    );
    check(
      "the panel lists exactly the keys this page rendered",
      sorted(await keys()) === sorted(ON_ACCOUNT),
      sorted(await keys()),
    );
    check(
      "its header names the locale and every key",
      (await panel(".lk-meta").textContent()) === "en_US · 17 keys",
    );
    // MCR's dialogs stay mounted behind v-show and translate while closed
    const hidden = () => panel(".lk-row.hid .lk-key").allTextContents();
    check(
      "a key rendered into something hidden is listed last, marked hidden",
      (await hidden()).join() === "hidden_title" &&
        (await keys()).at(-1) === "hidden_title",
      `hidden: ${await hidden()} · last: ${(await keys()).at(-1)}`,
    );
    await sitePage.click("#reveal");
    await until(
      "the mark to go",
      async () => (await hidden()).length === 0,
    ).catch(() => {});
    check("…and loses the mark once it shows", (await hidden()).length === 0);

    // --- pick: one click on a text names its key -------------------------
    // the clipboard can't be read back here (no permission to grant an
    // incognito context over CDP), so the page's writes are recorded at
    // the browser's own boundary
    await sitePage.evaluate(() => {
      window.__copied = [];
      navigator.clipboard.writeText = async (t) => void window.__copied.push(t);
    });
    const tagged = () =>
      sitePage.evaluate(() =>
        /[\uFEFF\u200B\u200C\u200D\u2060]/.test(
          document.getElementById("app").innerHTML,
        ),
      );
    const copied = () => sitePage.evaluate(() => window.__copied.join());
    const centre = async (sel) => {
      const b = await sitePage.locator(sel).boundingBox();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const startPick = async () => {
      await panel(".lk-pick").click();
      await until("pick mode", tagged);
    };
    const pick = async (sel) => {
      await startPick();
      // a couple of the page's own re-renders into the pick (the fixture
      // ticks every 200ms): texts must still carry their tags
      await sleep(450);
      await sitePage.mouse.click(...(await centre(sel)));
      await until("the pick to end", async () => !(await tagged()));
    };
    check("no invisible tags on the page outside a pick", !(await tagged()));

    await pick("#cancel1");
    check(
      "the 2nd of three identical buttons gives its own key, copied",
      (await keys()).join() === "address_cancel" &&
        (await copied()) === "address_cancel",
      `${await keys()} · copied ${await copied()}`,
    );
    // the pick's own re-render (tags off) must not redraw the answer away
    await sleep(600);
    check(
      "…and the row still says so a moment later",
      (await panel(".lk-said").allTextContents()).join() === "✓ copied",
      `${await panel(".lk-said").allTextContents()}`,
    );
    for (const [sel, want, what] of [
      ["#search", "search_placeholder", "a placeholder attribute"],
      ["#greeting", "greeting", "an interpolated message"],
      ["#eta", "eta_html", "a v-html message"],
      ["#profile", "profile_link", "an <i18n-t>"],
    ]) {
      await pick(sel);
      check(`picks ${what}`, (await keys()).join() === want, `${await keys()}`);
    }
    const soFar = await copied();
    await pick("#two");
    check(
      "two keys in one text are listed, and nothing is copied",
      (await keys()).join() === "blog_title,news_title" &&
        (await copied()) === soFar,
      `${await keys()} · copied ${await copied()}`,
    );
    await panel(".lk-q").fill("blog"); // a search left in the box
    await pick("#plain");
    check(
      "text that never passed vue-i18n falls back to messages that read the same",
      (await keys()).join() === "unused_key" &&
        (await panel(".lk-note").textContent()).includes("matched by text"),
      `${await keys()} · ${await panel(".lk-note").textContent()}`,
    );
    check(
      "a pick that lands clears the search typed before it",
      (await panel(".lk-q").inputValue()) === "",
      await panel(".lk-q").inputValue(),
    );
    // a text that is no message: the pick stays on; Esc ends it, and only it
    await startPick();
    await sitePage.mouse.click(...(await centre("#none")));
    check("clicking a text with no key keeps picking", await tagged());
    await sitePage.keyboard.press("Escape");
    await until("Esc to end the pick", async () => !(await tagged()));
    check(
      "Esc cancels the pick and leaves the panel",
      (await panel(".lk-row").count()) > 0,
    );
    await sitePage.keyboard.press("Escape");
    check(
      "Esc with no pick on never closes the panel",
      (await panel(".lk-row").count()) > 0,
    );
    await panel(".lk-note a").click();
    check(
      "back from a pick to the page's keys",
      sorted(await keys()) === sorted(ON_ACCOUNT),
    );

    // --- typed search ----------------------------------------------------
    await panel(".lk-q").fill("Hi Angus");
    check(
      "typing the text on screen finds the placeholder message",
      (await keys()).join() === "greeting",
      `${await keys()}`,
    );
    await startPick();
    await sitePage.keyboard.press("Escape");
    await until("Esc to end the pick", async () => !(await tagged()));
    check(
      "a cancelled pick keeps the typed search",
      (await panel(".lk-q").inputValue()) === "Hi Angus" &&
        (await keys()).join() === "greeting",
      `${await panel(".lk-q").inputValue()} · ${await keys()}`,
    );
    await panel(".lk-q").fill("never");
    check(
      "a match that isn't on this page is offered, not hidden",
      (await keys()).length === 0 &&
        (await panel(".lk-note a").textContent()) === "1 more not on this page",
      await panel(".lk-note").textContent(),
    );
    await panel(".lk-note a").click();
    check(
      "following it searches every key",
      (await keys()).join() === "unused_key",
      `${await keys()}`,
    );
    await panel(".lk-q").fill("");
    await panel('[data-tab="page"]').click();

    // --- the list follows the page ---------------------------------------
    await panel(".lk-row").filter({ hasText: "page_title" }).hover();
    const boxed = await until("a box on the page", async () => {
      const box = await panel(".lk-box").first().boundingBox();
      const title = await sitePage.locator("#title").boundingBox();
      return (
        box &&
        box.x <= title.x &&
        box.y <= title.y &&
        box.x + box.width >= title.x + title.width
      );
    }).catch(() => false);
    check("hovering a key boxes its text on the page", boxed);
    await sitePage.mouse.move(5, 5);
    check(
      "the box goes when the row is left",
      (await panel(".lk-box").count()) === 0,
    );

    await sitePage.click("#open");
    await until("the dialog's key", async () =>
      (await keys()).includes("dialog_title"),
    ).catch(() => {});
    check(
      "a dialog opening adds its key",
      (await keys()).includes("dialog_title"),
    );
    await sitePage.click("#shut");
    await until(
      "the dialog's key to go",
      async () => !(await keys()).includes("dialog_title"),
    ).catch(() => {});
    check(
      "…and closing it takes the key away again",
      sorted(await keys()) === sorted(ON_ACCOUNT),
      sorted(await keys()),
    );

    await sitePage.click("#nav-shipments");
    await until(
      "the new route's keys",
      async () =>
        sorted(await keys()) === "nav_account nav_shipments shipments_title",
    ).catch(() => {});
    check(
      "in-app navigation swaps the list to the new route's keys",
      sorted(await keys()) === "nav_account nav_shipments shipments_title",
      sorted(await keys()),
    );
    check(
      "the panel survives the navigation",
      (await panel(".lk-meta").count()) === 1,
    );

    // --- the panel itself --------------------------------------------------
    const head = await panel(".lk-head").boundingBox();
    await sitePage.mouse.move(head.x + 60, head.y + 10);
    await sitePage.mouse.down();
    await sitePage.mouse.move(head.x - 140, head.y + 90, { steps: 4 });
    await sitePage.mouse.up();
    const moved = await panel(".lk-head").boundingBox();
    check(
      "dragging the header moves the panel",
      Math.round(moved.x - head.x) === -200 &&
        Math.round(moved.y - head.y) === 80,
      `${moved.x - head.x}, ${moved.y - head.y}`,
    );

    const hookOn = () =>
      sitePage.evaluate(() => {
        const p = document.getElementById("app").__vue_app__._context.provides;
        const s = Object.getOwnPropertySymbols(p).find(
          (s) => p[s]?.global?.messages,
        );
        return p[s].global.getPostTranslationHandler() !== null;
      });
    check("while open, the finder listens to translations", await hookOn());
    await panel(".lk-x").click();
    check(
      "× removes the panel and stops listening",
      (await sitePage.locator("#__bns_langkey").count()) === 0 &&
        !(await hookOn()) &&
        !(await tagged()),
    );

    // --- the shortcut's path: bg.js langkeyCommand, in the popup's theme ---
    const [{ id: tabId }] = await ext.evaluate(
      (windowId) => chrome.tabs.query({ windowId }),
      win.id,
    );
    const shortcut = async () =>
      (await worker()).evaluate(
        (id) => chrome.tabs.get(id).then(langkeyCommand),
        tabId,
      );
    await ext.evaluate(() => chrome.storage.local.set({ showLangkey: false }));
    const off = await shortcut();
    check(
      "with the card unticked, the shortcut does nothing",
      off === null && (await sitePage.locator("#__bns_langkey").count()) === 0,
      JSON.stringify(off),
    );
    await ext.evaluate(() =>
      chrome.storage.local.set({ showLangkey: true, theme: "dark" }),
    );
    const opened = await shortcut();
    check(
      "the shortcut opens the panel, in the popup's theme",
      opened?.open === true &&
        (await sitePage
          .locator("#__bns_langkey")
          .getAttribute("data-theme")) === "dark",
      JSON.stringify(opened),
    );
    check("…on a pick", (await veil()) === 1);
    // This fixture has no langkey-routes.json, and neither has a dev
    // server's page: there are no pages to tag a key with, and the panel is
    // the finder it was without them (the tags: test_langkey_routes.e2e.js).
    const codeTab = panel('[data-tab="code"]');
    await until("no page data", () => codeTab.isHidden()).catch(() => {});
    await panel('[data-tab="all"]').click();
    const noPages = await panel(".lk-note").textContent();
    check(
      "with no page file, the Page code tab goes and All says why",
      (await codeTab.isHidden()) &&
        /No page tags: .*no langkey-routes\.json/.test(noPages),
      noPages,
    );
    check(
      "…and no key carries a page tag",
      (await panel(".lk-tag").count()) === 0,
    );
    await panel('[data-tab="page"]').click();
    const hostTheme = () =>
      sitePage.locator("#__bns_langkey").getAttribute("data-theme");
    await ext.evaluate(() => chrome.storage.local.set({ theme: "light" }));
    await until("light", async () => (await hostTheme()) === "light").catch(
      () => {},
    );
    const wentLight = (await hostTheme()) === "light";
    await ext.evaluate(() => chrome.storage.local.set({ theme: "system" }));
    await until("auto", async () => (await hostTheme()) === null).catch(
      () => {},
    );
    check(
      "the popup's theme toggle reaches the open panel",
      wentLight && (await hostTheme()) === null,
    );
    await panel(".lk-q").fill("canc");
    check(
      "typing in the search box ends the pick",
      (await veil()) === 0 && !(await tagged()),
    );
    popup = await openPopup();
    const label = await until("card button", () =>
      popup.evaluate(`document.querySelector("#lk-go").textContent`),
    );
    check("with the panel up, the card's button closes it", label === "Close");
    await popup.evaluate(`document.querySelector("#lk-go").click()`);
    await until(
      "panel gone",
      async () => (await sitePage.locator("#__bns_langkey").count()) === 0,
    ).catch(() => {});
    check(
      "…and it does",
      (await sitePage.locator("#__bns_langkey").count()) === 0,
    );
    // unticking the card turns the tool off: an open finder closes, and
    // none opens where none was up
    const reopened = (await shortcut())?.open === true;
    await ext.evaluate(() => chrome.storage.local.set({ showLangkey: false }));
    await until(
      "panel closed by the untick",
      async () => (await sitePage.locator("#__bns_langkey").count()) === 0,
    ).catch(() => {});
    const closedByUntick =
      (await sitePage.locator("#__bns_langkey").count()) === 0;
    await ext.evaluate(() => chrome.storage.local.set({ showLangkey: true }));
    await ext.evaluate(() => chrome.storage.local.set({ showLangkey: false }));
    await sleep(500);
    check(
      "unticking the card closes an open finder, and opens none",
      reopened &&
        closedByUntick &&
        (await sitePage.locator("#__bns_langkey").count()) === 0,
    );
    await ext.evaluate(() => chrome.storage.local.set({ showLangkey: true }));

    // --- off the member centre the card is a locked row --------------------
    await sitePage.goto(SITE);
    popup = await openPopup();
    const where = await until("locked status line", () =>
      popup.evaluate(`document.querySelector("#lk-summary").textContent`),
    );
    check(
      "off MCR the card is locked and says where it works",
      where === "MCR pages only" &&
        (await popup.evaluate(`document.querySelector("#lk").matches(".na")`)),
      where,
    );

    return pass;
  },
  { serve },
);
