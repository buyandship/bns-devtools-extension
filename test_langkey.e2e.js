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
// would be (a separate Vue app handed a finished string). #echo is
// hardcoded too, and reads like page_title, which is rendered: MCR's
// sidebar is the API's words, and one of them reads like a key on the page.
// #mixed's words are hardcoded and its title a key's; #longer only starts
// like a message, and #literal only with its angle brackets taken for
// markup; #eta-plain reads like one that has markup.
// Shipments re-renders nothing by itself, so the finder's own re-renders
// can be counted there (__writes); its #keyed row is keyed on its
// translated text, as MCR's Buyforyou guides are.
// The page listens the way MCR does (found in review: the finder passed
// against a fixture with no listeners of its own and failed on MCR): the
// dialog closes on Esc coming UP, on document (OverlayHandler.ts); the menu
// closes on any click outside it, heard on window in the capture phase
// (vueuse onClickOutside); <how-it-works> draws WordPress text in its own
// shadow tree; Late translates in setup(), where no re-render reaches.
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
  terms_html: 'Read our <a id="terms" href="#t">terms of use</a> first',
  drawer_title: "How it works",
  option_sea: "By sea",
  late_label: "Made in setup",
  share_terms: "Details are in",
  share_link: '<a id="share" href="#s">the group post</a>',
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
  "terms_html",
  "drawer_title",
  "share_terms",
  "share_link",
];

// The Account page has no room left for another line: with one more
// block element, the pick on #greeting stopped landing. Add to a line.
const PAGE = `<!doctype html><meta charset="utf-8"><title>MCR fixture</title>
<style>body { font: 14px system-ui; margin: 24px } button, input { font: inherit; padding: 6px 12px }</style>
<div id="app"></div>
<script src="/lib/vue.js"></script>
<script src="/lib/vue-i18n.js"></script>
<script src="/lib/vue-router.js"></script>
<script>
  customElements.define("how-it-works", class extends HTMLElement {
    connectedCallback() {
      this.attachShadow({ mode: "open" }).innerHTML = "<p>WordPress text</p>";
    }
  });
  const Late = {
    setup() { return { label: VueI18n.useI18n().t("late_label") }; },
    template: \`<p id="late">{{ label }}</p>\`,
  };
  const Account = {
    components: { Late },
    data: () => ({ open: false, shown: false, ticks: 0, menu: false, late: false, churn: false, spin: 0 }),
    mounted() {
      // re-renders on a timer, as MCR's countdown components do
      setInterval(() => this.ticks++, 200);
      setInterval(() => this.churn && this.spin++, 100);
      document.addEventListener("keyup", (e) => { if (e.key === "Escape") this.open = false; });
      addEventListener("click", (e) => {
        if (!e.composedPath().includes(this.$refs.menu)) this.menu = false;
      }, true);
    },
    template: \`<main>
      <p><button id="dd" @click="menu = true">ship by</button></p>
      <ul v-if="menu" ref="menu" id="menu"><li id="opt">{{ $t("option_sea") }}</li></ul>
      <h1 id="title">{{ $t("page_title") }}</h1>
      <p id="greeting">{{ $t("greeting", { firstName: "Angus" }) }}</p>
      <p><button id="cancel0">{{ $t("order_cancel") }}</button>
        <button id="cancel1">{{ $t("address_cancel") }}</button>
        <button id="cancel2">{{ $t("account_cancel") }}</button></p>
      <p id="two">{{ $t("blog_title") }} · {{ $t("news_title") }}</p>
      <p><input id="search" :placeholder="$t('search_placeholder')" /></p>
      <p id="eta" v-html="$t('eta_html')"></p>
      <p id="notice" v-html="$t('terms_html')"></p>
      <section id="drawer"><h3>{{ $t("drawer_title") }}</h3>
        <how-it-works id="how" style="display: block"></how-it-works></section>
      <button id="late-btn" @click="late = !late">late</button>
      <Late v-if="late" />
      <button id="churn" @click="churn = !churn">churn</button>
      <span v-if="churn" :key="spin">·</span>
      <i18n-t keypath="profile_link" tag="p" id="profile"></i18n-t>
      <p id="plain">Never rendered</p>
      <p id="none">Not a message at all</p>
      <p id="stray">terms of use</p>
      <p id="echo">Editor's picks</p>
      <button id="mixed" :title="$t('drawer_title')">Cancel</button>
      <span id="literal">Cancel &lt;order&gt;</span>
      <p id="longer">Cancel <b>this order</b></p>
      <p id="eta-plain">Ships in 7 - 14 days</p>
      <p id="composed" v-html="$t('share_terms') + ' ' + $t('share_link')"></p>
      <p id="ticks">{{ ticks }}</p>
      <div v-show="shown" id="vshow">{{ $t("hidden_title") }}</div>
      <button id="reveal" @click="shown = true">reveal</button>
      <button id="open" @click="open = true">open dialog</button>
      <div v-if="open"><h3 id="dialog">{{ $t("dialog_title") }}</h3>
        <button id="shut" @click="open = false">x</button></div>
    </main>\`,
  };
  const Shipments = {
    data: () => ({ keyed: false }),
    computed: { again() { return [this.$t("shipments_title")]; } },
    template: \`<main><h1 id="shipments">{{ $t("shipments_title") }}</h1>
      <button id="keyed-btn" @click="keyed = !keyed">keyed</button>
      <template v-if="keyed"><p v-for="x in again" :key="x" id="keyed">{{ x }}</p></template>
    </main>\`,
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
  // every re-render the finder asks for is one of these
  window.__writes = 0;
  const write = i18n.global.setLocaleMessage;
  i18n.global.setLocaleMessage = (...a) => (window.__writes++, write(...a));
  const app = Vue.createApp({
    template: \`<nav><router-link id="nav-account" to="/account">{{ $t("nav_account") }}</router-link> ·
      <router-link id="nav-shipments" to="/shipments">{{ $t("nav_shipments") }}</router-link></nav>
      <router-view />\`,
  });
  app.config.compilerOptions.isCustomElement = (tag) => tag === "how-it-works";
  app.use(router).use(i18n).mount("#app");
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
    // the hovered row's box is around this element of the page
    const boxedAround = (sel) =>
      until("a box on the page", async () => {
        const box = await panel(".lk-box").first().boundingBox();
        const at = await sitePage.locator(sel).boundingBox();
        return (
          box &&
          box.x <= at.x &&
          box.y <= at.y &&
          box.x + box.width >= at.x + at.width
        );
      }).catch(() => false);
    // the kind of box around this element, and what its chip says
    const boxOn = (sel) =>
      sitePage.evaluate((sel) => {
        const at = document.querySelector(sel).getBoundingClientRect();
        const box = [
          ...document
            .getElementById("__bns_langkey")
            .shadowRoot.querySelectorAll(".lk-box"),
        ].find((b) => {
          const r = b.getBoundingClientRect();
          return (
            r.left <= at.left &&
            r.top <= at.top &&
            r.right >= at.right &&
            r.bottom >= at.bottom
          );
        });
        return box
          ? `${box.classList.contains("alike") ? "dashed" : "solid"} ${box.textContent}`.trim()
          : "none";
      }, sel);
    // …once the hover's boxes are up: they wait for a pass of the app
    const boxesOn = async (...sels) => {
      await until("a box on the page", () => panel(".lk-box").count()).catch(
        () => {},
      );
      return (await Promise.all(sels.map(boxOn))).join(" | ");
    };
    const sorted = (a) => [...a].sort().join(" ");

    sitePage.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
    await sitePage.goto(SITE + MCR);
    await sitePage.waitForSelector("#title");

    // --- the card reads the page and opens the panel on the incognito tab
    // (a developer-options card: ticked there first)
    await ext.evaluate(() =>
      chrome.storage.local.set({ devMode: true, showLangkey: true }),
    );
    let popup = await openPopup();
    const status = await until("card status line", () =>
      popup.evaluate(`document.querySelector("#lk-summary").textContent`),
    );
    check(
      "card names the page's locale and key count",
      status === "en_US · 23 keys",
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
      (await panel(".lk-meta").textContent()) === "en_US · 23 keys",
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
    // said where the click was, on the page: a line added to the row moved
    // every row under it
    const done = (await panel(".lk-tip.lk-done").allTextContents()).join();
    check(
      "…and the page says so: the key by the cursor, the picked text boxed green",
      done === "address_cancel✓ copied" &&
        (await panel(".lk-box.ok").count()) === 1 &&
        (await boxedAround("#cancel1")),
      done,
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
        (await panel(".lk-note").textContent()).includes(
          "No key was seen making",
        ),
      `${await keys()} · ${await panel(".lk-note").textContent()}`,
    );
    const guessed = async () =>
      `${await panel(".lk-row.guess").count()} · ${await panel(".lk-tag").allTextContents()}`;
    check(
      "…as a guess, which says the key isn't on the page",
      (await guessed()) === "1 · not seen on this page",
      await guessed(),
    );
    await panel(".lk-row").hover();
    check(
      "a guess boxes the text that was picked, dashed",
      (await boxesOn("#plain")) === "dashed picked · no key seen",
      await boxesOn("#plain"),
    );
    await sitePage.mouse.move(5, 5);
    // MCR's sidebar: the API's words, reading like a key that is on the
    // page for another text
    await startPick();
    await sitePage.mouse.move(...(await centre("#echo")));
    const unseen = async () =>
      `${await panel(".lk-box.alike").count()} · ${await panel(".lk-tip:not(.lk-done)").textContent()}`;
    check(
      "text no key made is boxed dashed under the cursor, its guess unnamed",
      (await unseen()) ===
        "1 · no key seen making this text1 key reads the same · click to list",
      await unseen(),
    );
    await sitePage.mouse.click(...(await centre("#echo")));
    await until("the pick to end", async () => !(await tagged()));
    check(
      "a guess that is on the page for another text says so",
      (await keys()).join() === "page_title" &&
        (await guessed()) === "1 · rendered elsewhere on this page",
      `${await keys()} · ${await guessed()}`,
    );
    await panel(".lk-row").hover();
    check(
      "…and boxes both: the picked text dashed, the key's own solid",
      (await boxesOn("#echo", "#title")) ===
        "dashed picked · no key seen | solid this key",
      await boxesOn("#echo", "#title"),
    );
    await sitePage.mouse.move(5, 5);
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

    // --- the page's own listeners (MCR's, see the fixture) ----------------
    await pick("#terms");
    check(
      "picks the link inside a v-html message",
      (await keys()).join() === "terms_html",
      `${await keys()}`,
    );
    check(
      "…and boxes it green, though the pick's end re-rendered the link away",
      (await panel(".lk-box.ok").count()) === 1 &&
        (await boxedAround("#terms")),
    );
    // MCR's Facebook-sharing terms: two messages joined in one v-html
    await pick("#share");
    check(
      "…and the link in a v-html made of two messages, as its own key",
      (await keys()).join() === "share_link",
      `${await keys()}`,
    );
    await startPick();
    await sitePage.mouse.click(...(await centre("#stray")));
    check(
      "…but plain text that reads like part of that message has no key",
      (await tagged()) && (await veil()) === 1,
      `${await keys()}`,
    );
    await sitePage.mouse.click(...(await centre("#how")));
    check(
      "text in an element's own shadow tree has no key: not its neighbour's",
      (await tagged()) && (await veil()) === 1,
      `${await keys()}`,
    );
    // the veil takes real clicks during a pick: opened from the page's side
    await sitePage.evaluate(() => document.getElementById("open").click());
    await sitePage.keyboard.press("Escape");
    await until("Esc to end the pick", async () => !(await tagged()));
    check(
      "Esc that ends a pick leaves the page's dialog open",
      (await sitePage.locator("#dialog").count()) === 1,
    );
    await panel(".lk-q").click();
    await sitePage.keyboard.press("Escape");
    check(
      "…and so does Esc typed in the search box",
      (await sitePage.locator("#dialog").count()) === 1,
    );
    await sitePage.click("#shut");
    // a component that mounts during a pick and translates in setup()
    await startPick();
    await sitePage.evaluate(() => document.getElementById("late-btn").click());
    await until("the late text, tagged", () =>
      sitePage.evaluate(() =>
        /\uFEFF/.test(document.getElementById("late")?.textContent ?? ""),
      ),
    );
    await sitePage.keyboard.press("Escape");
    await until("the pick to end", async () => !(await tagged())).catch(
      () => {},
    );
    check(
      "no tag outlasts the pick, even on text translated in setup()",
      !(await tagged()),
    );
    await sitePage.click("#late-btn");
    // a dropdown that closes on the click: opened first, then the finder by
    // its shortcut's route (the Pick button's own click would close it)
    await panel(".lk-x").click();
    await sitePage.click("#dd");
    await sitePage.evaluate(() => void window.__bnsLangkey.toggle());
    await until("pick mode", tagged);
    await sitePage.mouse.click(...(await centre("#opt")));
    await until("the pick to end", async () => !(await tagged()));
    check(
      "a pick in a dropdown that closes on the click gives the option's key",
      (await keys()).join() === "option_sea" &&
        (await copied()).endsWith(",option_sea"),
      `${await keys()} · copied ${await copied()}`,
    );
    await panel(".lk-note a").click();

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
    check(
      "hovering a key boxes its text on the page",
      await boxedAround("#title"),
    );
    check(
      "…solid where the key made it, dashed where text only reads the same",
      (await boxesOn("#title", "#echo")) ===
        "solid this key | dashed same wording · no key seen",
      await boxesOn("#title", "#echo"),
    );
    await panel(".lk-row").filter({ hasText: "order_cancel" }).hover();
    await until("the next row's boxes", async () =>
      (await boxOn("#cancel0")).startsWith("solid"),
    ).catch(() => {});
    check(
      "a lookalike another key made is named after that key",
      (await boxesOn("#cancel0", "#cancel1", "#cancel2")) ===
        "solid this key | dashed same wording · address_cancel | dashed same wording · account_cancel",
      await boxesOn("#cancel0", "#cancel1", "#cancel2"),
    );
    check(
      "…a button's own words aren't its title's key, and a longer text is no lookalike",
      (await boxesOn("#mixed", "#longer", "#literal")) ===
        "dashed same wording · no key seen | none | none",
      await boxesOn("#mixed", "#longer", "#literal"),
    );
    await panel(".lk-row").filter({ hasText: "share_link" }).hover();
    await until("the next row's boxes", async () =>
      (await boxOn("#composed")).startsWith("solid"),
    ).catch(() => {});
    const linkBoxes = async () =>
      `${await boxesOn("#composed")} · ${await panel(".lk-box.alike").count()} dashed`;
    check(
      "a message that is all one link isn't its own link's lookalike",
      (await linkBoxes()) === "solid · 0 dashed",
      await linkBoxes(),
    );
    await panel(".lk-row").filter({ hasText: "eta_html" }).hover();
    await until("the next row's boxes", async () =>
      (await boxOn("#eta")).startsWith("solid"),
    ).catch(() => {});
    check(
      "a message with markup is boxed, and so is plain text that reads like it",
      (await boxesOn("#eta", "#eta-plain")) ===
        "solid this key | dashed same wording · no key seen",
      await boxesOn("#eta", "#eta-plain"),
    );
    await panel(".lk-row").filter({ hasText: "terms_html" }).hover();
    await until("the next row's boxes", async () =>
      (await boxOn("#notice")).startsWith("solid"),
    ).catch(() => {});
    check(
      "a box alone has no chip",
      (await boxesOn("#notice")) === "solid",
      await boxesOn("#notice"),
    );
    await sitePage.mouse.move(5, 5);
    check(
      "the box goes when the row is left",
      (await panel(".lk-box").count()) === 0,
    );
    await until("the hover's tags to go", async () => !(await tagged())).catch(
      () => {},
    );
    check("a hover leaves no invisible tags on the page", !(await tagged()));
    const rowTops = async () =>
      String(
        await panel(".lk-row").evaluateAll((rows) =>
          rows.map((r) => r.getBoundingClientRect().top),
        ),
      );
    // the hovers above scrolled the list: back first, or the click's own
    // scroll would be what moved the rows
    await panel(".lk-row")
      .filter({ hasText: "page_title" })
      .scrollIntoViewIfNeeded();
    const tops = await rowTops();
    await panel(".lk-row").filter({ hasText: "page_title" }).click();
    const said = await until("the copy's tip", () =>
      panel(".lk-tip.lk-done").boundingBox(),
    );
    const side = await panel(".lk-head").boundingBox();
    check(
      "a row's click copies its key and says so beside the panel, moving no row",
      (await copied()).endsWith(",page_title") &&
        said.x + said.width <= side.x &&
        (await rowTops()) === tops,
      `copied ${await copied()} · tip ends at ${said.x + said.width}, panel starts at ${side.x}`,
    );
    // a window with room on neither side of the panel (DevTools docked)
    await until(
      "that tip to fade",
      async () => (await panel(".lk-tip.lk-done").count()) === 0,
    );
    const wide = await sitePage.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
    }));
    await sitePage.setViewportSize({ width: 480, height: wide.height });
    await panel(".lk-row").filter({ hasText: "page_title" }).click();
    const narrow = await until("the copy's tip", () =>
      panel(".lk-tip.lk-done").boundingBox(),
    );
    check(
      "…and in a window too narrow for that, the tip stays in view",
      narrow.x >= 0 && narrow.x + narrow.width <= 480,
      `tip at ${narrow.x}–${narrow.x + narrow.width} of 480`,
    );
    await sitePage.setViewportSize(wide);
    await sitePage.mouse.move(5, 5);

    // …even on a page that removes an element ten times a second
    await sitePage.click("#churn");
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
    await sitePage.click("#churn");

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

    // --- what a hover costs ------------------------------------------------
    // a pass is two writes of the locale's messages: tags on, tags off
    await sleep(1200); // the navigation's own refresh is over
    const writes = () => sitePage.evaluate(() => window.__writes);
    const hoverCost = async (key, ...sels) => {
      const before = await writes();
      await panel(".lk-row").filter({ hasText: key }).hover();
      await sleep(400);
      const cost = `${(await writes()) - before} · ${(await Promise.all(sels.map(boxOn))).join(" | ")}`;
      await sitePage.mouse.move(5, 5);
      await sleep(100);
      return cost;
    };
    let cost = await hoverCost("shipments_title", "#shipments");
    check(
      "a hover runs one pass to find the key's text",
      cost === "2 · solid",
      cost,
    );
    cost = await hoverCost("shipments_title", "#shipments");
    check("…and the next hover reuses it", cost === "0 · solid", cost);
    await panel('[data-tab="all"]').click();
    await sitePage.click("#keyed-btn"); // translates again: the pass is stale
    await sitePage.waitForSelector("#keyed");
    cost = await hoverCost("unused_key");
    check("a key that isn't rendered costs no pass", cost === "0 · ", cost);
    await panel('[data-tab="page"]').click();
    cost = await hoverCost("shipments_title", "#shipments", "#keyed");
    check(
      "a row keyed on its translation is made anew by a pass, and still found",
      cost === "2 · solid | solid",
      cost,
    );
    cost = await hoverCost("shipments_title", "#shipments", "#keyed");
    check(
      "…on the next hover too, at a pass each: the old row is no evidence",
      cost === "2 · solid | solid",
      cost,
    );
    await sitePage.click("#keyed-btn");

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
      chrome.storage.local.set({ devMode: false, showLangkey: true }),
    );
    const devOff = await shortcut();
    check(
      "with developer options off, the shortcut does nothing",
      devOff === null &&
        (await sitePage.locator("#__bns_langkey").count()) === 0,
      JSON.stringify(devOff),
    );
    await ext.evaluate(() =>
      chrome.storage.local.set({ devMode: true, theme: "dark" }),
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

    // --- a finder that throws in the page says so in the card -------------
    await sitePage.evaluate(() => {
      window.__bnsLangkey.toggle = () => {
        throw new Error("boom");
      };
    });
    popup = await openPopup();
    await until("card button", () =>
      popup.evaluate(`document.querySelector("#lk-go").textContent`),
    );
    // raced with a clock: a popup that closes instead (the bug) leaves its
    // evaluate calls hanging, not rejected
    const gone = (ms) => sleep(ms).then(() => "");
    const failed = await Promise.race([
      popup
        .evaluate(`document.querySelector("#lk-go").click()`)
        .then(() =>
          until("the card to say so", () =>
            popup.evaluate(
              `document.querySelector("#lk-msg.err")?.textContent ?? ""`,
            ),
          ),
        )
        .catch(() => ""),
      gone(8000),
    ]);
    check("a finder that fails to start says so in the card", !!failed, failed);
    // the popup stays up on a failure; the next one can't open over it
    await Promise.race([
      popup.evaluate(`window.close()`).catch(() => {}),
      gone(2000),
    ]);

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
