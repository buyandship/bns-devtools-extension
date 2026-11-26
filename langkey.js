// Langkey Finder, the page half: runs in the MAIN world of a member-centre
// (MCR, bns-web-member) page, injected on demand by bg.js toggleLangkey —
// the popup card's button or the keyboard shortcut. Only the page's own
// world can reach vue-i18n (#app.__vue_app__). Also required by
// test_langkey.js for the pure parts at the top.
(() => {
  // --- tags ----------------------------------------------------------------
  // While picking, every translation carries its key's index as a run of
  // zero-width characters: U+FEFF, then six base-4 digits (4096 keys; MCR
  // has ~1,800). It is the only way to tell six identical "Cancel"s apart
  // (584 keys share their text with another, measured).
  const DIGITS = ["\u200B", "\u200C", "\u200D", "\u2060"];
  const TAG = /\uFEFF([\u200B\u200C\u200D\u2060]{6})/g;
  const tagFor = (i) =>
    "\uFEFF" +
    i
      .toString(4)
      .padStart(6, "0")
      .replace(/\d/g, (d) => DIGITS[d]);
  const tagsIn = (text) =>
    [...text.matchAll(TAG)].map((m) =>
      parseInt([...m[1]].map((c) => DIGITS.indexOf(c)).join(""), 4),
    );
  const untag = (text) => text.replace(/[\uFEFF\u200B\u200C\u200D\u2060]/g, "");

  // --- typed search --------------------------------------------------------
  // Could `typed` be this message as it reads on screen, or a part of it?
  // Markup isn't on screen, and a {placeholder} is whatever was put in it.
  function textMatches(message, typed) {
    const q = typed.trim().toLowerCase();
    const raw = message.toLowerCase();
    if (raw.includes(q)) return true;
    const shown = raw.replace(/<[^>]+>/g, "");
    if (shown.includes(q)) return true;
    return shown.includes("{") && spans(shown.split(/\{[^}]*\}/), q);
  }
  // `parts` are the message's own words between its placeholders. q fits if
  // it starts somewhere in one part, runs across at least one placeholder
  // (any text) and ends in a later part or in a placeholder. At least two
  // characters of q must be the message's own: the wildcard alone would
  // match everything.
  function spans(parts, q) {
    const rest = (j, r, own) => {
      for (let skip = 1; skip <= r.length; skip++) {
        const t = r.slice(skip);
        if (parts[j].startsWith(t) && own + t.length >= 2) return true;
        if (
          j < parts.length - 1 &&
          t.startsWith(parts[j]) &&
          rest(j + 1, t.slice(parts[j].length), own + parts[j].length)
        )
          return true;
      }
      return false;
    };
    for (let i = 0; i < parts.length - 1; i++)
      for (let s = 0; s <= parts[i].length; s++) {
        const tail = parts[i].slice(s);
        if (
          q.startsWith(tail) &&
          rest(i + 1, q.slice(tail.length), tail.length)
        )
          return true;
      }
    return false;
  }

  // vue-i18n messages → [key, text]; the two nested ones by dot path, the
  // form the post-translation hook reports them in
  function flatten(messages, prefix = "") {
    return Object.entries(messages ?? {}).flatMap(([k, v]) =>
      typeof v === "string"
        ? [[prefix + k, v]]
        : v && typeof v === "object"
          ? flatten(v, `${prefix}${k}.`)
          : [],
    );
  }

  if (typeof module !== "undefined") {
    module.exports = { tagFor, tagsIn, untag, textMatches, flatten };
    return;
  }
  // injected again on every toggle; the first copy stays
  if (window.__bnsLangkey) return;

  // The popup's tokens (popup.html :root and its light overrides), for a
  // panel that lives on someone else's page.
  const LIGHT = `--bg: #f3f4f6; --fg: #1f2937; --line: rgba(0,0,0,.1);
    --dim: #4b5563; --dimmer: #5a6472; --surface: #e4e7ec;
    --surface-border: rgba(0,0,0,.05); --control-border: rgba(0,0,0,.26);
    --code: #374151; --grip-hover: rgba(0,0,0,.04); --green: #059669;
    --warn: #b91c1c; --hid: #626a79; --scheme: light;`;
  // --hid is the panel's own: a hidden row's text. Light's --dimmer sat too
  // close to its --code to tell the rows apart (user call), so
  // light goes to the palest grey that still holds 4.5:1 on a hovered row.
  // Tokens sit on :host so the pick layer (outside the panel) gets them
  // too; the theme is the host's data-theme, as on the popup's <html>.
  const CSS = `
    :host { --orange: #f97316; --orange-soft: rgba(249,115,22,.15);
      --green: #34d399; --warn: #fca5a5; --bg: #16181f; --fg: #eaeef4;
      --line: rgba(255,255,255,.125); --dim: #c1c9d5; --dimmer: #9ba4b3;
      --surface: rgba(255,255,255,.13); --surface-border: rgba(255,255,255,.1);
      --control-border: rgba(255,255,255,.34); --code: #dfe5ed;
      --grip-hover: rgba(255,255,255,.07); --hid: #9ba4b3; --scheme: dark; }
    @media (prefers-color-scheme: light) {
      :host(:not([data-theme])) { ${LIGHT} }
    }
    :host([data-theme="light"]) { ${LIGHT} }
    .lk, .lk * { box-sizing: border-box; margin: 0; }
    /* pick mode: a veil over the page takes the click, the box marks the
       text under the cursor, the tip names its key */
    .lk-veil { position: fixed; inset: 0; cursor: crosshair; }
    .lk-box { position: fixed; pointer-events: none; border-radius: 4px;
      outline: 2px solid var(--orange); background: var(--orange-soft); }
    .lk-tip { position: fixed; pointer-events: none; max-width: 420px;
      padding: 7px 10px; border-radius: 8px; background: var(--fg);
      color: var(--bg); font: 12px/1.45 ui-monospace, Menlo, monospace;
      white-space: pre-line; word-break: break-all;
      box-shadow: 0 8px 24px rgba(0,0,0,.35); }
    .lk-tip small { display: block; opacity: .8; word-break: normal;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .lk-pick { font: 700 12px ui-monospace, Menlo, monospace;
      padding: 7px 10px; border-radius: 8px; cursor: pointer;
      white-space: nowrap; background: var(--surface); color: var(--fg);
      border: 1px solid var(--surface-border); }
    .lk-pick:hover, .lk-pick.on { background: var(--orange-soft); }
    /* the host's own all:initial resets color-scheme, hence the token */
    .lk { color-scheme: var(--scheme);
      position: fixed; top: 16px; right: 16px; width: 400px;
      max-height: 78vh; display: flex; flex-direction: column;
      border-radius: 11px; overflow: hidden; background: var(--bg);
      color: var(--fg); border: 1px solid var(--control-border);
      box-shadow: 0 10px 30px rgba(0,0,0,.35); font-size: 13px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
        sans-serif; }
    .lk-head { display: flex; align-items: baseline; gap: 8px;
      padding: 10px 12px; border-bottom: 1px solid var(--line);
      cursor: move; user-select: none; }
    .lk-title { font-weight: 600; }
    .lk-meta { flex: 1; font: 11px ui-monospace, Menlo, monospace;
      color: var(--dimmer); }
    .lk-x { border: 0; background: none; color: var(--dim); font-size: 16px;
      line-height: 1; cursor: pointer; padding: 2px 6px; border-radius: 6px; }
    .lk-x:hover { background: var(--grip-hover); }
    .lk-tools, .lk-tabs { display: flex; gap: 4px; padding: 10px 12px 0; }
    .lk-tabs { padding-top: 8px; }
    .lk-q { flex: 1; min-width: 0; font: 12px ui-monospace, Menlo, monospace;
      padding: 7px 9px; border-radius: 8px; background: var(--surface);
      color: var(--fg); border: 1px solid var(--surface-border);
      outline: none; }
    .lk-q::placeholder { color: var(--dimmer); }
    .lk-q:focus { border-color: var(--orange); }
    .lk-tabs button { flex: 1; font: 12px ui-monospace, Menlo, monospace;
      padding: 6px 0; border-radius: 8px; cursor: pointer;
      background: var(--surface); color: var(--dim);
      border: 1px solid var(--surface-border); }
    .lk-tabs button.on { background: var(--orange);
      border-color: var(--orange); color: #fff; font-weight: 700; }
    .lk-note { padding: 8px 12px; font-size: 11px; line-height: 1.5;
      color: var(--dimmer); }
    .lk-note a { color: var(--fg); cursor: pointer;
      text-decoration: underline; }
    .lk-list { flex: 1; min-height: 0; overflow-y: auto;
      border-top: 1px solid var(--line); }
    .lk-row { padding: 7px 12px; border-bottom: 1px solid var(--line);
      cursor: pointer; }
    .lk-row:hover { background: var(--grip-hover); }
    .lk-key { font: 12px ui-monospace, Menlo, monospace; color: var(--code);
      word-break: break-all; }
    .lk-text { font-size: 12px; color: var(--dim); margin-top: 2px;
      overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2;
      -webkit-box-orient: vertical; }
    /* a copy's answer: a box and a tip like the pick's, fading out */
    @keyframes lk-fade { 0%, 70% { opacity: 1; } 100% { opacity: 0; } }
    .lk-done { animation: lk-fade 1.5s forwards; }
    .lk-box.ok { outline-color: var(--green);
      background: color-mix(in srgb, var(--green) 18%, transparent); }
    .lk-tip.err { background: var(--warn); }
    /* the pages a key is on, as tags under it. Colour carries one meaning,
       the popup's "the tab is here" orange: links were green at first and
       read as "this page" (user report) — a link has an arrow */
    .lk-tags { font: 11px/1.4 ui-monospace, Menlo, monospace;
      margin-top: 1px; word-break: break-all; }
    .lk-tag { display: inline-block; margin: 3px 4px 0 0; padding: 1px 6px;
      border-radius: 5px; background: var(--surface); color: var(--dim);
      border: 1px solid var(--surface-border); text-decoration: none; }
    a.lk-tag:hover { text-decoration: underline; }
    .lk-tag.here { background: var(--orange-soft); color: var(--fg);
      border-color: var(--orange); font-weight: 700; }
    .lk-empty { padding: 14px 12px; font-size: 12px; color: var(--dimmer); }
    /* rendered into something hidden (a closed dialog): listed, set apart */
    /* italic too: AA caps how pale light's grey can go (user call) */
    .lk-row.hid .lk-key, .lk-row.hid .lk-text { color: var(--hid);
      font-style: italic; }
    .lk-row.hid .lk-key::after { content: " · hidden"; }
    /* text that only reads like the hovered key, or that no key was seen
       making: a dashed box, and a chip to say which. Greys for the page
       under it, not the panel's theme */
    .lk-box.alike { outline: 2px dashed #6b7280; background: transparent; }
    .lk-chip { position: absolute; left: 6px; top: -12px; padding: 0 6px;
      border-radius: 5px; white-space: nowrap; background: var(--orange);
      color: #fff; font: 700 10px/16px ui-monospace, Menlo, monospace; }
    .lk-box.alike .lk-chip { background: #374151; }
    /* a row that is a guess at the picked text, not its key */
    .lk-row.guess .lk-key::before { content: "? "; color: var(--orange);
      font-weight: 700; }
  `;

  const HOST_ID = "__bns_langkey";
  // "system" leaves data-theme off, so the media query above drives it
  const setTheme = (host, theme) => {
    if (theme && theme !== "system") host.dataset.theme = theme;
    else delete host.dataset.theme;
  };
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  // a .lk-box around a rect of the page; a .lk-tip by the cursor
  const frame = (box, r) =>
    Object.assign(box.style, {
      left: `${r.left - 3}px`,
      top: `${r.top - 3}px`,
      width: `${r.width + 6}px`,
      height: `${r.height + 6}px`,
    });
  const tipAt = (tip, x, y) => {
    tip.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - 440))}px`;
    tip.style.top = `${y + 110 > innerHeight ? y - 70 : y + 18}px`;
  };

  // One open finder. Everything it puts on the page — the panel, the
  // post-translation hook — lives in this closure and goes with close().
  function open(theme) {
    const app = document.getElementById("app")?.__vue_app__;
    const provides = app?._context.provides;
    // vue-i18n provides itself under a symbol whose description is empty in
    // production builds, so it's found by shape
    const sym =
      provides &&
      Object.getOwnPropertySymbols(provides).find(
        (s) => provides[s]?.global?.messages,
      );
    if (!sym) return { error: "no vue-i18n on this page yet" };
    const i18n = provides[sym].global;
    const locale = i18n.locale.value;
    const flat = flatten(i18n.messages.value[locale]);

    // --- which keys are on the page ---------------------------------------
    // vue-i18n calls the post-translation handler with (output, key) on
    // every translation. Recording them during one forced re-render gives
    // exactly what the page shows now, dynamically built keys included.
    const rendered = new Map(); // key → its output, since the last refresh
    const index = new Map(flat.map(([k], i) => [k, i]));
    // A pick is on: every translation carries its tag, for the whole pick.
    // Tagging only the pick's first render pass was tried in
    // review and undone: a component that re-renders by itself — MCR's
    // countdowns do, every second — came back untagged, and its identical
    // texts could no longer be told apart. The price of the whole pick: a
    // string the app translates in code meanwhile (a toast) keeps its tag.
    let tagging = false;
    // Which elements each key made, read off the tags (snapshot): key →
    // elements, and element → the key behind its text and behind each
    // attribute. null once anything is translated again — the same element
    // may hold another key's text by then — unless the translating is the
    // finder's own: `own` counts those under way.
    let exact = null;
    let madeBy = new Map();
    let own = 0;
    const before = i18n.getPostTranslationHandler();
    i18n.setPostTranslationHandler((out, key) => {
      if (!own) exact = null;
      if (!rendered.has(key)) changed();
      rendered.set(
        key,
        typeof out === "string"
          ? out
          : Array.isArray(out) // <i18n-t>: an array of VNodes and strings
            ? out.filter((x) => typeof x === "string").join("")
            : "",
      );
      const i = tagging ? index.get(key) : undefined;
      if (i === undefined) return out;
      // <i18n-t> must get an array back (a string throws in vue-i18n)
      return typeof out === "string"
        ? out + tagFor(i)
        : Array.isArray(out)
          ? [...out, tagFor(i)]
          : out;
    });
    // Every component that called t() while rendering runs again: messages
    // is a deep ref and a shallow copy counts as a change. (An empty
    // mergeLocaleMessage does not — measured against vue-i18n 11.4.)
    const rerender = () =>
      i18n.setLocaleMessage(locale, { ...i18n.getLocaleMessage(locale) });
    let refreshedAt = 0;
    function refresh() {
      refreshedAt = Date.now();
      rendered.clear();
      rerender();
    }
    // Wording can't say which key made a text, or whether one did: MCR's
    // sidebar is the API's words, and reads like three keys. The tags can,
    // while they are on the page.
    function snapshot() {
      exact = new Map();
      madeBy = new Map();
      for (const [e, t, attr] of pageTexts())
        for (const i of tagsIn(t)) {
          const k = flat[i]?.[0];
          if (!k) continue;
          exact.set(k, (exact.get(k) ?? new Set()).add(e));
          // by attribute (none = its text): a button's own words may be
          // nobody's while its title is a key's
          const by = madeBy.get(e) ?? new Map();
          madeBy.set(e, by);
          if (!by.has(attr)) by.set(attr, k);
        }
    }
    // The tags come off: one more render, the finder's own, and a scrub of
    // what no render reaches. Counted, so a pick's end and a hover's pass
    // overlapping can't end each other's.
    function tagsOff() {
      tagging = false;
      own++;
      rerender();
      // after Vue has put the untagged texts back; not into a new pick
      setTimeout(() => {
        tagging || scrub();
        own--;
      });
    }
    // Runs `then` with the snapshot good. A pick has the tags on already.
    // Otherwise one pass puts them on and takes them off: two re-renders of
    // the whole app, so it is paid when a row is hovered and something was
    // translated since the last one, never on a timer. The tags are on the
    // page for one tick outside a pick; what they can do there is the
    // pick's own risk, for a far shorter time.
    // A snapshot whose elements have left the page is no good either: rows
    // keyed on their translated text (MCR's Buyforyou guides) are made anew
    // by the tags going on and again by their coming off, and the new ones
    // were never read. There, every hover is a pass.
    let waiting = null; // the hovers of a pass under way
    function withExact(then) {
      if (exact && [...madeBy.keys()].every((e) => e.isConnected))
        return then();
      if (endPick) return (snapshot(), then());
      if (waiting) return waiting.push(then);
      waiting = [then];
      tagging = true;
      own++;
      rerender();
      setTimeout(() => {
        own--;
        snapshot();
        // a pick that began meanwhile keeps the tags
        if (!endPick) tagsOff();
        const run = waiting;
        waiting = null;
        for (const f of run) f();
      });
    }
    // where a key is on the page, for certain: the displayed elements
    const made = (k) =>
      [...(exact?.get(k) ?? [])].filter(
        (e) => e.isConnected && e.getBoundingClientRect().width,
      );
    // What rendered earlier goes stale when it leaves the page — a dialog
    // closing, a route change — so removed elements trigger a refresh.
    // Elements only: Vue swaps the text node on every text update, and a
    // countdown would otherwise re-render the whole app on each tick. The
    // refresh itself removes nothing (same output, no DOM change).
    // Anything else may have shown or hidden something (v-show is a style
    // change): that only redraws the list, for its "hidden" marks.
    // Gone, not moved: a carousel's loop re-inserts its slides (Swiper on
    // /account, every 3s), and a move makes nothing stale.
    // Not a debounce (it was until a review): a page that keeps
    // removing elements pushed it back for good. And at most one a second:
    // each is a re-render of the whole app.
    let staleTimer;
    const watcher = new MutationObserver((records) => {
      // the finder's own pass swaps the elements inside a v-html message:
      // nothing left the page
      if (own) return changed();
      const gone = records.some((r) =>
        [...r.removedNodes].some((n) => n.nodeType === 1 && !n.isConnected),
      );
      if (!gone) return changed();
      staleTimer ??= setTimeout(
        () => {
          staleTimer = null;
          refresh();
        },
        Math.max(200, refreshedAt + 1000 - Date.now()),
      );
    });
    watcher.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class", "hidden"],
    });

    // --- the panel ---------------------------------------------------------
    const host = el("div");
    host.id = HOST_ID;
    host.style.cssText =
      "all:initial;position:fixed;top:0;left:0;z-index:2147483647";
    const shadow = host.attachShadow({ mode: "open" });
    // a constructed sheet: a page CSP's style-src has no say over it
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];
    const root = el("div", "lk");
    setTheme(host, theme);
    root.innerHTML = `
      <div class="lk-head"><span class="lk-title">🔤 Langkey Finder</span>
        <span class="lk-meta"></span>
        <button class="lk-x" aria-label="Close">×</button></div>
      <div class="lk-tools">
        <input class="lk-q" placeholder="Text you see, or part of a key" />
        <button class="lk-pick"></button>
      </div>
      <div class="lk-tabs"><button data-tab="page"></button>
        <button data-tab="code"></button>
        <button data-tab="all"></button></div>
      <div class="lk-note"></div>
      <div class="lk-list"></div>`;
    shadow.append(root);
    document.documentElement.append(host);
    const $ = (s) => root.querySelector(s);
    const q = $(".lk-q");
    const note = $(".lk-note");
    const list = $(".lk-list");
    $(".lk-meta").textContent =
      `${locale} · ${flat.length.toLocaleString()} keys`;

    let tab = "page";
    const hit = ([k, v], ql) =>
      k.toLowerCase().includes(ql) || textMatches(v, ql);

    // --- which pages a key is on (langkey-routes.js) -----------------------
    // From the file the page's build wrote, fetched as the panel opens.
    // data: key → routes; here: the keys this route's code holds. error:
    // the build has no file (a dev server), and the panel is the finder it
    // was without page data.
    const pages = { data: null, here: null, error: "" };
    // in the code every page loads: no page can be named for it
    const sharedKey = (k) => !!pages.data?.shared.has(k);
    // …or the page says so itself: the key was translated here
    const codeKey = (k) =>
      !!pages.here?.keys.has(k) ||
      sharedKey(k) ||
      !!pages.data?.sharedLikely.has(k) ||
      rendered.has(k);
    const GUESS_TIP = [
      "A guess: this page's code makes key names like this one while it",
      "runs (a template such as reason_${code}), so it probably shows it.",
    ];
    const SHARED_TIP = [
      "In the code every page loads: menus, alerts, shared messages.",
      "It can show on any page — the build can't tell which.",
    ];
    const RUNTIME_TIP = [
      "The app puts this key's name together while it runs,",
      "so the build can't say which other pages show it.",
    ];
    // The tags under a key, on every tab, as [text, link?, here?, tip?]:
    // the pages whose code holds it. "Can show", not "does show".
    function pageTags(k) {
      const tags = [];
      if (!pages.data) return tags;
      if (tab === "code" && !rendered.has(k)) tags.push(["not rendered"]);
      // The page in front first, in orange. By part, not by path: a layout
      // and its index page share a path, and /account's keys aren't on
      // /account/credits.
      const here = new Set(pages.here?.parts);
      // a page whose code only builds the key at runtime is a guess: "?"
      const sure = pages.data.byKey.get(k) ?? [];
      const guess = new Set(
        (pages.data.likely.get(k) ?? []).filter((p) => !sure.includes(p)),
      );
      const parts = [...sure, ...guess].sort(
        (a, b) => here.has(b) - here.has(a),
      );
      if (
        !parts.some((p) => here.has(p)) &&
        rendered.has(k) &&
        pages.here?.path
      )
        tags.push([pages.here.path, null, true]);
      for (const p of parts.slice(0, 6)) {
        const text = guess.has(p) ? `${p.label} ?` : p.label;
        const tip = guess.has(p) ? GUESS_TIP : null;
        tags.push(
          here.has(p)
            ? [text, null, true, tip]
            : p.path.includes(":") // needs a real id: nowhere to link to
              ? [text, null, false, tip]
              : [`${text} ↗`, pages.data.href(p.path), false, tip],
        );
      }
      // the rest are listed when the tag is hovered
      if (parts.length > 6)
        tags.push([
          `+${parts.length - 6} more`,
          null,
          false,
          parts.slice(6).map((p) => p.label),
        ]);
      // "shared" is the user's word for it; "app shell" was
      // developer language
      if (sharedKey(k)) tags.push(["shared", null, false, SHARED_TIP]);
      else if (pages.data.sharedLikely.has(k))
        tags.push(["shared ?", null, false, [...GUESS_TIP, ...SHARED_TIP]]);
      else if (!parts.length)
        tags.push(
          rendered.has(k)
            ? ["built at runtime", null, false, RUNTIME_TIP]
            : ["no page — built at runtime, or unused"],
        );
      return tags;
    }

    // Redrawn only when what it shows changed: the page's mutations ask for
    // a redraw many times a second, and a rebuilt list loses its scroll
    // position.
    let drawn;
    let tagTip; // what a hovered tag has to say: the pages behind "+3 more"
    function fill(rows, empty, hid = new Set()) {
      // a by-text answer's rows are guesses, and say whether the guessed
      // key is anywhere on the page
      const guess = picked?.by === "text";
      const now = JSON.stringify([
        rows.map(([k]) => [k, hid.has(k), pageTags(k)]),
        empty,
        guess && [...picked.seen],
      ]);
      if (now === drawn) return;
      drawn = now;
      tagTip?.remove(); // its tag is about to go, with no mouseleave
      list.replaceChildren();
      if (!rows.length) list.append(el("div", "lk-empty", empty));
      for (const [k, v] of rows) {
        const row = el("div", hid.has(k) ? "lk-row hid" : "lk-row");
        row.append(el("div", "lk-key", k), el("div", "lk-text", v));
        const tags = el("div", "lk-tags");
        for (const [text, href, here, tip] of pageTags(k)) {
          const tag = el(href ? "a" : "span", "lk-tag", text);
          if (here) tag.classList.add("here");
          // the pick's tooltip, by the tag, while it's hovered — fixed in
          // the shadow root, so the scrolling list can't clip it
          if (tip) {
            tag.onmouseenter = () => {
              tagTip?.remove();
              tagTip = el("div", "lk-tip", tip.join("\n"));
              shadow.append(tagTip);
              const r = tag.getBoundingClientRect();
              const h = tagTip.offsetHeight;
              tagTip.style.left = `${Math.max(8, Math.min(r.left, innerWidth - tagTip.offsetWidth - 8))}px`;
              tagTip.style.top = `${r.bottom + 6 + h > innerHeight ? r.top - h - 6 : r.bottom + 6}px`;
            };
            tag.onmouseleave = () => tagTip?.remove();
          }
          if (href) {
            tag.href = href;
            tag.target = "_blank";
            tag.onclick = (e) => e.stopPropagation(); // not a copy
          }
          tags.append(tag);
        }
        if (guess) {
          row.classList.add("guess");
          const seen = picked.seen.has(k);
          const tag = el(
            "span",
            "lk-tag",
            seen ? "rendered elsewhere on this page" : "not seen on this page",
          );
          if (seen) tag.classList.add("here");
          tags.append(tag);
        }
        if (tags.firstChild) row.append(tags);
        row.onclick = () => copy(k, { row });
        row.onmouseenter = () => locate(k);
        row.onmouseleave = () => locate(null);
        list.append(row);
      }
    }
    // A copy is confirmed where the click was, and nothing in the panel
    // moves: a line added to the row moved every row under it, twice
    // (chosen on branch prototype/langkey-copied). `at` is where — after a
    // pick { rect, x, y }: the picked text's box turns green and the tip
    // that read "click to copy" names the key. After a row's click
    // { row }: a tip beside the panel, level with the row — at the cursor
    // it covered the next row.
    let saying = [];
    function said(k, err, at) {
      for (const e of saying) e.remove();
      const tip = el("div", err ? "lk-tip lk-done err" : "lk-tip lk-done", k);
      tip.append(
        el(
          "small",
          "",
          err ? "copy blocked — select the key instead" : "✓ copied",
        ),
      );
      shadow.append(tip); // over the panel
      saying = [tip];
      if (at.row) {
        const p = root.getBoundingClientRect();
        const w = tip.offsetWidth;
        const left = p.left - w - 8;
        // the panel dragged to the left edge: on its other side. Room on
        // neither (a narrow window, DevTools docked): over the row's end
        tip.style.left = `${Math.max(8, Math.min(left < 8 ? p.right + 8 : left, innerWidth - w - 8))}px`;
        tip.style.top = `${at.row.getBoundingClientRect().top}px`;
      } else {
        tipAt(tip, at.x, at.y);
        if (at.rect.width) {
          const box = el("div", err ? "lk-box lk-done" : "lk-box lk-done ok");
          frame(box, at.rect);
          shadow.prepend(box);
          saying.push(box);
        }
      }
      for (const e of saying) e.onanimationend = () => e.remove();
    }
    const copy = (k, at) =>
      navigator.clipboard.writeText(k).then(
        () => said(k, false, at),
        () => said(k, true, at),
      );

    // a line of the note the user can act on
    const link = (text, act) => {
      const a = el("a", "", text);
      a.onclick = act;
      return a;
    };
    // every change of view; any of them drops the last pick's answer
    const show = ({ to = tab, pick = null } = {}) => {
      tab = to;
      picked = pick;
      render();
    };

    const LIMIT = 200; // rows drawn; the note says when a list is cut
    function render() {
      const ql = q.value.trim().toLowerCase();
      const on = flat.filter(([k]) => rendered.has(k));
      // The code tab: every key the code this page loads can show. Not
      // rendered first — that is what the other tab can't tell — and last
      // the shared ones nothing on this page vouches for.
      const inCode = flat.filter(([k]) => codeKey(k));
      const rank = ([k]) =>
        rendered.has(k) ? 1 : pages.here?.keys.has(k) ? 0 : 2;
      // no file to read: the tab goes, and the panel is as it was without
      $('[data-tab="code"]').hidden = !!pages.error;
      if (pages.error && tab === "code") tab = "page";
      const pool = tab === "page" ? on : tab === "code" ? inCode : flat;
      const hid = hiddenKeys(on);
      const rows = (ql ? pool.filter((r) => hit(r, ql)) : [...pool]).sort(
        (a, b) =>
          (tab === "code" && rank(a) - rank(b)) ||
          hid.has(a[0]) - hid.has(b[0]), // hidden ones last
      );
      for (const b of root.querySelectorAll(".lk-tabs button"))
        b.classList.toggle("on", b.dataset.tab === tab);
      $('[data-tab="code"]').textContent =
        `Page code · ${pages.here ? inCode.length : "…"}`;
      $('[data-tab="page"]').textContent = `On this page · ${on.length}`;
      $('[data-tab="all"]').textContent =
        `All · ${flat.length.toLocaleString()}`;
      if (picked) {
        const n = picked.rows.length;
        note.textContent =
          picked.by === "text"
            ? `No key was seen making “${picked.text}” — it may be the server's own text, or made before the finder opened. ${n > 1 ? `${n} keys read the same: guesses` : "1 key reads the same: a guess"}. `
            : n > 1
              ? `“${picked.text}” holds ${n} keys — click one to copy. `
              : `Picked “${picked.text}”. `;
        note.append(link("← back to the list", () => show()));
        return fill(picked.rows); // a pick's answer, in place of the list
      }
      note.textContent = ql
        ? `${rows.length} match${rows.length === 1 ? "" : "es"}. `
        : tab === "page"
          ? `Rendered on this page right now. Hover a key to see where, click to copy it.${hid.size ? " Greyed keys are in something hidden, like a closed dialog." : ""}`
          : tab === "code"
            ? "Every key this page's code can show, rendered or not. The tags are the pages a key is on. "
            : `Every key in this language — type the text you see.${pages.error ? ` No page tags: ${pages.error}.` : ""} `;
      // typed text that is somewhere else (a toast, another page): say so
      // rather than show an empty list
      const elsewhere =
        tab === "page" && ql
          ? flat.filter((r) => !rendered.has(r[0]) && hit(r, ql)).length
          : 0;
      if (rows.length > LIMIT)
        note.append(
          ` First ${LIMIT} of ${rows.length.toLocaleString()} shown${ql ? "" : " — type to narrow them down"}. `,
        );
      if (elsewhere)
        note.append(
          link(`${elsewhere} more not on this page`, () => show({ to: "all" })),
        );
      fill(
        rows.slice(0, LIMIT),
        ql || tab === "all"
          ? "Nothing matches."
          : tab === "code"
            ? "Reading this page's code…"
            : "No translated text has rendered on this page yet.",
        hid,
      );
    }
    // The hook fires once per translation and the observer once per
    // mutation: one redraw for the burst. A throttle, not a debounce — a
    // page that keeps animating would push a debounce back for good.
    // (A pick's answer isn't a list of what's rendered: left as it is.)
    let timer;
    function changed() {
      timer ??= setTimeout(() => {
        timer = null;
        picked || render();
      }, 150);
    }

    // --- pick: click a text on the page, get its key -----------------------
    // One-shot, and tags are on the page only for its duration: they ride
    // along wherever the app takes a translation (MCR passes four
    // URL-valued keys to window.open), and the veil swallows every click
    // meanwhile.
    // Opening the panel starts one (chosen on branch
    // prototype/langkey-open): "what is this text" is why it gets opened,
    // and the panel stays usable above the veil for everything else.
    const ATTRS = ["placeholder", "title", "aria-label", "alt", "value"];
    const keysIn = (node) =>
      [
        ...new Set(
          tagsIn(
            node.textContent +
              ATTRS.map((a) => node.getAttribute(a) ?? "").join(""),
          ),
        ),
      ].map((i) => flat[i]);
    // A link or bold part of a v-html message has no tag of its own: the tag
    // ends the whole message, outside it — in the v-html element's own text,
    // right after the message. So the part clicked belongs to the message
    // whose tag is the first one after it there. By place, not by words;
    // by words it went wrong twice in review. "The message's
    // words include the click's" gave untranslated text nearby — a number,
    // "days" — that message's key; "the element's whole text is the
    // message's" lost a v-html made of two messages (MCR's Facebook-sharing
    // terms). The words are still checked, as a guard on top.
    // ponytail: entities aren't decoded (&amp; ≠ &); no MCR message has one
    const reads = (s) => untag(s).replace(/\s+/g, " ").trim();
    const shown = (s) => reads(s.replace(/<[^>]+>/g, ""));
    function inMarkup(node, text) {
      for (
        let at = node, up = at.parentElement;
        up && up !== document.body;
        at = up, up = up.parentElement
      ) {
        if (!keysIn(up).length) continue;
        for (let n = at.nextSibling; n; n = n.nextSibling) {
          const [i] = n.nodeType === 3 ? tagsIn(n.nodeValue) : [];
          if (i === undefined) continue;
          const [k, v] = flat[i] ?? [];
          return v?.includes("<") && shown(rendered.get(k) ?? v).includes(text)
            ? [flat[i]]
            : [];
        }
        return [];
      }
      return [];
    }
    // what lies under the veil at (x, y)
    function under(veil, x, y) {
      veil.style.pointerEvents = "none";
      let node = document.elementFromPoint(x, y);
      veil.style.pointerEvents = "";
      if (!node) return null;
      let rows = keysIn(node);
      // an icon inside a button has no text of its own: its key is on a
      // parent. Text of its own without a tag is just untranslated text —
      // climbing from it would hand it a sibling's key. Nor from an element
      // that draws its own shadow tree (MCR's How-it-works views, WordPress
      // HTML): its text isn't the app's, and the climb handed it the drawer
      // title's key.
      while (
        !rows.length &&
        !node.textContent.trim() &&
        !node.shadowRoot &&
        node.parentElement &&
        node.parentElement !== document.body
      ) {
        node = node.parentElement;
        rows = keysIn(node);
      }
      const text = untag(node.textContent).trim().replace(/\s+/g, " ");
      let by = "tag";
      if (rows.length > 6) return { node, rows: [], by, text }; // a section
      if (!rows.length && text) rows = inMarkup(node, text);
      if (!rows.length && text) {
        // never passed the hook (a toast's separate app, a string made at
        // setup): the messages that read exactly like it
        // ponytail: exact text only — an interpolated toast finds nothing;
        // match with textMatches if that turns out to matter
        rows = flat.filter(([, v]) => v.trim() === text).slice(0, 8);
        by = "text";
      }
      return { node, rows, by, text: text.slice(0, 80) };
    }

    const pickBtn = $(".lk-pick");
    let picked = null; // the last pick's answer, shown in place of the list
    let endPick = null; // set while a pick is on
    // a pick's answer: the key(s) in place of the list, copied straight
    // away when there is one (the click is a user gesture)
    function answer(at, where) {
      // the answer isn't filtered by the search box, so text left there
      // would read as what was searched for; a cancelled pick keeps it
      q.value = "";
      show({ pick: at });
      if (at.rows.length === 1 && at.by === "tag") copy(at.rows[0][0], where);
    }
    function startPick() {
      if (endPick) return;
      tagging = true;
      rerender();
      const veil = el("div", "lk-veil");
      const box = el("div", "lk-box");
      const tip = el("div", "lk-tip");
      box.hidden = tip.hidden = true;
      shadow.prepend(veil, box, tip); // under the panel, which stays usable
      veil.onmousemove = (e) => {
        const at = under(veil, e.clientX, e.clientY);
        box.hidden = tip.hidden = !at?.rows.length;
        if (box.hidden) return;
        frame(box, at.node.getBoundingClientRect());
        // text no key was seen making: the dashed box, and its guesses
        // aren't named as if they were the answer
        const unseen = at.by === "text";
        box.classList.toggle("alike", unseen);
        tip.textContent = unseen
          ? "no key seen making this text"
          : at.rows.map(([k]) => k).join("\n");
        tip.append(
          el(
            "small",
            "",
            unseen
              ? `${at.rows.length} ${at.rows.length > 1 ? "keys read" : "key reads"} the same · click to list`
              : at.rows.length > 1
                ? `${at.rows.length} keys in this text · click to list`
                : "click to copy",
          ),
        );
        tipAt(tip, e.clientX, e.clientY);
      };
      veil.onmouseleave = () => (box.hidden = tip.hidden = true);
      // Read as the button goes down, not on the click: MCR's dropdowns
      // close on the click itself (vueuse onClickOutside, on window in the
      // capture phase, so ahead of the veil), and what was under the cursor
      // by then was the page beneath the menu — copied as the answer.
      let pressed = null;
      veil.onpointerdown = (e) => (pressed = under(veil, e.clientX, e.clientY));
      veil.onclick = (e) => {
        const at = pressed ?? under(veil, e.clientX, e.clientY);
        pressed = null;
        if (!at?.rows.length) return; // no key there: keep picking
        // measured now: the pick's end re-renders the page without its
        // tags, and a v-html message's link or bold part is a new element
        // by the time the copy is confirmed
        const where = {
          x: e.clientX,
          y: e.clientY,
          rect: at.node.getBoundingClientRect(),
        };
        // while the tags are still on: for the hovers to come, and whether
        // a guess is on the page at all
        snapshot();
        if (at.by === "text")
          at.seen = new Set(
            at.rows.map(([k]) => k).filter((k) => made(k).length),
          );
        stopPick();
        answer(at, where);
      };
      // Esc ends the pick and nothing else: MCR's own dialogs close on Esc
      const esc = (e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        escDown = true;
        stopPick();
      };
      addEventListener("keydown", esc, true);
      pickBtn.classList.add("on");
      pickBtn.textContent = "Click a text · Esc";
      endPick = () => {
        removeEventListener("keydown", esc, true);
        veil.remove();
        box.remove();
        tip.remove();
        tagsOff(); // the finder's own: the click's snapshot outlives it
        pickBtn.classList.remove("on");
        pickBtn.textContent = "🎯 Pick";
      };
    }
    // …and MCR closes them on the key coming up (OverlayHandler.ts listens
    // for keyup on document), so the Esc that ended a pick is stopped on
    // its way up too. For as long as the panel is open: the pick's own
    // listener is gone by then.
    let escDown = false;
    const escUp = (e) => {
      if (e.key !== "Escape" || !escDown) return;
      escDown = false;
      e.stopPropagation();
    };
    addEventListener("keyup", escUp, true);
    // What a pick leaves behind: a component that mounted during it and
    // translated in setup() (MCR's CouponCenterTabs) holds tagged strings
    // no re-render reaches. Off the page they come; a remount brings them
    // back, as a toast keeps its own (accepted).
    function scrub() {
      const clean = (s) => s.replace(TAG, "");
      const walker = document.createTreeWalker(document.body, 4); // text
      for (let n; (n = walker.nextNode());)
        if (clean(n.nodeValue) !== n.nodeValue)
          n.nodeValue = clean(n.nodeValue);
      for (const e of document.querySelectorAll(ATTRS.map((a) => `[${a}]`)))
        for (const a of ATTRS) {
          const v = e.getAttribute(a);
          if (v && clean(v) !== v) e.setAttribute(a, clean(v));
        }
    }
    function stopPick() {
      endPick?.();
      endPick = null;
    }
    pickBtn.textContent = "🎯 Pick";
    pickBtn.onclick = () => (endPick ? stopPick() : startPick());

    // typing is the other way to ask: it ends the pick the panel opened on,
    // so the veil and the tags don't outlast it
    q.oninput = () => {
      stopPick();
      show();
    };
    // the page's own keyboard shortcuts must not fire on typing here —
    // keyup too: that is where MCR's dialogs listen for Esc
    q.onkeydown = q.onkeyup = (e) => e.stopPropagation();
    for (const b of root.querySelectorAll(".lk-tabs button"))
      b.onclick = () => show({ to: b.dataset.tab });
    $(".lk-x").onclick = () => close();

    // Everywhere on the page a translation's text can be, as [element,
    // text, attribute?]: text nodes, and the attributes translations go into. Not
    // scripts and styles — inline state there holds the same strings.
    function pageTexts() {
      const out = [];
      const walker = document.createTreeWalker(document.body, 4); // text
      for (let n; (n = walker.nextNode());)
        if (!n.parentElement.matches("script, style, noscript, template"))
          out.push([n.parentElement, n.nodeValue]);
      for (const e of document.querySelectorAll(ATTRS.map((a) => `[${a}]`)))
        for (const a of ATTRS)
          if (e.hasAttribute(a)) out.push([e, e.getAttribute(a), a]);
      return out;
    }
    // Keys whose text is on the page only inside something hidden. MCR's
    // dialogs stay mounted behind v-show and translate their title while
    // closed, so every closed dialog's keys are "rendered" too.
    // ponytail: by text, so a hidden key that reads the same as a visible
    // one ("Cancel"), or whose output has markup, isn't marked; exact marks
    // would need the tags on the page permanently
    function hiddenKeys(rows) {
      const texts = pageTexts().map(([e, t]) => [
        t,
        e.checkVisibility({ visibilityProperty: true }),
      ]);
      return new Set(
        rows
          .map(([k]) => k)
          .filter((k) => {
            const needle = rendered.get(k)?.trim();
            const at = needle ? texts.filter(([t]) => t.includes(needle)) : [];
            return at.length && at.every(([, visible]) => !visible);
          }),
      );
    }

    // Where a listed key is on the page. A solid box is where the key made
    // the text; a dashed one is text that only reads the same from end to
    // end — another key's, or nobody's — and its chip says whose. Told by
    // wording alone, both got one box, and the sidebar's API text read as a
    // second use of the key (chosen on branch prototype/langkey-located).
    // The rows of a by-text answer are guesses at one text, the one picked:
    // each boxes it dashed, beside wherever the guessed key itself is.
    let boxes = [];
    let turn = 0; // a pass back after the cursor moved on draws nothing
    function draw(els, cls, chip) {
      let n = 0;
      for (const e of els.slice(0, 12)) {
        const r = e.getBoundingClientRect();
        if (!r.width) continue; // not displayed
        const box = el("div", cls);
        if (chip)
          box.append(
            el("span", "lk-chip", typeof chip === "string" ? chip : chip(e)),
          );
        frame(box, r);
        shadow.prepend(box);
        boxes.push(box);
        n++;
      }
      return n;
    }
    function locate(k) {
      const mine = ++turn;
      for (const b of boxes) b.remove();
      boxes = [];
      if (!k) return;
      const guess = picked?.by === "text";
      const dashed = guess
        ? draw([picked.node], "lk-box alike", "picked · no key seen")
        : 0;
      // a key that isn't rendered has no place to be found: no pass for it
      if (!rendered.has(k)) return;
      withExact(() => {
        if (mine !== turn) return;
        const sure = made(k);
        // Lookalikes, each with the key that made it (if one did): an
        // element whose whole wording is the key's, or an attribute's. The
        // whole element, as it reads: "Cancel <b>this order</b>" is no
        // "Cancel", and a message with markup has lookalikes too. Markup
        // is the message's to lose: the page's text is read as it is, or a
        // label that says "Cancel <order>" would be a "Cancel". `reads`
        // also untags: mid-pass, another key's text still has its tag on.
        // Not inside what the key made: a message that is all one link
        // reads like its own <a>.
        const want = shown(rendered.get(k) ?? "");
        const alike = new Map();
        if (!guess && want)
          for (const [e, t, attr] of pageTexts()) {
            const part = reads(t);
            if (!part || alike.has(e) || sure.some((s) => s.contains(e)))
              continue;
            if (
              attr
                ? part === want
                : want.includes(part) && reads(e.textContent) === want
            )
              alike.set(e, madeBy.get(e)?.get(attr));
          }
        const n =
          dashed +
          draw(
            [...alike.keys()],
            "lk-box alike",
            (e) => `same wording · ${alike.get(e) ?? "no key seen"}`,
          );
        // one kind of box needs no chip
        draw(sure, "lk-box", n ? "this key" : null);
      });
    }

    // dragged by its header, to get it off whatever it covers; where it
    // was isn't remembered
    $(".lk-head").onmousedown = (down) => {
      if (down.target.closest("button")) return;
      const r = root.getBoundingClientRect();
      const move = (e) =>
        Object.assign(root.style, {
          right: "auto",
          left: `${r.left + e.clientX - down.clientX}px`,
          top: `${r.top + e.clientY - down.clientY}px`,
        });
      addEventListener("mousemove", move);
      addEventListener(
        "mouseup",
        () => removeEventListener("mousemove", move),
        { once: true },
      );
    };

    function close() {
      closed = true;
      stopPick();
      locate(null);
      clearTimeout(staleTimer);
      watcher.disconnect();
      clearTimeout(timer);
      removeEventListener("keyup", escUp, true);
      i18n.setPostTranslationHandler(before);
      offRoute();
      host.remove();
      session = null;
    }

    // The pages, fetched as the panel opens; the route in front is read
    // again on every route change. Not by a panel closed while its file
    // loaded — nothing would ever take its listener off.
    let offRoute = () => {};
    let closed = false;
    const readPage = () => {
      pages.here = pages.data.page();
      render();
    };
    (async () => {
      try {
        if (!window.__bnsLangkeyRoutes)
          throw new Error("its reader is missing");
        const data = await window.__bnsLangkeyRoutes.load(app);
        if (closed) return;
        pages.data = data;
        offRoute = data.onRouteChange(readPage);
        pages.here = data.page();
      } catch (e) {
        pages.error = e.message;
      }
      render();
    })();

    refresh();
    render();
    q.focus();
    return { close, startPick };
  }

  let session = null;
  window.__bnsLangkey = {
    // the card's button and the shortcut: opens the finder on a pick, or
    // closes it if it's up
    toggle(theme) {
      if (session) {
        session.close();
        return { open: false };
      }
      const res = open(theme);
      if (res.error) return res;
      session = res;
      session.startPick();
      return { open: true };
    },
    // the popup's theme toggle, while the finder is up (bg.js)
    theme(theme) {
      const host = document.getElementById(HOST_ID);
      if (host) setTheme(host, theme);
    },
  };
})();
