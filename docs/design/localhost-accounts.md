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
its code is mostly answered in a popup reopened since — so the card
re-reads itself when `bns_dev_account`, the last cookie `switchAccount`
writes, changes on localhost. A failure reaches that popup too (review
2026-12-02: it used to go only to the popup that asked, so a login
cancelled or timed out after a reopen ended in silence): `bg.js` keeps
each cookie store's last failure in `chrome.storage.session`
`acctFail:<storeId>`, cleared by that store's next switch that works,
and the card on that store shows it once and removes it. The rows' ⚡
and ✉ follow `sessions` through `storage.onChanged`, not a re-read
after each switch, so a session forgotten by a login that then failed
shows too.

## Login: a kept session, a password, or an emailed code

Since 2026-12 staging and production take a password only from
`bns_customer` accounts; every other account type logs in with Google or
a 6-digit code mailed to it (`provider: "basic"` answered 401 for such a
test account, probed 2026-12-01). `storefrontLogin` in `bg.js` — shared
with WP Editor (`wp-editor.md`) — tries, in order:

1. the session kept from the account's last login on that host, if
   `/api/users/me` still answers for it;
2. for an account saved with a password, `POST /api/sessions {provider:
"basic", email, password}`;
3. otherwise the emailed code: `POST /api/users/request-email-otp {email,
use_token: "yes"}`, then `POST /api/users/email-otp {email, otp}` for a
   token, then `POST /api/sessions {provider: "email-otp", email, token}`
   — the same `SESSION_COOKIE` cookies as the password login.

WP Editor hands it a Google token in place of step 3 (`google`,
`wp-editor.md`): its account is one real address on many markets.

**An account's kind is whether it was saved with a password** (user call
2026-12-02). Trying the password and falling through to a code was the
alternative: it would turn a mistyped password into a mailed code and a
wait before anything said so. A refused password fails with the reason
and mails nothing. The add form asks for the email alone; ticking "it
has a password (bns_customer)" shows the password field, and re-adding
an email replaces the account, which is how a password is added or
dropped. Each row says what a click costs: ⚡ signs in at once (a
password, or a kept session for the selected region), ✉ mails a code
first. Form and row marks chosen 2026-12-02 from three prototyped
variants (branch `prototype/login-code`; the losers were a password
field always shown as "optional" and a two-kind segmented control).
Passwords sit unencrypted in `chrome.storage.local`, as before.

**Sessions are kept** (user call 2026-12-02) so a code is needed about
once a month per account and market, not on every click: each code is an
email, and the storefront's own form holds a resend for 60s and speaks
of 5 resends in 10 minutes (whether that count is per market or per
email is not known). `chrome.storage.local` `sessions[email][host]`
holds the login's cookies, for staging and production alike (production
is reachable only on the VPN), unencrypted like the passwords beside
them; a WordPress login lasts 30 days (cookie expiries seen 2026-12).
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

One wait, two sources (`emailedCode` in `bg.js`), whichever answers
first, for up to 3 minutes:

- **typed** into the popup's code screen (`initCode` in `popup.js`,
  `popup.md`), which sends `{ loginCode }` to `bg.js`; `null` cancels;
- **read from Gmail**, when the ⚙️ "Login codes from Gmail" switch is on
  (`settings-menu.md`).

Typing is the default and Gmail the opt-in (user call 2026-12-02): some
teammates won't give an extension their mail. The wait lives in
`chrome.storage.session` `loginWait` (`{ email, host, until, wrong?,
tries?, gmail? | gmailError? }`) so a popup opened over any
tab can show it, and the toolbar icon carries a "code" badge while the
popup is closed. A refused code keeps the wait going — the screen says
so for a typed one (`tries` makes a second refusal a change the popup
hears); a 429 or a 5xx ends it, and so does a 410: the storefront's own
form (`AuthOtp.vue` in bns-web-revamp2024) gives that one a message of
its own, read here as "this code is gone" (not seen happening).

Gmail is read through the **Gmail API** (since 2026-12-02, user call
after the feed below failed its first live run), with a token for the
account picked in Google's sign-in window when the switch was turned on
(`gmailToken` in `bg.js`, scope `gmail.readonly`; `settings-menu.md`):

- before asking for the code, `storefrontLogin` lists the mail already
  sent to the account (`mailIds`: `messages.list` with `q=to:<email>
newer_than:1d`); while waiting, `emailedCode` lists again every 3s and
  the code is the 6 digits (`mailCode` in `site-scope.js`) in the
  snippet of a message that wasn't there before. Message ids, not
  clocks: `since` only stands in when the switch was turned on
  mid-wait.
- by recipient and message by message, so neither another account's
  login nor an older code email can supply the code. The match is never
  by sender or wording: each market mails from its own address in its
  own language (hk `support@buyandship.today`, uk
  `uk-support@buynship.com`). `usedCodes` keeps a refused code from
  being sent twice.
- the service worker console says what each look found, in
  `[login code]` lines — counts only, never a subject or a code.

ponytail: the code is looked for in the snippet, where hk's email has
it; read the body (`format=full`) if a market's email puts it further
down.

## Dropped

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
  and guard a key, and redeploy on every change to it. The Gmail API's
  setup is done once, by whoever owns the Cloud project.
- **Google sign-in for the saved accounts**: `+alias` and non-Google
  addresses have none. WP Editor's one real address has, and logs in
  that way (`wp-editor.md`); asked again for this card then (2026-12-02),
  it would reach an account or two per person and add a third kind to
  the add form.
- **The inbox password** (Google refuses password sign-in, and an
  extension can't speak IMAP) and **a staging OTP bypass** (backend
  declined).
- **Deleting the saved passwords**: decided when every login looked
  code-only, reversed the same day when `bns_customer` turned out to
  keep its password login.
- **Encrypting the kept sessions or leaving production out**: they sit
  beside plaintext passwords already, and production needs the VPN.

## Tests

`test_login_code.e2e.js` (in `test:e2e`) drives the real popup with
`bg.js`'s `fetch` stubbed as test-hk's API and the Gmail API: the code
screen across a popup reopen, a refused code, a code read from Gmail, a
kept session, a password, a dead session, a refused password, an older
code email passed over. `npm run test:accounts`
hits real staging with a `bns_customer` account (`BNS_TEST_EMAIL` /
`BNS_TEST_PASSWORD`, kept out of `test:e2e`), so it runs unattended; no
test reaches a real inbox.
