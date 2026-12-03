# WP Editor card

The **WP Editor** card (designed 2026-11-05) is the third action card:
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
saved editor account (`wpeAccount`) on each host whose `wordpress_logged_in_*`
cookie isn't the editor's username on that host — each market's
WordPress gives the account its own (seen 2026-11-05), so
`wpeAccount.usernames` maps host → username, learned from each host's
login cookie and written once per batch — with no restore, unlike
`switchAccount`: the editor must stay logged in while the tabs are
edited. That cookie is only the jar's word: a market whose page then
shows no editor is logged in for real and its page asked once more
(since 2026-12-02 — the servers had dropped every password-era login at
the 2026-12 change while the cookies still named the editor, so the
batch skipped those logins and reported "not logged in" for each;
`test_wpe_login.e2e.js`). It's locked in incognito with "not
available in incognito": the editors open in the regular profile's
jar. The pure parts (`editLink`, `editPath`, `editTargets`,
`wpUsername`) live in
`site-scope.js`, tested by `test_site_scope.js`.

## The editor's login

`wpeAccount` is each person's own everyday editor account, the same
email on every market (corrected 2026-12-01: it was written up as one
shared account), and an email only: its role is editor, not
`bns_customer`, so since 2026-12 no market takes a password from it (the
card held one until then, and a saved one is scrubbed on open). Saving
another email over the account forgets the replaced one's kept logins,
as ✕ does.

It logs in with **the storefront's own "Sign in with Google"** (decided
2026-12-02, after a day of emailed codes — below). The storefront's
Google OAuth client is one per environment for every market
(`GOOGLE_CLIENT` in `bg.js`, read off `settings.member_auth` on the
markets' pages — 12 of the 14 carry it in either environment, ae and in
have no Google login: below), and what its page posts is `{provider: "google",
token}` to the market's own `/api/sessions` (`loginHelper.ts` and
`HeaderAuth.vue` in bns-web-revamp2024) — so one sign-in's token logs
the editor in on every market that needs it, and the logins run at once.
`googleToken` opens Google's redirect in a small window of its own, back
to the first market that needs a login, reads the token from the address
the window lands on and closes it; with the account signed in to Chrome
and its consent given before, that takes a second or so. The card stays
the one email field: every editor account is a company Google address
(user call 2026-12-02), so there is no per-account choice and no
setting.

- The window opens only when a market really needs a login — after the
  jar's cookie and the kept session (`localhost-accounts.md`) — so about
  once a month, as kept logins lapse. Production keeps no session, only
  the jar's cookie: there the window also opens after that market was
  logged in as someone else.
- Before the token is posted anywhere, Google is asked whose it is
  (`userinfo`): one for another address fails every login with "signed
  in to Google as X, not Y". Posted, it would log in as that person on
  every market, or sign them up.
- A window closed unanswered, or left for 3 minutes (the batch holds the
  job queue), fails the logins waiting on it and isn't opened again in
  that batch. Markets already logged in still open their editors.
- The storefront's Google login signs an unknown address up
  (`new_account` in its reply), and nothing can ask first. Such a market
  is reported: "no editor account here: Google sign-in created a
  customer account" (accepted 2026-12-02: an editor normally has an
  account on every market they tick).
- The window's landing page never loads (2026-12-02). The storefront's
  page at the redirect address posts the token itself as soon as it runs
  (`onGoogleSignIn` in `HeaderAuth.vue`) — before `userinfo` has said
  whose it is, so a wrong address would be logged in or signed up after
  all, and the profile left logged in to that market, which Localhost
  Accounts must not do. Closing the window on arrival only raced it: the
  page had up to a poll's 250ms. For as long as the window is open a
  `declarativeNetRequest` session rule blocks that one address
  (`LANDING_RULE` in `bg.js`); the tab still reports the blocked address
  with the token in it (probed in headless Chrome with a real 302, and
  seen working against Google on 2026-12-03). The rule goes with the
  window, and a worker that starts removes one a stopped worker left.
  The window shows Chrome's "blocked by an extension" page until it
  closes, so it closes the moment the address is heard, not at the next
  250ms look: the page was on screen long enough to read as an error
  (reported 2026-12-03), now a few milliseconds.
- The token is used for the batch and dropped, not kept for the hour it
  lasts: kept logins already make the window rare, and it would be one
  more credential in storage.
- Not `chrome.identity.launchWebAuthFlow`: it only returns to the
  extension's own redirect URL, which the storefront's client doesn't
  list, and it would need the `identity` permission. Opening the window
  needs no permission of its own — the market hosts' `host_permissions`
  let `bg.js` read its address.
- An answered window can't be reopened (user call 2026-12-03: Ctrl+Shift+T
  brought it back). Chrome keeps every closed window in "recently
  closed", this one at its landing address — the token in it and the
  block lifted by then, so the page that posts the token would load
  after all. Nothing in `chrome.*` takes a window out of that list;
  deleting an address from history does, and drops the whole window when
  the address is the one its tab was on, whatever pages came before it.
  That is what the `history` permission is for, and nothing else uses
  it. A blocked page is never in history and an address that isn't
  there deletes nothing, so `googleAnswer` puts it there to delete it —
  and not the address with the token (review finding 2026-12-03: every
  extension with `history` hears a visit, and a profile whose policy
  forbids deleting history would have kept it). Before the window
  closes its tab is stepped to the landing address without the
  fragment, blocked like the first (30–70ms more of the blocked
  page, measured in the e2e run), and that one is added and deleted. A delete goes first, which
  such a policy refuses before anything is added, and no failure there
  fails the sign-in. A window closed unanswered is left alone: it holds
  Google's page and no token, and whoever closed it may want it back.
  Probed in headless Chrome 149, and dropped there:
  - `browsingData.remove({ since })` (no permission warning): it leaves
    the blocked page's entry, and would take the user's own history for
    as long as the window was open.
  - A landing that never commits (the rule redirecting to a 204 instead
    of blocking): nothing is kept, but the tab never reports the address
    either, so the token is lost.
  - Left as they are (same review): a history delete drops what every
    other tab has pending — a tab mid-load still arrives — and Chrome's
    saved copy of the last session, as deleting one line of
    `chrome://history` does; and `deleteUrl` answers before the window
    has left the list, by under 10ms.
- ponytail: one token for every market rests on the shared client; if a
  market ever refuses another market's token, give that market a
  redirect of its own (still no code).

**A market with no Google login takes an emailed code** (user call
2026-12-03, `localhost-accounts.md` has the finding): ae and in refused
the token, so their editors never opened. `storefrontLogin` asks each
market's settings before its Google login and sends those two to the
code screen instead, which names the card ("test-ae.buynship.com · WP
Editor"). The rest of the batch still shares the one window. Settings
that don't say (no `member_auth` in the answer) fail the login: a code
mailed on their word would be a guess.

- The markets log in at once, so whatever is asked of the user is asked
  in turn (`inTurn` in `bg.js`): each code, and the sign-in window too.
  Side by side, the window closed the popup a code was being typed in
  and a code's 3 minutes ran behind the window (review finding
  2026-12-03).
- ponytail: no "market 1 of 2" and a cancelled code doesn't skip the
  next, as the dropped all-codes version had (below) — two markets.
  Both come back if more markets lose Google.

Localhost Accounts opens the same window for an account saved as a
Google one (since 2026-12-02, `localhost-accounts.md`): one login, the
selected region's host, and its own wording when the address is wrong.

A report that lands while a popup is open is shown at once
(`storage.onChanged` in `initWpEditor`): the sign-in window closes the
popup that sent the batch. Since 2026-12-03 a batch with a "login
failed" market brings the popup back if none is open, as does a code
that starts being waited for, and a popup over another tab says how the
batch ended in a strip (`popup.md`, "How a login ended").

### Dropped: emailed codes for every market

For a day (2026-12-02) the card used `storefrontLogin`'s emailed code
on every market, as it now does only where there is no Google login.
Every market mails its code to the one
address, so the logins ran one after another, each code asked for in
turn on the code screen ("market 2 of 3", with dots) — 14 markets logged
in nowhere was 14 codes — and the first code that didn't come cancelled
the rest. Asking for every market's code at once was considered and not
built: the emails can only be told apart by sender or wording, which
differ per market in ways nothing here lists (the backend and its
templates are in no local repo), or by trying each code on each market,
against attempt and resend limits nobody could name (the storefront's
own form speaks of a 10-minute wait).

## Tests

`test_wpe_login.e2e.js` (in `test:e2e`) runs the batch with the markets'
API, Google's `userinfo` and the sign-in window's answer stubbed: a
dropped login made again, one sign-in shared by two markets, another
address, a closed window, a market that refuses the token, a new
account, two markets with no Google login taking a code each in turn,
one such market beside a Google one (never both prompts up). `npm run
test:wp-editor` runs against real staging with `BNS_TEST_EDITOR_EMAIL`,
on two markets, with a token made in your own browser: it prints the
link and asks for the address it lands on.
