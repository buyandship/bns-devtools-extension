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
