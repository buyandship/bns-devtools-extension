# BNS DevTools extension

Chrome MV3, no build step, no framework — plain HTML/CSS/JS only.
Run `node test_rules.js` after any edit to `rules.json`.

The popup always runs in the regular profile, even when opened over an
incognito window (spanning mode). Any `chrome.*` call whose default target
is "the current context" therefore hits the wrong thing on incognito tabs —
resolve the target from the active tab instead (e.g. `chrome.cookies` needs
the tab's `storeId` via `getAllCookieStores`; see `initAb` in `popup.js`).
Smoke-test tab-affecting features in an incognito window (extension allowed
in incognito) before release — the failure mode is silent there. That check
is automatable: `e2e_harness.js` (`runIncognitoTest`) drives the real popup
over a real incognito window in headless Chrome (test-only dev dependency;
needs Node ≥ 22; setup once with `npm install && npx playwright install
chromium`); new cards
add a `test_<tool>.e2e.js` scenario against it — `test_incognito_ab.e2e.js`
(the A/B card) is the pattern to copy.
Format with `npx prettier --write .` (default config; `.prettierignore`
excludes Chrome's `_metadata/`) before committing.

Distribution is Load unpacked (decided 2026-09 over the Web Store: fee +
review for a dozen users) from a zip that `.github/workflows/release.yml`
posts to the `#bns-dev-extension` Slack channel (chosen 2026-10 so
teammates need no repo access). It runs on any push to `main` touching
`manifest.json` or `CHANGELOG.md` and posts when that `version` has no
`v<version>` tag yet — so releasing = bumping `version`, and an untagged
version goes out with the next edit to either file even without a bump.
Every bump needs a `## <version>` section in `CHANGELOG.md` (the workflow
fails without one, or with one over 2900 bytes — Slack's section cap;
pushing the section retries) — that section is the
Slack post. Write it from the
diff since the last `v*` tag, not from commit subjects (dropped 2026-11:
they narrated intermediate steps like a card added then renamed, and
missed moves existing users notice): what changed for a teammate opening
the popup, where to find it (every step — e.g. an optional card needs
its ⚙️ tick), and
fixes in user terms. Commit it with the bump.
The manifest `key` pins the extension ID; keep it.

`ua_rules.json` (added 2026-10) appends the Cloudflare bot-check bypass
token `P5B0EU` to `User-Agent` on every `host_permissions` domain. It's off
by default (user call 2026-11, before it was ever released) with no card —
its switch lives in the ⚙️ settings menu, mirrored to
`chrome.storage.local` `uaOn` because DNR resets the ruleset to the
manifest's `enabled: false` on every update (`bg.js` `restoreRulesets`). It's a separate
ruleset because the Basic Auth master toggle disables the whole `rules`
ruleset. New domains in `host_permissions` must
be added to its `requestDomains` too; `test_rules.js` enforces this.

## Popup design — fixed, do not redesign

Decided 2026-07 after prototyping three layouts; "tool modules" won because
new features slot in without redesign.

- `popup.html` is a dark panel: header (logo, "BNS DevTools"), then a
  **status hero** (chosen 2026-07 from five prototyped options: green/grey
  dot + current tab's host, nothing more — per-tool text was tried and
  removed as clutter since the locked cards below carry it; only non-BNS
  tabs get a sub line, "not a BNS site — extension inactive"), then
  **one collapsible `<details class="module">` card per
  tool**, each with its own toggle in the `<summary>` row and a one-line
  monospace status summary. (The local_rand_0to9_force card's line is a
  read-only `local_rand_0to9=4` readout of the server-assigned bucket —
  chosen 2026-08 from four prototyped placements. It deliberately never
  shows the forced bucket (`=4 → 7`): forcing doesn't change that cookie,
  and the toggle + orange digit already carry it. The tool itself is
  explained by the ⓘ after the title.) The **Market
  Switcher** card (layout chosen 2026-09 from three prototyped bodies: chip
  grid / market × env matrix / select + env buttons) and the **Localhost
  Accounts** card are the cards without a toggle — actions, not states —
  so they're absent from `renderHero()`'s `anyActive`. Localhost Accounts (localhost only, added
  2026-10; named Test Accounts until 2026-11 — renamed so it reads as an
  MCR-localhost convenience) logs in fresh via `POST /api/sessions` on every click rather
  than saving sessions, so accounts never go stale, and restores the
  profile's own staging cookies afterwards (the login must pass through
  the jar — `fetch` hides `Set-Cookie`). The whole switch (login, localhost
  cookies, reload) runs in `bg.js` `switchAccount`, because the popup dies
  on blur and would cut it off mid-way, and `bg.js` queues switches across
  popups — two overlapping logins snapshot and restore each other's
  session (reproduced 2026-10). The session cookie pattern is
  `SESSION_COOKIE` in `site-scope.js`, shared by both. It writes one
  `bns_dev_settings` cookie (URI-encoded JSON keyed like MCR's
  `window.BUYANDSHIP.settings`): the region's `current_country` /
  `current_language` / `current_country2` / `root_url` / `base_url` from
  its public `/api/settings` (`regionSettings` in `bg.js`), plus the
  account's `user_id` / `user_*_name` from `/api/users/me`. bns-web-member
  merges it over its stage settings (`getDevSettings`) and its
  `vite.config.ts` proxy routes by `current_country`. Keep it under the
  4 KB cookie cap — `global`'s `countries` list is dropped for that; its e2e
  test hits real staging (`npm run test:accounts` with `BNS_TEST_EMAIL` /
  `BNS_TEST_PASSWORD`, kept out of `test:e2e`). The Market Switcher's
  orange chip means "this tab is here", deliberately not "last
  clicked" — don't turn it into a selection. A plain click closes the
  popup after navigating (review 2026-09): every other card captured the
  old host at init, so a popup left open is half stale — the A/B card
  would write its cookie to the origin the tab just left. Cards remember
  their expand/collapse state via
  `chrome.storage.local` `openCards`; the `open` attribute is only the
  first-run default.
- The **WP Editor** card (designed 2026-11-05) is the third action card:
  no toggle, absent from `renderHero()`. Its markets are checkboxes
  (ticked = included, the deselected set in `chrome.storage.local`
  `wpeExcluded`). The
  last run's report is kept in `chrome.storage.session` `wpeReport`:
  a click away mid-batch closes the popup before the reply lands. It
  belongs to the tab it ran from, as that tab was: shown only over that
  tab, and `bg.js` drops it for good once the tab navigates, reloads or
  closes
  (user call 2026-11-12: it used to follow the path — hidden on other
  pages, back on returning, and on production's same path too — where a
  snapshot of that run read as the page's current state). Each tab has
  its own key (`wpeReportKey` in `site-scope.js`), so another tab's run
  leaves it alone. A batch keeps its report only if it is still the one
  its tab waits for when it ends (`wpeWaiting` in `bg.js`, in memory): not
  if the tab moved mid-batch, nor if a later run from that tab overtook
  it — a claim held in storage was tried first and the next run re-made
  it for the old batch (review 2026-11-12). `test_wpe_report.e2e.js`
  covers it without the editor account (bg.js's fetch stubbed). The
  editors open unfocused so the report shows in place (focusing the first
  closed the popup and hid failures — changed 2026-11-05). The batch runs in `bg.js`
  `editOnMarkets` on the same job queue as `switchAccount` (both go
  through the regular profile's staging jar), finding each market's edit
  link in the admin bar of the page's `?format=json` — WordPress REST is
  off everywhere, so that is the only source of the post id. The path
  drops hk's `/en` (`editPath`) and hk opens twice (zh-HK and English
  are separate Polylang posts). Before fetching, it logs in as the one
  saved editor account (`wpeAccount`, plaintext like Localhost Accounts'
  by user call 2026-11-05) on each host whose `wordpress_logged_in_*`
  cookie isn't the editor's username on that host — each market's
  WordPress gives the shared account its own (seen 2026-11-05), so
  `wpeAccount.usernames` maps host → username, learned from each host's
  login cookie and written once per batch — with no restore, unlike
  `switchAccount`: the editor must stay logged in while the tabs are
  edited. It's locked in incognito with "not
  available in incognito": the editors open in the regular profile's
  jar. The pure parts (`editLink`, `editPath`, `editTargets`,
  `wpUsername`) live in
  `site-scope.js`, tested by `test_site_scope.js`.
- The **Langkey Finder** card (designed 2026-11-12, replacing a
  colleague's standalone extension) is the fourth action card: no toggle,
  absent from `renderHero()`, hidden until ticked under ⚙️ Optional cards
  (user call 2026-11-13). It finds the i18n key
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
- **One control per meaning** across the three action cards (chosen
  2026-11-11 from four prototyped variants: per-meaning controls /
  captioned grids / flags arm + button acts / one-card-at-a-time
  accordion). All three used to share the flag-chip grid and took each
  other's clicks — aiming for the Localhost region navigated the tab. The
  flag grid is now only the Market Switcher's, where a flag is a
  destination; the Localhost region is a `<select>` (changed rarely, so
  its second click is fine) and the WP Editor markets are checkboxes with
  the flag beside each code. A new market picker takes the control that
  matches what its click does, never the grid again.
- A tool that cannot affect the current tab's site gets its whole card
  **locked** (user-requested 2026-07): `.na` class (greyed, desaturated,
  dashed border), every control disabled. Since 2026-11-11 a locked card
  is one slim row — icon, name, and where the tool does work
  ("localhost only", "staging · production only", "not on /wp-admin") —
  with no toggle and nothing to open (chosen from three prototyped
  variants, branch `prototype/ux-review`: says-where / slim rows / tucked
  under the list). Full-height locked cards made a non-BNS tab a wall of
  dead cards whose toggles still read "on", and "not available here" never
  said where to go. A new card's locked status line names its scope the
  same way. Per-site coverage comes from
  `SITE`/`siteReady` in `popup.js` — new cards must decide their coverage
  there, call `lockCard()` when out of scope, and add their toggle to
  `renderHero()`'s `anyActive` check (deliberately not a generic DOM
  scan — the Basic Auth clause needs its per-rule check).
- Cards are drag-reorderable by the ⋮⋮ `.grip` rail on each card's right
  edge (edge-rail placement chosen 2026-07 after prototyping inline /
  rail / hover-reveal variants — it keeps the grip out of the chevron's
  space and gives a full-height grab target; drag starts only from the
  grip). Order persists via `chrome.storage.local` `cardOrder` — ids
  saved on drop, cards missing from the array (new tools) sort last. New
  cards must include the grip span as the last element in `<summary>`;
  locked cards stay draggable on purpose.
- The ⚙️ **settings menu** (chosen 2026-11 from four prototyped variants:
  popover / full sheet / inline pills / native checkmark menu — the
  popover won because its switch rows match the cards, the theme stays a
  one-click button, and nothing reflows) holds popup-wide config, never
  per-site tools: the Event Console (a bare on/off, moved out of its card
  2026-11 — it's global, not per-tab, so it is never locked), the Cloudflare
  bypass, the Onboarding page flag (a bare on/off like Event Console,
  menu over a card chosen 2026-11; `bg.js` `syncOnboarding` registers
  `onboarding.js` only while it's on instead of a manifest content script
  reading the switch — WordPress `/onboarding2/` checks the flag during
  HTML parse and an async storage read lost every time, measured 2026-11),
  the **Optional cards** checklist, and **developer options**. Three cards
  are hidden until ticked under Optional cards (most people never sign
  localhost in, edit WordPress pages or hunt i18n keys): Localhost
  Accounts (since 2026-11-11), WP Editor (user call 2026-11-12) and
  Langkey Finder (user call 2026-11-13; unticked, its shortcut does
  nothing too — `langkeyCommand` in `bg.js` — and an open finder
  closes). The first two used to sit
  behind developer options — unlocked Android-style by tapping the header
  version 7 times. That group holds no card now but is kept on purpose
  (user call 2026-11-12) for future cards not ready for everyone: such a
  card's row goes in `#dev-group`, its visibility is `devMode && show*`,
  and "Turn off developer options" clears its `show*` key too.
  Placement chosen 2026-11-11 from four prototyped
  variants (menu switches / menu checklist / shelf under the cards / edit
  mode, branch `prototype/card-visibility`): it's popup-wide config so it
  belongs in the menu, but as leading checkboxes, not switches — a switch
  there means "this feature is on", a tick means "in the popup" (the WP
  Editor markets' meaning). A new card row in either group is another
  checkbox, never a switch. Ticking one highlights the card once the menu
  closes (it lands under the menu or below the fold). Both groups are
  clutter control, not access control. `initSettings` in `popup.js`; its state is
  `eventConsole` / `uaOn` / `onboarding` / `devMode` / `showAccounts` /
  `showWpe` / `showLangkey` in `chrome.storage.local`. A row's explainer is an ⓘ after its
  name, like the cards'. No off-state markers (no dot on ⚙️, no warning
  line) — removed 2026-11 as noise for deliberate choices.
- An ⓘ's text is its `title` in `popup.html`; `initTips` in `popup.js`
  shows it in a bubble under the ⓘ (hover or keyboard focus) instead of
  the native tooltip — ~1s late, one unwrapped strip for up to 80 words,
  no keyboard reach. Chosen 2026-11-11 from three prototyped variants
  (branch `prototype/ux-review`: popover / inline help / help mode); the
  0.5s delay is a user call the same day (the prototype showed it
  instantly). It also swallows ⓘ clicks, which would open the card
  (`<summary>`) or flip the switch (menu `<label>`).
- Action-card conventions (2026-11-11): the card's one main action is a
  `.primary` button — bold, no orange edge (removed 2026-11-11, user
  call), never the orange fill, which means
  "the tab is here"; a button that can't be pressed loses its fill and
  goes dashed (not dimmed: that fails AA); a failure goes through `say()`
  in `popup.js`, which turns the card's status slot red (`--warn`) and
  scrolls it into view.
- Adding a feature: a global bare on/off is a ⚙️ settings-menu row (above);
  a per-site tool is a card that copies the Basic Auth card's
  markup and reuses the existing CSS custom properties in `popup.html`
  (`--orange #f97316` accent, `--bg` background). Wire logic in
  `popup.js`, remember MV3 CSP forbids inline scripts/handlers.
- The popup is themed (auto/light/dark via the header theme toggle, `initTheme`
  in `popup.js`, persisted as `chrome.storage.local` `theme`). Colors come
  from the theme tokens defined in `popup.html`'s `:root` (dark) with light
  overrides in the `prefers-color-scheme` block and `[data-theme="light"]`
  — keep those two light blocks in sync. New cards must use these tokens
  (`--card-bg`, `--fg`, `--line`, `--surface`, `--dim`, …), never hardcoded
  `rgba(255,255,255,…)`/hex, or they break in light mode.
- Checkboxes are drawn in `popup.html` (`appearance: none`, the tick a
  masked `::before` in `--tick`), not native + `accent-color` (changed
  2026-11-11): Chrome picks the native tick's colour itself, the same dark
  grey in both themes, which read as a cut-out on dark but as a heavier,
  off-centre mark on light — though the two were pixel-identical. `--tick`
  is near each theme's page colour so both read as cut-outs.
- Do not introduce tabs, frameworks, a build step, or new styling systems.

## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/` (gitignored). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), recorded as `Status:` lines. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
