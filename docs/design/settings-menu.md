# ⚙️ settings menu

The ⚙️ **settings menu** (chosen 2026-11 from four prototyped variants:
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
nothing too — `langkeyCommand` in `bg.js` — and an open finder closes).
**Developer options** — unlocked Android-style by tapping the header
version 7 times — hold the cards only for those who turn them on: Test
Shipments (optional from its first day, 2026-11-18; moved here
2026-11-19, user call: only those who turn developer options on should
use it). Localhost Accounts and WP Editor sat there before going to
Optional cards, and Langkey Finder was parked there from 2026-12-03,
before its first release, until 2026-12-11 (user call: ready for
everyone). Member
Version (2026-12-08, `staging-version.md`) started there: it changes what
everyone on staging gets. A card there has its row in `#dev-group`, its
visibility is `devMode && show*`, and "Turn off developer options"
clears its `show*` key too.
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
`showWpe` / `showLangkey` / `showShipments` / `showMv` in `chrome.storage.local`. A row's explainer is an ⓘ after its
name, like the cards'. No off-state markers (no dot on ⚙️, no warning
line) — removed 2026-11 as noise for deliberate choices.

## Cloudflare bypass (`ua_rules.json`)

`ua_rules.json` (added 2026-10) appends the Cloudflare bot-check bypass
token `P5B0EU` to `User-Agent` on every `host_permissions` domain. It's off
by default (user call 2026-11, before it was ever released) with no card —
its switch lives in the ⚙️ settings menu, mirrored to
`chrome.storage.local` `uaOn` because DNR resets the ruleset to the
manifest's `enabled: false` on every update (`bg.js` `restoreRulesets`). It's a separate
ruleset because the Basic Auth master toggle disables the whole `rules`
ruleset. New domains in `host_permissions` must
be added to its `requestDomains` too; `test_rules.js` enforces this.

## Dropped

**Login codes from Gmail**: a switch here that read a login's emailed
code from the user's mailbox (built and removed 2026-12-02, before it
was released). Why, and what was learned building it:
`localhost-accounts.md`, Dropped.
