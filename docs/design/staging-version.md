# Staging Version card

The **Staging Version** card (added 2026-12-08) sets one repo's build on
the staging markets' WordPress at once. It is a developer option
(`settings-menu.md`): it changes what everyone on those markets gets.

## What it changes

Each market's WordPress loads a repo's assets from the path a Customizer
setting names (the theme's `registerThemeSettings` in bns-coupons, all
three of type `option`). `VERSION_SETTINGS` in `site-scope.js` maps the
card's repos to them:

| repo     | setting                               | built by               |
| -------- | ------------------------------------- | ---------------------- |
| `member` | `storetype_theme_2019_member_version` | bns-web-member         |
| `2019`   | `storetype_theme_2019_version`        | bns-web-revamp2019-new |

Both hold `<build>/<sha>`, where that repo's CI uploaded the build
(`builds/<build>/<sha>/` in its `build.yml`; the CI run prints it). Until
now it was typed into each market's Customizer by hand.

The card takes that value — or anything holding it, such as the member
centre's preview URL (`buildVersion`); a paste holding two different
versions, like a release note's "old -> new", holds none (review
2026-12-09: it took the first, the old one) — and `setStagingVersion` in `bg.js`
does on each ticked market what the Customizer does:

1. reads `/wp-admin/customize.php?changeset_uuid=<a new one>` for the
   theme, its two nonces and the version the market has now
   (`customizeForm`);
2. posts the Customizer's own save to `admin-ajax.php`
   (`customizeSave`, copied from a save recorded on test-hk), published
   at once, and reads WordPress's answer (`customizeSaved`).

- **Staging only**, with no environment to pick: production's version is
  set by whoever releases, one deliberate market at a time. Every request
  is to a `test-<code>.buynship.com` host (`marketHost("staging", …)`),
  and a redirect off that host is refused (2026-12-08): a Customizer
  page answered by another host is reported as "redirected to \<host\>"
  with nothing of it read — its nonces would sign a save there — and the
  save itself is sent with `redirect: "error"`.
- **Markets are checkboxes**, all ticked at first (user call 2026-12-08:
  it started as every market with no picker; a market someone is testing
  another build on has to be left out). The unticked set is the card's
  own, `chrome.storage.local` `mvExcluded`, not the WP Editor's: leaving
  a market's version alone and not editing its page are different
  choices. The boxes are that card's (`marketBoxes` in `popup.js`,
  `popup.md` "One control per meaning").
- **The repo is picked per popup** and starts on `member`: one
  remembered would send the next paste to the other repo's setting, and
  nothing can tell a member sha from a 2019 one. The button names it
  ("Set 2019 on 13 staging markets").
- **Not 2023** (`storetype_theme_2023_version`): its path is
  `<build>/<short sha>/<random>`, which `buildVersion` doesn't read.
  ponytail: a third `VERSION_SETTINGS` row and a format per repo when
  someone asks.
- A market already on the version is left alone and counted as "already
  on it": a second click, or a rerun after a failure, saves nothing twice.
- **A changeset of the market's own** (`crypto.randomUUID()`), for the
  read and the save, never the one `customize.php` offers (review
  2026-12-08). Asked for none, WordPress loads the newest saved draft:
  the page then prints that draft's values — one already holding the
  version would read as "already on it" with nothing published — and a
  save into it would publish the draft's other changes with ours.
- `bg.js` checks the version again (`buildVersion`): it is what gets
  written to every market, whoever sent the message.
- ponytail: nothing checks that the build exists, or that it is that
  repo's. A version never uploaded there leaves the markets' pages
  unstyled until the next one is set; a HEAD on its assets if that ever
  happens.

## The login

It logs in as the WP Editor card's saved account (`wpeAccount`,
`wp-editor.md`) — the same person's WordPress account — through the same
`batchLogins` in `bg.js`: the jar's cookie, the kept session, then one
Google sign-in for every market that needs one (ae and in take an emailed
code). With no account saved the button says to save one there.

That account must be able to customize the theme on each market
(WordPress's `edit_theme_options`, an administrator's by default — an
editor's role doesn't have it). Where it can't, the market is reported
as "no Customizer access" and nothing is saved there.

## The card

A repo `.seg`, the market checkboxes, one field and one `.primary`
button, off until the field holds a version and a market is ticked.
Nothing about it depends on the tab — `bg.js` talks to the markets from
the regular profile's jar — so it is locked nowhere, incognito included,
and has no scope in `SITE`.

After a run the status line is the report, as the WP Editor's:

    member · 3360/273d330
    ⚠ no Customizer access: IN, JP
    ✓ 9 set, 1 already on it
    was 3359/<sha>: HK, TW, …

The "was" lines are the way back from a wrong click (review 2026-12-09):
what each market it set was on before, grouped by value and in full —
selectable, to paste back — since nothing else keeps it once the next
run starts. Enter in the field sets every ticked market with `member`
preselected, so there has to be one.

and the folded card's line says how it ended ("⚠ member · 10/12 on
3360/273d330"). `bg.js` keeps the report in `chrome.storage.session`
`mvReport` — Google's sign-in window closes the popup that asked — until
the next run starts; every popup shows it, since it is a fact about
staging and not about a tab. While a batch runs `mvRunning` is set
beside it, and the button is off in every popup (review 2026-12-08: a
popup opened meanwhile could queue a second batch, which cleared the
report and wrote "already on it" for every market over the first's); a
worker that starts removes one a stopped worker left. For the same reason the batch writes no
`jobEnd` (`popup.md`, "How a login ended"): every popup's own card has
the news. A failed login still brings the popup back.

A login that waits for its emailed code names this card on the code
screen (`batchLogins`' `card`), not the WP Editor whose login it shares.

Off the VPN staging's WordPress answers `/wp-admin` with an empty 404 on
every market, which read like a broken card: a 404 is reported as "fetch
failed: HTTP 404 — on the VPN?" (review 2026-12-09).

What a market can answer: "not logged in", "redirected to \<host\>", "no Customizer access" (any
403 or page that isn't the Customizer — WordPress's own refusal and one
from in front of it look the same), "no
such setting" (its theme has none), "save failed: \<WordPress's
reason\>", "login failed: …", "fetch failed: …", and "no account here:
Google sign-in created a customer account".

## Tests

`test_site_scope.js` covers the pure parts. `test_staging_version.e2e.js`
(in `test:e2e`) runs the real card over an incognito window with every
market's `/wp-admin` stubbed. Not yet run against real staging: the shape
of `customize.php` is WordPress core's (`customize_pane_settings`), and
the save is the recorded one.
