# Localhost Accounts card

Localhost only, added 2026-10; named Test Accounts until 2026-11 — renamed
so it reads as an MCR-localhost convenience. An action card: no toggle,
absent from `renderHero()` (`popup.md`).

Every click logs the account in on `test-<region>` (see the login below)
and restores the
profile's own staging cookies afterwards (the login must pass through
the jar — `fetch` hides `Set-Cookie`). The whole switch (login, localhost
cookies, reload) runs in `bg.js` `switchAccount`, because the popup dies
on blur and would cut it off mid-way, and `bg.js` queues switches across
popups — two overlapping logins snapshot and restore each other's
session (reproduced 2026-10). The session cookie pattern is
`SESSION_COOKIE` in `site-scope.js`, shared by `bg.js` and `popup.js`.

It writes one
`bns_dev_settings` cookie (URI-encoded JSON keyed like MCR's
`window.BUYANDSHIP.settings`): the region's `current_country` /
`current_language` / `current_country2` / `root_url` / `base_url` from
its public `/api/settings` (`regionSettings` in `bg.js`), plus the
account's `user_id` / `user_*_name` from `/api/users/me`. bns-web-member
merges it over its stage settings (`getDevSettings`) and its
`vite.config.ts` proxy routes by `current_country`. Keep it under the
4 KB cookie cap — `global`'s `countries` list is dropped for that.

A switch can end in a popup that never sent it — a login that waited for
its code is mostly answered in a popup reopened since, and Google's
sign-in window closes the popup that asked — so the card
re-reads itself when `bns_dev_account`, the last cookie `switchAccount`
writes, changes on localhost. A failure reaches that popup too (review
2026-12-02: it used to go only to the popup that asked, so a login
cancelled or timed out after a reopen ended in silence): `bg.js` keeps
each cookie store's last failure in `chrome.storage.session`
`acctFail:<storeId>`, cleared by that store's next switch that works,
and the card on that store shows it once and removes it. A switch that
worked can leave a note the same way, in `acctNote:<storeId>` (a sibling
slot, not the failure's: a note doesn't mark the switch failed) — today
only "Google sign-in created a new account on \<host\>" (below). The
rows' ⚡, G and ✉ follow `sessions` through `storage.onChanged`, not a
re-read after each switch, so a session forgotten by a login that then
failed shows too.

Since 2026-12-03 a switch that fails with no popup open brings the popup
back, and a popup that isn't over localhost — the one over the mail tab,
where the code is typed — says how the switch ended in a strip of its
own (`popup.md`, "How a login ended"). The card's own telling above is
unchanged, so a failure typed away from localhost is said twice: there
at once, and once on this card.

## Login: a kept session, a password, Google, or an emailed code

Since 2026-12 staging and production take a password only from
`bns_customer` accounts; every other account type logs in with Google or
a 6-digit code mailed to it (`provider: "basic"` answered 401 for such a
test account, probed 2026-12-01). `storefrontLogin` in `bg.js` — shared
with WP Editor (`wp-editor.md`) — tries, in order:

1. the session kept from the account's last login on that host, if
   `/api/users/me` still answers for it;
2. for an account saved with a password, `POST /api/sessions {provider:
"basic", email, password}`;
3. for a caller with a way to a Google token (`google`), on a market
   that has Google login, `POST /api/sessions {provider: "google",
token}`: WP Editor's one account, and here an account saved as a
   Google one;
4. otherwise the emailed code: `POST /api/users/request-email-otp {email,
use_token: "yes"}`, then `POST /api/users/email-otp {email, otp}` for a
   token, then `POST /api/sessions {provider: "email-otp", email, token}`
   — the same `SESSION_COOKIE` cookies as the password login.

**A market with no Google login takes the code** (user call 2026-12-03).
ae and in list no `social_login` under `member_auth` in `/api/settings`,
on staging and on production (the other 12 list Google, one client per
environment; all 28 read 2026-12-03)
and answer a Google token with "Authentication failed from login
provider" — a Google account could not switch to either. So before a
Google login `storefrontLogin` asks that market's settings, and where
Google isn't listed the account goes to step 4: no window, a code on the
code screen, then ⚡ like any other (seen working on test-ae,
2026-12-03). This isn't the fall-through dropped
below — nothing was tried and failed; the market's way in is known
before Google is asked anything. The alternative, failing with "add it
again without Google", meant a second saved entry for two regions.

**An account's kind is how it was saved** (user call 2026-12-02): with a
password, as a Google account (`google: true`), or neither — the emailed
code. Never both, and accounts saved before the flag need no migration.
Trying one way and falling through to a code was the alternative: it
would turn a mistyped password, or a closed sign-in window, into a
mailed code and a wait before anything said so. A refused password fails
with the reason and mails nothing; so does a Google sign-in that isn't
answered. The add form asks for the email alone; ticking "it has a
password (bns_customer)" shows the password field, ticking "it signs in
with Google (a real company address)" clears and hides it, and
re-adding an email replaces the account, which is how its kind is
changed. The form doesn't check the address: a `+` test would still
miss the non-Google ones. Each row says what a click costs: ⚡ signs in
at once (a password, or a kept session for the selected region), G
opens Google's sign-in window first — it takes the focus and closes the
popup — and ✉ mails a code first. Form and row marks chosen 2026-12-02
from three prototyped variants (branch `prototype/login-code`; the
losers were a password field always shown as "optional" and a two-kind
segmented control); the Google checkbox joined the same pattern.
Passwords sit unencrypted in `chrome.storage.local`, as before.

## Google sign-in

For an account saved as a Google one, `accountLogin` hands
`storefrontLogin` the storefront's own sign-in window (`googleToken`,
shared with WP Editor — `wp-editor.md` has the window, the OAuth client
and what was dropped), for staging and the selected region's host. Only
real Google addresses can use it: Google's token names the base address,
so a `+alias` gets "signed in to Google as X, not Y", here with a hint
to add the account again without Google. No new OAuth client and no new
permission.

It was dropped for this card twice before — it reaches an account or two
per person and adds a third kind to the add form — and accepted the same
day (2026-12-02) once WP Editor had built the sign-in window and the form
change turned out to be one checkbox.

- The window opens only when the kept session is missing or refused:
  about once a month per region.
- The token is used for that one login and dropped.
- A window closed unanswered, left for 3 minutes, or answering for
  another address fails the switch with the reason. Nothing is mailed
  and no token for another address is posted.
- The storefront's Google login signs an unknown address up
  (`new_account` in its reply), and nothing can ask first. The switch
  goes through as that account and the card says so once: "Google
  sign-in created a new account on \<host\>" (user call 2026-12-02: a
  working login rather than an error about an account that now exists
  anyway).
- The window opens in the regular profile whatever tab the popup is
  over; the incognito localhost gets the session through its own cookie
  store, as with every other kind.
- The profile's own staging login survives it: the window's landing
  page, which would log the profile in itself, never loads
  (`wp-editor.md`), and the snapshot is put back as for any login.

**Sessions are kept** (user call 2026-12-02) so a code is needed about
once a month per account and market, not on every click: each code is an
email, and the storefront's own form holds a resend for 60s and speaks
of 5 resends in 10 minutes (whether that count is per market or per
email is not known). `chrome.storage.local` `sessions[email][host]`
holds the login's cookies, unencrypted like the passwords beside
them; a WordPress login lasts 30 days (cookie expiries seen 2026-12).
Staging's only (user call 2026-12-03, `keeps` in `bg.js`; until then
production's were kept too, as "reachable only on the VPN"): the
passwords beside them are staging test accounts', while a production
session is an editor's login to production WordPress, on disk for a
month. It cost little to leave out — only WP Editor logs in on
production, and it goes by the jar's own cookie first (`wp-editor.md`),
so the kept copy was read only once that cookie was gone. A production
login is not looked up, and `saveSession` drops any it finds whenever
it writes: after a fresh login, or when a kept one is refused. So ones
kept before are dead at once but leave storage later — a login a kept
session answers writes nothing, and the popup's own writes (an account
removed) don't sweep. Removing an account forgets all of its own.
The server is asked before one is trusted, a refused one is forgotten,
and removing an account removes its sessions. A 5xx or a 429 from that
check is not a refusal: the login fails and the session stays (review
2026-12-02: one bad gateway used to cost a kept session and mail a
code). The check runs with the kept cookies in the jar, and whoever was
logged in on that host is put back unless the server takes them — WP
Editor has no restore of its own, and a cancelled code would otherwise
leave a dead session in place of a working login. Before this the card
logged in fresh on every click so that an account never went stale —
the check in step 1 keeps that.

## The emailed code

One wait (`emailedCode` in `bg.js`), for up to 3 minutes: the code is
typed into the popup's code screen (`initCode` in `popup.js`,
`popup.md`), which sends `{ loginCode }` to `bg.js`; `null` cancels.
The wait lives in `chrome.storage.session` `loginWait` (`{ email, host,
card, until, wrong?, tries? }`) so a popup opened over any tab can show it, and
the toolbar icon carries a "code" badge while the popup is closed. A
refused code keeps the wait going — the screen says so (`tries` makes a
second refusal a change the popup hears); a 429 or a 5xx ends it, and so
does a 410: the storefront's own form (`AuthOtp.vue` in
bns-web-revamp2024) gives that one a message of its own, read here as
"this code is gone" (not seen happening).

Each market mails from its own address in its own language (hk
`support@buyandship.today`, uk `uk-support@buynship.com`), and hk's
email has the code in its first line.

## Dropped

- **Reading the code from Gmail** ("Login codes from Gmail", a ⚙️
  switch, off by default; built 2026-12-02 and removed the same day,
  before 1.18 shipped — no teammate ever had it, so no revoke path or
  storage cleanup was needed). `bg.js` read a waiting login's code
  through the Gmail API: a `gmail.readonly` token from
  `chrome.identity.launchWebAuthFlow`, mail matched by recipient and by
  message id, so neither another account's login nor an older code email
  could supply the code. It worked on its first live run. What it cost:
  a Google Cloud OAuth client to look after, the `identity` permission,
  a restricted mail scope some teammates won't grant, and an hourly
  token renewal nobody had watched work — for a code that kept sessions
  make rare (about once a month per account and market) and that typing
  always gets through. The code is in git history, in the commit that
  added the emailed-code login. `chrome.identity.getAuthToken` was tried
  before `launchWebAuthFlow`: it answers only for the account Chrome
  itself is signed in to, and its interactive call never came back — no
  window, no error; the cause wasn't found.
- **Gmail's unread-inbox Atom feed**
  (`mail.google.com/mail/u/0/feed/atom`, read with the profile's own
  Google session behind an optional host permission; built and removed
  2026-12-02, the patch is kept in `.scratch/login-code/`). No Cloud
  project, but it lists a conversation once, dated by its newest email
  while quoting its oldest unread one: with a code email from 05:59
  still unread, the 06:07 login's email joined its conversation and the
  entry came back dated 06:07 with the 05:59 code, which staging
  refused. The extension couldn't mark mail read, so every code it read
  would hide the next one. It also carried no recipient, so the code
  could only be told by arrival time.
- **An Apps Script web app over the user's Gmail** (`otp-inbox.gs`, a
  "Code inbox" URL field in both cards; built 2026-12-01, never
  deployed, removed 2026-12-02): every teammate would deploy a script
  and guard a key, and redeploy on every change to it.
- **Falling back from a failed Google sign-in to an emailed code**, and
  **keeping the Google token for its hour**: a closed window would turn
  into an unexpected email and a wait, and kept sessions already make
  the window rare.
- **The inbox password** (Google refuses password sign-in, and an
  extension can't speak IMAP) and **a staging OTP bypass** (backend
  declined).
- **Deleting the saved passwords**: decided when every login looked
  code-only, reversed the same day when `bns_customer` turned out to
  keep its password login.
- **Encrypting the kept sessions**: they sit beside plaintext passwords
  already, and the key would sit beside both. (Leaving production out
  was dropped with it, then done: above.)

## Tests

`test_login_code.e2e.js` (in `test:e2e`) drives the real popup over an
incognito localhost tab — so it is the Google sign-in's incognito check
too — with `bg.js`'s `fetch` stubbed as test-hk's API and Google's
`userinfo`, and the sign-in window's answer stubbed as
`test_wpe_login.e2e.js` has it: the code screen across a popup reopen, a
refused code, a kept session, a password, a dead session, a refused
password, the server down, a cancelled code; the add form's Google
checkbox, a G row's click (one window, no code), its kept session,
another address, a closed window, a new account, a G row on a market
with no Google login (a code, no window).
`npm run test:accounts`
hits real staging with a `bns_customer` account (`BNS_TEST_EMAIL` /
`BNS_TEST_PASSWORD`, kept out of `test:e2e`), so it runs unattended; no
test reaches a real inbox.
