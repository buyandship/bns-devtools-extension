// Langkey Finder, the page half: runs in the MAIN world of a member-centre
// (MCR, bns-web-member) page, injected on demand by bg.js callLangkey —
// the popup card's button, the keyboard shortcut or the page's right-click
// menu. Only the page's own
// world can reach vue-i18n (#app.__vue_app__). Also required by
// test_langkey.js for the pure parts at the top.
(() => {
  // --- tags ----------------------------------------------------------------
  // While picking, every translation carries its key's index as a run of
  // zero-width characters: U+FEFF, then six base-4 digits (4096 keys; MCR
  // has ~1,800). It is the only way to tell six identical "Cancel"s apart
  // (584 keys share their text with another, measured 2026-11).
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
    --warn: #b91c1c; --scheme: light;`;
  // Tokens sit on :host so the pick layer (outside the panel) gets them
  // too; the theme is the host's data-theme, as on the popup's <html>.
  const CSS = `
    :host { --orange: #f97316; --orange-soft: rgba(249,115,22,.15);
      --green: #34d399; --warn: #fca5a5; --bg: #16181f; --fg: #eaeef4;
      --line: rgba(255,255,255,.125); --dim: #c1c9d5; --dimmer: #9ba4b3;
      --surface: rgba(255,255,255,.13); --surface-border: rgba(255,255,255,.1);
      --control-border: rgba(255,255,255,.34); --code: #dfe5ed;
      --grip-hover: rgba(255,255,255,.07); --scheme: dark; }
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
    .lk-said { font: 700 11px ui-monospace, Menlo, monospace;
      color: var(--green); margin-top: 2px; }
    .lk-said.err { color: var(--warn); }
    .lk-empty { padding: 14px 12px; font-size: 12px; color: var(--dimmer); }
    /* rendered into something hidden (a closed dialog): listed, set apart */
    .lk-row.hid .lk-key { color: var(--dimmer); }
    .lk-row.hid .lk-key::after { content: " · hidden"; }
  `;

  const HOST_ID = "__bns_langkey";
  const frames = () =>
    new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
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
    // Tagging only the pick's first render pass was tried (review
    // 2026-11-12) and undone: a component that re-renders by itself — MCR's
    // countdowns do, every second — came back untagged, and its identical
    // texts could no longer be told apart. The price of the whole pick: a
    // string the app translates in code meanwhile (a toast) keeps its tag.
    let tagging = false;
    const before = i18n.getPostTranslationHandler();
    i18n.setPostTranslationHandler((out, key) => {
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
    function refresh() {
      rendered.clear();
      rerender();
    }
    // What rendered earlier goes stale when it leaves the page — a dialog
    // closing, a route change — so removed elements trigger a refresh.
    // Elements only: Vue swaps the text node on every text update, and a
    // countdown would otherwise re-render the whole app on each tick. The
    // refresh itself removes nothing (same output, no DOM change).
    // Anything else may have shown or hidden something (v-show is a style
    // change): that only redraws the list, for its "hidden" marks.
    let staleTimer;
    const watcher = new MutationObserver((records) => {
      if (
        !records.some((r) => [...r.removedNodes].some((n) => n.nodeType === 1))
      )
        return changed();
      clearTimeout(staleTimer);
      staleTimer = setTimeout(refresh, 200);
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
    if (theme && theme !== "system") host.dataset.theme = theme;
    root.innerHTML = `
      <div class="lk-head"><span class="lk-title">🔤 Langkey Finder</span>
        <span class="lk-meta"></span>
        <button class="lk-x" aria-label="Close">×</button></div>
      <div class="lk-tools">
        <input class="lk-q" placeholder="Text you see, or part of a key" />
        <button class="lk-pick"></button>
      </div>
      <div class="lk-tabs"><button data-tab="page"></button>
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

    // Redrawn only when what it shows changed: the page's mutations ask for
    // a redraw many times a second, and a rebuilt list loses its scroll
    // position and a row's "✓ copied".
    let drawn;
    function fill(rows, empty, hid = new Set()) {
      const now = JSON.stringify([rows.map(([k]) => [k, hid.has(k)]), empty]);
      if (now === drawn) return;
      drawn = now;
      list.replaceChildren();
      if (!rows.length) list.append(el("div", "lk-empty", empty));
      for (const [k, v] of rows) {
        const row = el("div", hid.has(k) ? "lk-row hid" : "lk-row");
        row.append(el("div", "lk-key", k), el("div", "lk-text", v));
        row.onclick = () => copy(k, row);
        row.onmouseenter = () => locate(k);
        row.onmouseleave = () => locate(null);
        list.append(row);
      }
    }
    function said(row, text, err) {
      row.querySelector(".lk-said")?.remove();
      const s = el("div", err ? "lk-said err" : "lk-said", text);
      row.append(s);
      setTimeout(() => s.remove(), 1500);
    }
    const copy = (k, row) =>
      navigator.clipboard.writeText(k).then(
        () => said(row, "✓ copied"),
        () => said(row, "copy blocked — select the key instead", true),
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

    function render() {
      const ql = q.value.trim().toLowerCase();
      const on = flat.filter(([k]) => rendered.has(k));
      const pool = tab === "page" ? on : flat;
      const hid = hiddenKeys(on);
      const rows = (ql ? pool.filter((r) => hit(r, ql)) : [...pool]).sort(
        (a, b) => hid.has(a[0]) - hid.has(b[0]), // hidden ones last
      );
      for (const b of root.querySelectorAll(".lk-tabs button"))
        b.classList.toggle("on", b.dataset.tab === tab);
      $('[data-tab="page"]').textContent = `On this page · ${on.length}`;
      $('[data-tab="all"]').textContent =
        `All · ${flat.length.toLocaleString()}`;
      if (picked) {
        const n = picked.rows.length;
        note.textContent = !n // only a right-click can land on no key
          ? `No key at ${picked.text ? `“${picked.text}”` : "that spot"}. `
          : picked.by === "text"
            ? `${n} ${n > 1 ? "messages read" : "message reads"} “${picked.text}” (matched by text: it wasn't translated while the finder was open). `
            : n > 1
              ? `“${picked.text}” holds ${n} keys — click one to copy. `
              : `Picked “${picked.text}”. `;
        note.append(link("← back to the list", () => show()));
        return fill(
          picked.rows,
          "Not a translated text, or a whole section of them — right-click one text, or type it above.",
        );
      }
      note.textContent = ql
        ? `${rows.length} match${rows.length === 1 ? "" : "es"}${rows.length > 200 ? ", first 200 shown" : ""}. `
        : tab === "page"
          ? `Rendered on this page right now. Hover a key to see where, click to copy it.${hid.size ? " Greyed keys are in something hidden, like a closed dialog." : ""}`
          : "Every key in this language — type the text you see.";
      // typed text that is somewhere else (a toast, another page): say so
      // rather than show an empty list
      const elsewhere =
        tab === "page" && ql
          ? flat.filter((r) => !rendered.has(r[0]) && hit(r, ql)).length
          : 0;
      if (elsewhere)
        note.append(
          link(`${elsewhere} more not on this page`, () => show({ to: "all" })),
        );
      fill(
        rows.slice(0, 200),
        ql || tab === "all"
          ? "Nothing matches."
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
    // Opening the panel starts one (chosen 2026-11-12, branch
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
    // `cover` is whatever of ours lies over the page there: the veil, or
    // the whole host (pointer-events inherits into its shadow tree)
    function under(cover, x, y) {
      cover.style.pointerEvents = "none";
      let node = document.elementFromPoint(x, y);
      cover.style.pointerEvents = "";
      if (!node) return null;
      let rows = keysIn(node);
      // an icon inside a button has no text of its own: its key is on a
      // parent. Text of its own without a tag is just untranslated text —
      // climbing from it would hand it a sibling's key.
      while (
        !rows.length &&
        !node.textContent.trim() &&
        node.parentElement &&
        node.parentElement !== document.body
      ) {
        node = node.parentElement;
        rows = keysIn(node);
      }
      const text = untag(node.textContent).trim().replace(/\s+/g, " ");
      let by = "tag";
      if (rows.length > 6)
        rows = []; // a whole section, not a text
      else if (!rows.length && text) {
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
    // a pick's answer: the key(s) in place of the list
    function answer(at) {
      show({ pick: at });
      // Copied straight away. From the veil this is the click itself, a
      // user gesture; from the right-click menu it is two frames after one
      // that happened in Chrome's menu, so Chrome may refuse — the row then
      // says "copy blocked", and a click on it copies.
      if (at.rows.length === 1 && at.by === "tag")
        copy(at.rows[0][0], list.firstElementChild);
    }
    // The right-click menu's pick: the answer for a point of the page, with
    // nothing to aim. Tagged for two frames — Vue's re-render — not for a
    // pick's duration.
    async function pickAt(x, y) {
      stopPick();
      tagging = true;
      rerender();
      await frames();
      const at = under(host, x, y);
      tagging = false;
      rerender();
      // closed during those frames: the tags still had to come off, but
      // there is no panel to answer in and nothing should be copied
      if (!host.isConnected) return;
      answer({ by: "tag", text: "", ...at, rows: at?.rows ?? [] });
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
        const r = at.node.getBoundingClientRect();
        Object.assign(box.style, {
          left: `${r.left - 3}px`,
          top: `${r.top - 3}px`,
          width: `${r.width + 6}px`,
          height: `${r.height + 6}px`,
        });
        tip.textContent = at.rows.map(([k]) => k).join("\n");
        tip.append(
          el(
            "small",
            "",
            at.by === "text"
              ? "matched by text · click to list"
              : at.rows.length > 1
                ? `${at.rows.length} keys in this text · click to list`
                : "click to copy",
          ),
        );
        tip.style.left = `${Math.max(8, Math.min(e.clientX + 14, innerWidth - 440))}px`;
        tip.style.top = `${e.clientY + 110 > innerHeight ? e.clientY - 70 : e.clientY + 18}px`;
      };
      veil.onmouseleave = () => (box.hidden = tip.hidden = true);
      veil.onclick = (e) => {
        const at = under(veil, e.clientX, e.clientY);
        if (!at?.rows.length) return; // no key there: keep picking
        stopPick();
        answer(at);
      };
      // Esc ends the pick and nothing else: MCR's own dialogs close on Esc
      const esc = (e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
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
        tagging = false;
        rerender();
        pickBtn.classList.remove("on");
        pickBtn.textContent = "🎯 Pick";
      };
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
    // the page's own keyboard shortcuts must not fire on typing here
    q.onkeydown = (e) => e.stopPropagation();
    for (const b of root.querySelectorAll(".lk-tabs button"))
      b.onclick = () => show({ to: b.dataset.tab });
    $(".lk-x").onclick = () => close();

    // Everywhere on the page a translation's text can be, as [element,
    // text]: text nodes, and the attributes translations go into. Not
    // scripts and styles — inline state there holds the same strings.
    function pageTexts() {
      const out = [];
      const walker = document.createTreeWalker(document.body, 4); // text
      for (let n; (n = walker.nextNode());)
        if (!n.parentElement.matches("script, style, noscript, template"))
          out.push([n.parentElement, n.nodeValue]);
      for (const e of document.querySelectorAll(ATTRS.map((a) => `[${a}]`)))
        for (const a of ATTRS)
          if (e.hasAttribute(a)) out.push([e, e.getAttribute(a)]);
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

    // Where a listed key is on the page: boxes around what it rendered.
    // ponytail: a v-html message with markup spans several text nodes and
    // gets no box; match on the element's textContent if that's missed
    let boxes = [];
    function locate(k) {
      for (const b of boxes) b.remove();
      boxes = [];
      const needle = k && rendered.get(k)?.trim();
      if (!needle) return;
      const found = pageTexts()
        .filter(([, t]) => t.includes(needle))
        .map(([e]) => e);
      for (const e of found.slice(0, 12)) {
        const r = e.getBoundingClientRect();
        if (!r.width) continue; // not displayed
        const box = el("div", "lk-box");
        Object.assign(box.style, {
          left: `${r.left - 3}px`,
          top: `${r.top - 3}px`,
          width: `${r.width + 6}px`,
          height: `${r.height + 6}px`,
        });
        shadow.prepend(box);
        boxes.push(box);
      }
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
      stopPick();
      locate(null);
      clearTimeout(staleTimer);
      watcher.disconnect();
      clearTimeout(timer);
      i18n.setPostTranslationHandler(before);
      host.remove();
      session = null;
    }

    refresh();
    render();
    q.focus();
    return { close, startPick, pickAt };
  }

  let session = null;
  window.__bnsLangkey = {
    // the card's button and the shortcut: opens the finder on a pick, or
    // closes it if it's up
    toggle(theme) {
      if (!session) return this.pick(theme);
      session.close();
      return { open: false };
    },
    // the right-click menu: the key at `at` ([x, y] in the viewport),
    // opening the finder if it isn't up and never closing it. No `at` (the
    // tab loaded before langkey-at.js did): a pick to aim instead.
    pick(theme, at) {
      if (!session) {
        const res = open(theme);
        if (res.error) return res;
        session = res;
      }
      if (at) session.pickAt(...at);
      else session.startPick();
      return { open: true };
    },
  };
})();
