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
shared account), and an email only (decided 2026-12-02): its role is
editor, not `bns_customer`, so since 2026-12 it logs in by emailed
code, never a password (`storefrontLogin`, `localhost-accounts.md`; the
card held a password until then, and a saved one is scrubbed on open).
A market's login is kept like any other, so a market asks for a code
about once a month. Saving another email over the account forgets the
replaced one's kept logins, as ✕ does.

Every market mails its code to that one address and only arrival tells
the emails apart, so the logins run one after another, each market's
code asked for in turn on the code screen ("market 2 of 3", `popup.md`)
— 14 markets logged in nowhere is 14 codes, once. The first code that
doesn't come (cancelled, or 3 minutes with no answer) cancels the logins
still queued ("an earlier market's code never came") instead of asking
for the rest: the user has walked away or said no (decided 2026-12-02).
`editOnMarkets` knows it by `noCode` on the error's cause, set where
`emailedCode` gives up, not by the message's wording.
Markets already logged in still open their editors. A report that lands
while the popup is open on the code screen is shown at once
(`storage.onChanged` in `initWpEditor`), since the popup that sent the
batch has usually closed by then.

`npm run test:wp-editor` runs against real staging with
`BNS_TEST_EDITOR_EMAIL`, on one market so it needs one code, which it
asks for in the terminal.
