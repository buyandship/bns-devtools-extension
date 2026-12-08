# Popup design

Fixed — do not redesign. Decided 2026-07 after prototyping three layouts;
"tool modules" won because new features slot in without redesign.

Decisions about one card or the ⚙️ menu are beside this file:
`localhost-accounts.md`, `wp-editor.md`, `langkey-finder.md`,
`test-shipments.md`, `staging-version.md`, `settings-menu.md`.

## Layout

`popup.html` is a dark panel: header (logo, "BNS DevTools"), then a
**status hero** (chosen 2026-07 from five prototyped options: green/grey
dot + current tab's host, nothing more — per-tool text was tried and
removed as clutter since the locked cards below carry it; only non-BNS
tabs get a sub line, "not a BNS site — extension inactive"), then
**one collapsible `<details class="module">` card per
tool**, each with its own toggle in the `<summary>` row and a one-line
monospace status summary.

The header logo is `icon.svg` itself, the toolbar icon's artwork, so the
panel matches the button that opened it. It replaced an orange "B" letter
tile (2026-11). It sits at 22px, not the old tile's 26px: the bare mark is
solid ink, and at 26px it outweighed the 14px title. `icon.svg` is the one
SVG the release zip carries (`.gitattributes`); the rest are PNG sources.

Cards remember their expand/collapse state via
`chrome.storage.local` `openCards`; the `open` attribute is only the
first-run default.

The action cards — Market Switcher, Localhost Accounts, WP Editor, Langkey
Finder, Test Shipments, Staging Version — have no toggle (actions, not states), so they're
absent from `renderHero()`'s `anyActive`.

## The local_rand_0to9_force card's status line

A read-only `local_rand_0to9=4` readout of the server-assigned bucket —
chosen 2026-08 from four prototyped placements. It deliberately never
shows the forced bucket (`=4 → 7`): forcing doesn't change that cookie,
and the toggle + orange digit already carry it. The tool itself is
explained by the ⓘ after the title.

## Market Switcher

Layout chosen 2026-09 from three prototyped bodies: chip
grid / market × env matrix / select + env buttons. The
orange chip means "this tab is here", deliberately not "last
clicked" — don't turn it into a selection. A plain click closes the
popup after navigating (review 2026-09): every other card captured the
old host at init, so a popup left open is half stale — the A/B card
would write its cookie to the origin the tab just left.

## One control per meaning

**One control per meaning** across the three action cards with a market
picker (chosen
2026-11-11 from four prototyped variants: per-meaning controls /
captioned grids / flags arm + button acts / one-card-at-a-time
accordion). All three used to share the flag-chip grid and took each
other's clicks — aiming for the Localhost region navigated the tab. The
flag grid is now only the Market Switcher's, where a flag is a
destination; the Localhost region is a `<select>` (changed rarely, so
its second click is fine) and the WP Editor markets are checkboxes with
the flag beside each code. A new market picker takes the control that
matches what its click does, never the grid again — the Staging Version
card's markets (2026-12-08) are the WP Editor's checkboxes, with a set of
their own.

## Locked cards

A tool that cannot affect the current tab's site gets its whole card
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

## The code screen

While a login waits for its emailed code (`localhost-accounts.md`) the
whole popup is the **code screen**: `body.coding` hides the hero and
every card and shows one sheet — the address the code went to, one
6-digit field, which login it is for and how long is left, "cancel
login", "back to the tools". Chosen 2026-12-02 from three prototyped
variants (branch `prototype/login-code`: a row in the card that was
clicked / a banner under the hero / takeover). The row lost on the
journey that matters: the popup closes on the way to the mail and is
reopened over the mail tab, where both login cards are locked and a row
has nowhere to show. The banner worked there but left the code field
competing with a full list of cards. `initCode` in `popup.js` draws it
from `chrome.storage.session` `loginWait`, whatever tab the popup is
over.

- Three blocks, top to bottom: what is asked (address, which login, time
  left — red for the last 30s), the field, what can be done. The field is
  as wide as the button, so the sheet has one column edge. No ✉️ icon: it
  repeated the heading and pushed the field down (2026-12-02 UI review).
- The field takes focus and sends at the sixth digit — no button; a
  paste of the email's whole sentence works.
- "cancel login" is the sheet's one button; "back to the tools" is a link
  under it, since it only hides the screen — as equal buttons the two
  read as alternatives of the same weight.
- "open Gmail ↗" carries `authuser=<email>`: Gmail opens that account
  when it's signed in in the browser, its default account otherwise.
- "back to the tools" folds it to a dashed **strip** above the hero
  ("⏳ waiting for a code · \<email\> · show"), for this popup only: a
  reopened popup starts on the screen again, since the wait is what
  matters until it's answered.
- The line under the field says what is happening or what can be done:
  "checking…" while a typed code is with `bg.js`, otherwise "open
  Gmail ↗" (a search for mail to that address), with the refusal before
  it once a code was refused. Nothing here reads the mail: "read it from
  Gmail for me" and the lines that went with it left with the Gmail
  switch (`localhost-accounts.md`, Dropped).
- A ✉ row leads here, and a G row on a market with no Google login
  (ae and in, since 2026-12-03). A ⚡ row signs in at once and a G
  row elsewhere opens Google's sign-in window instead, which closes the
  popup — how that switch ended is in the card of the next one opened
  (`localhost-accounts.md`), and a failed one brings the popup back
  (below).
- "Which login" names the host and the card that asked (`loginWait.card`):
  a WP Editor batch leads here too for those markets, one code at a time.
  It showed its place as dots and "market 2 of 3" while every market took
  a code (`wp-editor.md`, 2026-12-02); not rebuilt for two.
- The toolbar icon carries a "code" badge for as long as the wait
  lasts — the popup is closed for most of it.
- A wait that starts with no popup open brings the popup back (below):
  in a WP Editor batch the sign-in window has just closed it, and the
  badge was all that said a code was wanted.

`test_contrast.e2e.js` measures the screen in both schemes;
`test_login_code.e2e.js` drives it.

## How a login ended, and the popup brought back

Both from a review of the two login cards (2026-12-03). The cards say how
their own job ended, but only over their own tab, and only to a popup
that is open.

**The end strip.** A code is mostly typed in a popup over the mail tab.
There both login cards are locked and the code screen just went:
signed in, refused and timed out looked the same. `bg.js` now keeps the
end of every Localhost Accounts switch and WP Editor batch in
`chrome.storage.session` `jobEnd` (`jobEnded`: `{ text, err, at,
storeId | tabId }`), and `initEnded` in `popup.js` shows it in a strip
above the hero ("✓ a@b signed in on localhost · hk", "⚠ Localhost
Accounts: …", "⚠ WP Editor: 12 opened, 2 not (…)"), red for a failure,
for as long as that popup is open.

- Not in a popup whose own card says it: Localhost Accounts on that
  cookie store, WP Editor over that tab. The same failure twice read as
  two.
- Any end that comes while the popup is open; on opening, only a failure
  of the last 10 seconds — the one the popup was brought back for. A
  success found on opening was the previous switch's, seconds old and
  already on screen as a reloaded page (seen in the first e2e run).
- A strip, not the header toast (first built as the toast): that is one
  unwrapped pill, about 48 characters in a 360px popup, gone in 1.6s,
  and a failure's reason runs to 140. The strip wraps and stays. It has
  the code strip's shape with a plain edge: the dashed orange one means
  a login is waiting.

**The popup brought back** (`showPopup` in `bg.js`,
`chrome.action.openPopup()`): when a code starts being waited for, and
when a login failed — a switch that threw, or a batch with a "login
failed" market — if no popup is open. Google's sign-in window closes the
popup that asked, so until now a failure after it sat in storage for
whoever opened the popup next, and a code wanted after it showed only as
the badge: a batch with ae and in ticked could wait 3 minutes on each,
unseen, before any editor opened.

- It opens over whichever tab the user is on, and Chrome refuses it —
  nothing happens — with a popup open already, with no browser window in
  front, or before Chrome 127 (policy-installed extensions only until
  then; `minimum_chrome_version` stays 111). The badge and the cards
  still say it.
- Not for a job that worked, nor for a batch whose only misses are "no
  page" or "not logged in": those are a market's answer, and the opened
  tabs or the reloaded page already show the rest.
- ponytail: it takes the focus from whatever the user moved on to. Only
  a late failure does that (a code not typed for 3 minutes); a
  notification instead if it bites.
- Probed in headless Chrome 149: right after a sign-in-sized window
  closes it opens over the window behind, incognito included. Headless
  has every window in front, so there a second popup can open beside one
  over another window, which a real Chrome's one focused window rules
  out — `test_login_code.e2e.js` step 16 leaves the card's message
  unchecked for that reason. Not yet watched in a headed Chrome.

`test_login_code.e2e.js` and `test_wpe_login.e2e.js` cover both;
`e2e_harness.js` `popupOpened()` attaches to a popup `bg.js` opened.

## Drag to reorder

Cards are drag-reorderable by the ⋮⋮ `.grip` rail on each card's right
edge (edge-rail placement chosen 2026-07 after prototyping inline /
rail / hover-reveal variants — it keeps the grip out of the chevron's
space and gives a full-height grab target; drag starts only from the
grip). Order persists via `chrome.storage.local` `cardOrder` — ids
saved on drop, cards missing from the array (new tools) sort last. New
cards must include the grip span as the last element in `<summary>`;
locked cards stay draggable on purpose.

## ⓘ tips

An ⓘ's text is its `title` in `popup.html`; `initTips` in `popup.js`
shows it in a bubble under the ⓘ (hover or keyboard focus) instead of
the native tooltip — ~1s late, one unwrapped strip for up to 80 words,
no keyboard reach. Chosen 2026-11-11 from three prototyped variants
(branch `prototype/ux-review`: popover / inline help / help mode); the
0.5s delay is a user call the same day (the prototype showed it
instantly). It also swallows ⓘ clicks, which would open the card
(`<summary>`) or flip the switch (menu `<label>`).

## Action-card conventions

Action-card conventions (2026-11-11): the card's one main action is a
`.primary` button — bold, no orange edge (removed 2026-11-11, user
call), never the orange fill, which means
"the tab is here"; a button that can't be pressed loses its fill and
goes dashed (not dimmed: that fails AA); a failure goes through `say()`
in `popup.js`, which turns the card's status slot red (`--warn`) and
scrolls it into view.

## Adding a feature

Adding a feature: a global bare on/off is a ⚙️ settings-menu row (`settings-menu.md`);
a per-site tool is a card that copies the Basic Auth card's
markup and reuses the existing CSS custom properties in `popup.html`
(`--orange #f97316` accent, `--bg` background). Wire logic in
`popup.js`, remember MV3 CSP forbids inline scripts/handlers.

What a card asks of `bg.js` it asks from the popup: every
`chrome.runtime.onMessage` handler there drops a message whose sender
isn't one of the extension's own pages (`ours` in `bg.js`, 2026-12-03).
Content scripts can send to `bg.js` too and run inside the sites' pages,
so a page taken over could otherwise start a login, answer a code or
send a shipment job. None of them sends anything today; one that needs
to gets a handler of its own that takes that one message, not a way
past `ours`.

## Theme

The popup is themed (auto/light/dark via the header theme toggle, `initTheme`
in `popup.js`, persisted as `chrome.storage.local` `theme`). Colors come
from the theme tokens defined in `popup.html`'s `:root` (dark) with light
overrides in the `prefers-color-scheme` block and `[data-theme="light"]`
— keep those two light blocks in sync. New cards must use these tokens
(`--card-bg`, `--fg`, `--line`, `--surface`, `--dim`, …), never hardcoded
`rgba(255,255,255,…)`/hex, or they break in light mode.

## Checkboxes

Checkboxes are drawn in `popup.html` (`appearance: none`, the tick a
masked `::before` in `--tick`), not native + `accent-color` (changed
2026-11-11): Chrome picks the native tick's colour itself, the same dark
grey in both themes, which read as a cut-out on dark but as a heavier,
off-centre mark on light — though the two were pixel-identical. `--tick`
is near each theme's page colour so both read as cut-outs.
