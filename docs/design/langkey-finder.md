# Langkey Finder card

The **Langkey Finder** card (designed 2026-11-12, replacing a
colleague's standalone extension) is the fourth action card: no toggle,
absent from `renderHero()`, hidden until ticked under ⚙️ Optional cards
(user call 2026-11-13) — since 2026-12-03 under developer options
instead, parked before its first release (user call; see
`settings-menu.md`). It finds the i18n key
behind text on a member-centre page (`isMcrPath`, `site-scope.js`; the
2024 storefront uses a different i18n library and was left out until
asked). The tool is a **panel on the page**, the card only its launcher
(chosen from four prototyped homes, branch `prototype/langkey-finder`:
floating panel / inspector bar / side panel / inside the card): it has
to stay usable while the page is clicked, and the popup dies on blur.
`langkey.js` runs in the page's MAIN world — vue-i18n is only reachable
there — injected on demand by `bg.js` `toggleLangkey`, which every way
in goes through.

- **Ways in** (user call 2026-11-12, each from prototyped variants,
  branch `prototype/langkey-open`; before, it was three clicks to the
  panel and two more to a key). The card's **Open** button sits in its
  summary row (`.row-go`), where a state card has its switch, so it
  works folded (over: in the body / in the header) — an action card
  with one launcher puts it there. Opening **lands on a pick** (over:
  the list), which typing in the search box ends. A pick that lands
  clears the search box in turn (user call 2026-11-13: the answer isn't
  filtered by it, so text left there read as what was searched for); a
  cancelled pick keeps it. A right-click menu
  item, **Find langkey of this text**, shipped briefly and was removed
  before release (user call 2026-11-13) along with its content script
  on every BNS page; don't bring it back unasked.
- **The shortcut is Chrome's command and is changed on Chrome's page**:
  an extension can't rebind its own. The card shows the binding Chrome
  actually holds and links to `chrome://extensions/shortcuts`. Recording a
  combo in our own UI was prototyped and dropped: it needs a keydown
  listener on every BNS page, is heard only while the page has focus,
  and can't take a combo Chrome already owns. Never print the combo as
  fixed text.
  No key is bound by default — the manifest has no `suggested_key`
  (user call 2026-11-13): the card is off by default, and a bound key
  that does nothing still takes it from other extensions.
- **The extension ships no key or route data** (user call 2026-11-12):
  the keys are the page's own vue-i18n, the pages a file the page's own
  build serves (next point). The standalone carried a static key → route
  map and refetched it from a personal public repo into the page as HTML.
- **The pages a key is on come from `langkey-routes.json`, which
  bns-web-member's build writes beside its entry script** (its
  `scripts/langkey-routes.ts`; `langkey-routes.js` here fetches it and
  joins it to the live vue-router). User call 2026-11-13, back to the
  first plan the same day: reading the running bundle instead was built,
  needed three patches in its first hours, and rested on Vite's minified
  output, a Vue internal and a fetch of all 141 chunks, some of which
  stalled on the live sites. The build knows the module graph for
  certain: checked against the bundle it shipped with, every key the
  bundle names is tagged and none it doesn't (the standalone's map named
  a wrong page for 267 of 1,341). The file's `version` is the contract
  between the two repos: a format change bumps `VERSION` in both, and
  the finder refuses one it doesn't know. A tag says the page's code
  _can_ show the key.
  The words are the user's: **shared** for code every page loads (was
  "app shell"), `?` for a page guessed from a runtime-built key, and
  orange for the page in front only — a link gets an arrow, never a
  colour (green links read as "this page"). The tags and the **Page
  code** tab need the file: on a dev server, or a build from before the
  plugin, the tab goes and the panel works without them.
- **"On this page"** is vue-i18n's post-translation hook recording one
  forced re-render: `setLocaleMessage` with a shallow copy (an empty
  `mergeLocaleMessage` re-renders nothing, measured on 11.4). It
  refreshes when _elements_ leave the page; Vue swaps a text node on
  every text update, so counting those re-rendered the app on each tick
  of a countdown. Left, not moved (a carousel's loop re-inserts its
  slides), and at most once a second, never a debounce: a page that
  keeps removing elements pushed one back for good (review 2026-11-17).
  MCR's dialogs (`BasePopup`) stay mounted behind
  `v-show` and translate their title while closed, so "rendered" includes
  every closed dialog: those rows are marked **hidden** and listed last
  (found by text, so a hidden key that reads like a visible one isn't
  marked). Test fixtures need a `v-show` dialog, not only `v-if`.
- **Pick** tags every translation with zero-width characters for the
  length of one pick: tags travel wherever the app takes the string
  (MCR hands URL-valued keys to `window.open`), so they come off when
  the pick ends. A string the app translates in code meanwhile (a toast)
  keeps its tag — accepted (user call 2026-11-12). Tagging only the
  pick's first render pass fixed that and was undone the same day:
  MCR's countdown components re-render every second, came back
  untagged, and their identical texts became ambiguous. Test fixtures
  need a component that re-renders on a timer. `<i18n-t>` hands the
  hook an array and throws unless it gets one back. Keep those
  characters as `\u` escapes in source. A component that mounts during
  a pick and translates in `setup()` holds tagged strings no re-render
  reaches: the pick's end strips them from the DOM (`scrub`); a remount
  brings them back, accepted like the toast.
- **The pick has to survive the page's own listeners** (review
  2026-11-17: it passed a fixture that had none and failed on MCR). The
  click is read at `pointerdown`: MCR's dropdowns close on the click
  itself (vueuse `onClickOutside`, on window in the capture phase, ahead
  of the veil), and the page beneath the menu was copied as the answer.
  The dropdown still closes, and the Pick button's own click closes it
  too — such text is picked by opening the finder with the shortcut. The
  link or bold part of a `v-html` message has no tag of its own (the tag
  ends the whole message, in the `v-html` element's own text) and
  belongs to the message whose tag is the first one after it there
  (`inMarkup`). By place, not by words: matching the clicked words
  inside the message gave nearby untranslated text that message's key,
  and requiring the element's whole text to be the message's lost a
  `v-html` made of two messages (MCR's Facebook-sharing terms). An element with its own shadow tree (the How-it-works
  views, WordPress HTML) has no key; the climb for icons stops at it.
  Test fixtures need all of these, listening the way MCR does.
- **A text no key was seen making gets a list of guesses, and every row
  of it boxes the text that was picked** (user call 2026-11-17). Text
  translated in `setup()` before the finder opened (MCR's shipment tab
  labels) has no tag, and nothing left on the page says which of the
  same-reading keys made it; the API's text (MCR's sidebar) never had a
  key at all. By their own output, only a key translated
  meanwhile had a box, and for another key's text: MCR translates every
  status label per order card and shows one. The exact key was within
  reach — re-mounting the app's tree during the pick re-runs `setup()`
  under the tags (`#app._vnode.component`, a new `subTree.key`,
  `update()`; it worked on production Vue 3.5) — and left out: it resets
  the page twice per pick and rests on three Vue internals.
- **A box says whether the key made the text: solid where it did, dashed
  where the text only reads the same** (user call 2026-11-26, from three
  prototyped variants beside the old one, branch
  `prototype/langkey-located`). A hovered row used to box every text
  _containing_ the key's words, all alike: on `/account/credits` the
  sidebar's 推薦朋友 — the API's — was boxed as a second use of
  `list_button_refer`, while picking that same text listed three guesses
  and boxed one place. It read as a bug. Now the solid boxes are the
  elements the key's tag was on; a text that reads the same from end to
  end gets a dashed box whose chip names the key that made it, or "no key
  seen"; "this key" is on the solid ones only while a dashed one is up.
  "From end to end" is the whole element as it reads: the message loses
  its markup, the page's text is taken as it is. `Cancel <b>this
order</b>` is no "Cancel", nor is a label that says `Cancel <order>`;
  plain text can be the lookalike of a message with markup; and nothing
  inside what the key made is one (a message that is all one link reads
  like its own `<a>`). The chip's key is the one behind that text, not
  any key of the element — a button's words can be nobody's while its
  `title` is a key's. (All from review, 2026-11-26, as are the limits on
  the pass below.)
  The same vocabulary everywhere: a pick's cursor box is dashed on text
  with no tag and its tip names no key ("matched by text" named the
  guesses as if they were the answer); a guess's row starts with `?`,
  says whether its key is rendered elsewhere on the page, and boxes that
  place solid beside the picked text, dashed. Dropped: saying it in
  words only (a tip, "2 texts read … — boxed by wording": honest, and
  still can't say which), and exact boxes with no lookalikes (the
  question "why isn't that one boxed?" comes back).
  The tags have to be on the page to know, so outside a pick a hover
  runs one pass that puts them on and takes them off: two re-renders of
  the app, and tags on the page for a tick — the pick's accepted risk,
  briefly. It runs when a row is hovered and something was translated
  since the last pass, never on `refresh` (a countdown page would pay it
  every second), and never for a key that isn't rendered: it has no
  place to find. Kept until the next translation, not the next DOM
  change: one element can hold another key's text without changing
  (`open ? $t("hide") : $t("show")`). And only while every element it
  read is still on the page: rows keyed on their translated text (MCR's
  Buyforyou guides, `:key="guide.title"`) are made anew when the tags go
  on and again when they come off, so the pass's own elements are gone
  and the key's text was boxed as "no key seen" on the second hover.
  There, every hover is a pass — and every pass, like every pick,
  re-creates those rows. The "hidden" marks are still found
  by text. Test fixtures need hardcoded text that reads like a rendered
  key, a button with its own words and a translated `title`, a row keyed
  on its translation, and a route that re-renders nothing by itself to
  count the passes on.
- **A copy is confirmed where the click was, and nothing in the panel
  moves** (user call 2026-11-18, from five prototyped variants beside
  the old one, branch `prototype/langkey-copied`). After a pick, the
  picked text's box turns green and the tip that read "click to copy"
  names the key, for 1.5s: the eyes are on the page then, not on the
  panel. A row's click gets the same tip beside the panel, level with
  the row (at the cursor it covered the next row). A failed copy says so
  in that tip. Before, "✓ copied" was a line added to the row and taken
  away: every row under it moved twice, and a pick's panel changed
  height. Dropped: the line in the translation's place, a badge on the
  key line, a mark that stays until the next copy (stale once something
  else is copied), a toast under the panel (inside it, it covered a
  pick's answer).
- Esc cancels a pick and leaves the panel. MCR's dialogs close on Esc
  coming _up_ (`OverlayHandler.ts`, `keyup` on document), so both the
  keydown and the keyup after it are stopped, in the search box too;
  the page's locale is a label, since MCR loads one language per page.
- `test_langkey.e2e.js` runs real `vue` / `vue-i18n` / `vue-router`
  (test-only devDependencies at bns-web-member's majors): the hook's
  behaviour is version-specific, so bump them when MCR moves a major.
  `test_langkey_routes.e2e.js` serves a `langkey-routes.json` written
  by hand; whether the build writes it right is tested where it is
  written (bns-web-member's `src/tests/unit/langkeyRoutes.spec.ts`,
  against its real router).
