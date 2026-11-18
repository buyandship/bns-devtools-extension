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
the **Optional cards** checklist, and **developer options**. Four cards
are hidden until ticked under Optional cards (most people never sign
localhost in, edit WordPress pages, hunt i18n keys or seed test
shipments): Localhost Accounts (since 2026-11-11), WP Editor (user call
2026-11-12), Langkey Finder (user call 2026-11-13; unticked, its
shortcut does nothing too — `langkeyCommand` in `bg.js` — and an open
finder closes) and Test Shipments (optional from its first day,
2026-11-18). The first two used to sit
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
`showWpe` / `showLangkey` / `showShipments` in `chrome.storage.local`. A row's explainer is an ⓘ after its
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
