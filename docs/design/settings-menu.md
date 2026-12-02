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
Login codes from Gmail (below),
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
use it). Localhost Accounts and WP Editor sat there before going
to Optional cards. A card there has its row in `#dev-group`, its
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

## Login codes from Gmail

Off by default (user call 2026-12-02: some teammates won't give an
extension their mail, and typing the code always works). On, `bg.js`
reads a waiting login's code through the Gmail API instead of asking for
it (`localhost-accounts.md`).

The switch is `chrome.storage.local` `gmailOn`: the address of the
mailbox being read, set once its owner has signed in for it and gone
when off. Turning it on asks `bg.js` (`gmailSwitch`) — not the popup,
which Google's window closes — for a token (`gmailToken`) through
`chrome.identity.launchWebAuthFlow`: Google's ordinary sign-in window,
where the user picks the account, and the row then names that mailbox.
While that window is open the row says "waiting for Google"
(`chrome.storage.session` `gmailAsking`). Turning it off revokes the
grant at Google, not only the kept token: a grant left standing would
hand out the next token without asking. Why it couldn't be turned on
(the window closed, an account outside the company) is kept in
`chrome.storage.session` `gmailFail` and shown in the row's sub-line,
since the popup that asked is usually gone. `initGmail` in `popup.js`
draws the row from storage; the code screen's "read it from Gmail for
me" flips the same switch (`popup.md`).

The token is Google's implicit grant (`response_type=token`): no client
secret and no refresh token, so nothing lasting is stored. It is kept in
`chrome.storage.session` `gmailToken` for its hour; after that
`gmailToken` asks again with no window (`prompt=none` and the mailbox as
`login_hint`), which Google can only answer while that account is still
signed in to Google in the profile. Seen working on the first live run
(2026-12-02), asked right after the sign-in; a renewal after the full
hour is the same request but had not been watched then. When no token
can be had, the code screen says why and the code is typed. No silent
ask runs while Google's window is open (`signingIn` in `bg.js`): what
Chrome does with the two at once wasn't known, so a look at Gmail then
fails with "waiting for Google's sign-in".

The OAuth client is one Google Cloud project's, type **Web
application**, with the extension's `chromiumapp.org` address
(`chrome.identity.getRedirectURL()`, from the ID the manifest `key`
pins) as its one redirect URI, and the consent screen's audience
**Internal** — company accounts only, which is also what spares the
restricted `gmail.readonly` scope Google's review. Its id is
`GMAIL_CLIENT` in `bg.js` (not a secret) and the `identity` permission
goes with it; the README has the setup. `gmail.readonly` is the
narrowest scope that can search by recipient (`gmail.metadata` can't
take a `q`).

Dropped: **`chrome.identity.getAuthToken`** with a **Chrome Extension**
client and a manifest `oauth2` block (built and removed 2026-12-02). It
answers for the account Chrome itself is signed in to, with no choice of
account, and on its first live run the interactive call never came back
— no window, no error — both on a profile signed in to Google only on
the web and again after the managed work profile was signed in to Chrome
(sync off). The cause wasn't found.

First built 2026-12-02 on Gmail's Atom feed behind an optional host
permission, with the address in the sub-line and a "change" field for
picking another signed-in account (chosen from three prototyped
variants, branch `prototype/login-code`). The feed went the same day
(`localhost-accounts.md`, Dropped) and the "change" field with it:
the account is picked in Google's window.
