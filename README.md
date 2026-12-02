# BNS DevTools

![BNS DevTools popup in light and dark mode](promo/bns-devtools.png)

Chrome extension with dev tools for the BNS web repos. Clicking the
toolbar button opens a panel — one card per tool, each with its own
toggle (the Market Switcher, Langkey Finder, Localhost Accounts, WP
Editor and Test Shipments, actions rather than states, have none), plus
a ⚙️ menu for the simple on/off settings:

- **Basic Auth** — injects the test-env Basic Auth gate header
  (`Authorization: Basic …`) on `localhost` and the staging domains, so
  you never retype the credentials. Per-scope switches (`localhost` /
  `test-*.buynship.com`) plus the excluded paths. The `localhost` scope
  covers every port and _replaces_ any `Authorization` header sent there —
  switch it off while another local app needs its own. The toolbar icon
  shows it per tab: green dot = Basic Auth injecting on this tab; plain
  logo = off, or Basic Auth doesn't apply here (production storefronts);
  grey = not a BNS site (`chrome://` pages included) — same meaning as the
  popup's "not a BNS site — extension inactive" line.
- **Event Console** (switch in the ⚙️ menu) — logs `event_tracking` CustomEvents (the GA
  tracking events the web repos dispatch via `createCustomEvent`) to the
  page console. Each event is one collapsed group line —
  `[BNS event_tracking] #n <name> · /route {detail preview}` —
  glanceable without expanding; click it for the full payload as JSON
  (kept as a string, so it stays readable after navigating away) and the
  dispatch call stack.
  Works on `localhost`, `*.buynship.com` and the production
  storefronts (`*.buyandship.today` etc. — full list under Configure);
  toggling takes effect on already-open tabs without a reload (content
  script `event-console.js`, gated by `chrome.storage.local`) — except
  tabs opened before the extension was installed or updated, which need
  one reload.
- **A/B bucket (`local_rand_0to9_force`)** — one-tap 0–9 row that sets the `local_rand_0to9_force`
  override cookie (the storefronts — revamp2024/2023/2019, bns-web-member —
  read it as the experiment bucket ahead of the real `local_rand_0to9`, which
  keeps the server-assigned `X-Rand-Group` value) on the active
  `localhost`/`buynship.com`/production-storefront tab, then
  reloads it. Toggle ON pins your current server-assigned bucket (0 if
  there is none), so nothing changes until you pick a digit; toggle OFF
  deletes the cookie so the server-assigned bucket applies again. The
  card's status line shows the current `local_rand_0to9` value read-only
  (it doesn't change while forcing — the storefront just reads the
  override instead). Greyed out on non-BNS tabs. Uses the `cookies`
  permission.
- **Build Version** — pins a small `repo: version` badge to the page:
  the 2024 repo's `appVersion` (read from the Nuxt inline config; preview
  deploys ship an empty one, so an amber `Preview - <buildId>` shows
  instead), or the build number in the 2023 / 2019 / MCR asset URLs; red
  `(not found)` if nothing matches. Two layouts, picked in the popup
  card and applied to open tabs live: a dimmed bottom-left corner tab
  (default) that stays clear of cookie banners and chat widgets, or a
  bottom-center pill. Shows on the `test-*.buynship.com` staging
  hosts and the production storefronts (incl. `*.buynship.vn` and the
  regional `mo`/`au`/`uk`/`ae`/`global.buynship.com`) —
  deliberately not `localhost` (a dev server has no deployed build)
  nor other `buynship.com` hosts. Click the badge to hide it until the page
  reloads; flipping the card's toggle off and on also brings it back.
  Toggling takes effect on open tabs without a reload
  (content script `build-version.js`, gated by `chrome.storage.local`,
  ON by default) — tabs opened before an install or update need one
  reload first; until then the card's status line says "reload to
  detect".
- **Market Switcher** — opens the current path on another market or
  environment: `test-<market>.buynship.com` for staging, the storefront
  domain for production (14 markets; the table is `MARKETS` in
  `site-scope.js`). Pick the environment, then click a market; ⌘/Ctrl-click
  opens a background tab instead. The orange chip is where the tab is
  _now_ and only shows while the segment is on the tab's own environment.
  A plain click navigates the tab and closes the popup, since the other
  cards captured the old host when it opened. The path is carried
  over, minus hk's `/en` prefix unless the destination is hk (it has no
  twin elsewhere). Greyed out on non-BNS tabs. No toggle —
  it's an action, not a state.
- **Langkey Finder** — finds the i18n key behind text on a member-centre
  (MCR, bns-web-member) page. The **Open** button in the card's row (it
  works with the card folded) or the shortcut — no key until you set one;
  the card shows the binding and links to `chrome://extensions/shortcuts`
  to set it — opens a draggable panel
  on the page, ready to pick: click a text to get
  its key. That key is the text's own, not a match on its words: for the
  length of a pick every translation carries its key as invisible
  characters, which is how six keys that all read "Cancel" are told
  apart. Or type
  the text you see (a `{placeholder}` matches whatever was put in it), or
  browse **On this page**, the keys rendered right now — ones in something
  hidden, like a closed dialog that stays mounted, are listed last and
  marked "hidden". Hovering a key boxes it on the page: a solid box where
  that key made the text, a dashed one on text that only reads the same,
  naming the key behind it or "no key seen"; clicking copies it. Under each key are the **pages it is on** — the routes whose
  code can show it: the current page in orange, a page without `:params`
  a link, `shared` for code every page loads (menus, alerts), `?` for a
  guess at a key the app builds at runtime; a tag explains itself on
  hover. **Page code** lists every key the current page's code can show,
  the ones not rendered first. Esc cancels a pick; × or the shortcut
  closes the panel.
  Works on `[/en]/account/v2020/…` on localhost, staging and production,
  incognito included; locked elsewhere. It reads the page's own vue-i18n
  (`langkey.js`, injected into the page on demand), so there is no key
  list to keep up to date — and the pages from `langkey-routes.json`, a
  file bns-web-member's build writes beside its entry script
  (`langkey-routes.js` fetches it), so there is no route list either.
  Those need a build that carries the file: on a localhost dev server, or
  a build from before bns-web-member wrote one, the panel works without
  page tags and without Page code. Not listed: text translated before the panel
  opened and never since (a toast, a string made once at load, like the
  shipment tab labels). A pick on it carries no key: its box is dashed,
  the tip says **no key seen making this text**, and the answer is every
  message that reads the same — guesses, each marked `?`, saying whether
  that key is rendered elsewhere on the page and boxing the picked text
  dashed on hover. Text that was never a translation (from the API,
  hardcoded) gets the same answer when it reads exactly like a message —
  there the finder can't tell the two apart; with a solid box and a key
  in the tip it can, and the key is exact. Hidden until ticked
  under ⚙️ → Optional cards; unticked, the shortcut does nothing. Replaces the standalone Langkey Finder extension.
- **Onboarding page** (switch in the ⚙️ menu) — sets `localStorage.show_onboarding_page = 'true'`
  on every page load of a BNS site, OFF by default. Both post-signup pages
  — bns-web-revamp2024's `/onboarding` and WordPress `/onboarding2/` —
  redirect home without that flag and clear it after one showing, so this
  keeps them revisitable without signing up again. `bg.js`
  (`syncOnboarding`) registers the `onboarding.js` content script only
  while the switch is on (`chrome.storage.local` `onboarding`, the
  `scripting` permission), so it runs before any page script:
  `/onboarding2/` checks the flag in an inline script during HTML parse,
  which a script that first reads the switch from storage loses. Takes
  effect from the next page load; switching off leaves a flag already
  set, which the next onboarding visit consumes.
- **Login codes from Gmail** (switch in the ⚙️ menu) — OFF by default.
  On, Localhost Accounts reads a login's emailed code from
  your Gmail (read-only, through the Gmail API) instead of asking you to
  type it. See [Login codes](#login-codes).
- **Localhost Accounts** — optional: hidden until you tick it under
  Optional cards in ⚙️. Signs
  the MCR dev server on `localhost` in as a staging test account. Save accounts in the card — an email, plus a
  password if it is a `bns_customer` account (tick "it has a password") — pick
  a region from the dropdown, click an account: the extension logs it in
  on `test-<region>.buynship.com` (see [Login codes](#login-codes): ⚡ rows
  sign in at once, ✉ rows mail a code first), copies the session
  cookies onto `localhost` (dropping the previous account's
  `tokenBuyforyou_*` / `tokenGameEngine_*`) and reloads. Changing the region keeps the account;
  "sign out of localhost" drops it. It also sets a `bns_dev_settings`
  cookie, a JSON object that bns-web-member merges over its local stage
  settings so localhost behaves as that region's site: `current_country`,
  `current_language`, `current_country2`, `root_url` and `base_url` (from
  the region's `/api/settings`), plus the account's `user_id` and
  `user_first_name` / `_last_name` / `_full_name` (from `/api/users/me`) in
  place of the hardcoded `TWSIJELK` / "Charlie", so each account keeps its
  own token cookies and localStorage flags and shows its own name. Its
  `current_country` also makes the dev server's `vite.config.ts` proxy
  `/api` and `/inapp` to that region. On a bns-web-member checkout that
  doesn't read the cookie, the dev server stays on `.env.stage`'s region,
  so pick that one. Your own
  staging login is left as it was: the login has to pass through the
  browser's cookie jar (`fetch` can't read `Set-Cookie`), so the card
  snapshots that staging site's session cookies first and restores them
  after. Passwords and kept logins sit unencrypted in
  `chrome.storage.local` — test accounts only. Locked on every tab but `localhost`. No
  toggle — an action, like the Market Switcher.
- **WP Editor** — hidden until ticked under Optional cards in ⚙️.
  On a staging or
  production storefront page, opens the WordPress editor for that page on
  every selected market: pick the environment (defaults to the tab's),
  untick markets to leave them out (remembered), then "Edit this page
  on N markets". The button stays disabled until your WordPress
  editor account's email is saved in the card (saving again replaces it,
  ✕ forgets it).
  `bg.js` (`editOnMarkets`) first logs in as that account on each market
  whose `wordpress_logged_in_*` cookie isn't the editor's (the storefront's
  own "Sign in with Google": one small window for all of them, which
  closes itself once Google knows the account — the first time, pick
  your editor account in it; closing it cancels those logins — with the
  staging Basic Auth header even when the Basic Auth card
  is off). That replaces whoever the market was logged in as, with no
  restore: the editor stays logged in while you edit. Each market's
  WordPress gives the account its own username, so each market's
  is learned from its login cookie after its first login and saved with
  the account; later runs skip markets already logged in as the editor. It then fetches the page on each market
  with `?format=json` and takes the "Edit Page" link from the WordPress
  admin bar — in the JSON's `footer.admin_bar` on 2024 pages, in the HTML
  on WordPress-rendered old-template pages. hk's `/en` prefix is dropped
  from the path, and hk opens twice (zh-HK and English are separate
  posts). The editors open as background tabs right of the current one,
  grouped as `WP edit · <path> · <env>` (the `tabGroups` permission), none
  focused, so the popup stays open. The card's status line keeps
  the last run's per-market report (✓ opened; ⚠ "login failed" with the
  server's message; ⚠ "not logged in" where the page still came back
  without the WordPress admin bar, e.g. the account isn't an editor on
  that market's WordPress; ⚠ "no page" where the admin bar has no Edit
  item; ⚠ "fetch failed") until the browser restarts. Nothing is saved until you click
  Update in a tab. Locked on localhost, non-BNS tabs, `/wp-admin` pages
  and in incognito windows (the editors would open in the regular
  profile's cookie jar). No toggle — an action.
- **Test Shipments** — a developer option: tap the version 7 times,
  then tick it under Developer in ⚙️.
  On staging or localhost, makes test shipments on the account the tab
  is logged in as, without the declaration form or Postman. **＋ new** in
  the card's row declares one with a made-up item and tracking number
  (`AAA_…`), then sets the status and weight chosen on the Create tab
  (warehouse, status, weight — remembered per site), as the warehouse
  would; it works with the card folded. The Update tab sets the status
  and weight of a shipment that already exists, named by its tracking
  number: it starts on the last one the card touched, one status on;
  paste in any other. The tab reloads after either. Locked off
  staging and localhost — the test endpoint it calls isn't on production.
  No toggle — an action.
- **Settings menu (⚙️)** — popup-wide switches: the Event Console, the
  Onboarding page flag and the Cloudflare bypass, plus the cards
  you can add to the popup under Optional cards: Localhost Accounts,
  WP Editor and Langkey Finder. Tapping the version next to the title 7
  times unlocks a Developer group there, for cards only those who turn
  it on should see: Test Shipments.
- **Cloudflare bypass** — appends `P5B0EU` to the `User-Agent` header on
  every request to the `host_permissions` domains (production included),
  which our Cloudflare bot detection lets through. Off by default; switch
  it on in the ⚙️ settings menu (there is no card). Page JS still sees the plain `navigator.userAgent`, which
  doesn't matter because Cloudflare reads only the header. It lives in its
  own `ua_rules.json` ruleset so the Basic Auth master toggle (which
  disables the whole `rules` ruleset) can't turn it off, and its
  priority 3 outranks the localhost proxy exclusions.

Staging hosts are matched by pattern — `test-<anything>.buynship.com` —
so a new staging market is covered automatically. One matching gotcha:
browse dev servers via `localhost`, not `127.0.0.1` — IP URLs get no
injection.

## Install

Get the folder: download the latest `bns-devtools-v<version>.zip` from the
`#bns-dev-extension` Slack channel (no repo access needed; repo members can
`git clone` instead) and unzip it somewhere it can stay — Chrome loads the
`bns-devtools-extension` folder from that path.

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right) — and leave it on: since Chrome
   134, switching it off disables every unpacked extension
3. **Load unpacked** → select the `bns-devtools-extension` folder (the one
   containing `manifest.json` — Windows' "Extract All" wraps it in an
   extra `bns-devtools-v<version>` folder)
4. Pin "BNS DevTools" via the puzzle-piece toolbar menu
5. To use it in incognito windows at all: the extension's card →
   **Details** → **Allow in Incognito** (per user; no Chrome policy can
   pre-set it)
6. Reload any BNS tabs that were already open — Chrome doesn't add the
   Event Console / Build Version scripts to them

The extension ID is pinned by `key` in `manifest.json`, so it is the same
for every checkout and survives moving or re-downloading the folder — don't
remove it, or the saved toggles / card order / theme reset. Only the public
half exists; unpacked loads never need the private key.

## Update

Unpacked extensions don't auto-update — Chrome only fetches updates for
Web Store or policy-installed ones, and the Web Store route was rejected
2026-09 (fee + review for a dozen users). Instead, CI posts each release
to the `#bns-dev-extension` Slack channel as a zip. The popup header shows the
running version, so "am I on the latest?" is a glance at the popup versus
the last post.

To update: download the new zip, unzip it, swap the new
`bns-devtools-extension` folder in at the old path (or `git pull`), click
the ⟳ refresh icon on BNS DevTools in `chrome://extensions` — don't
**Remove** it, that wipes your settings — then reload open BNS tabs.
Your Basic Auth switches survive the update: Chrome resets them to the
manifest default on every update, so `bg.js` re-applies the choices
`popup.js` mirrors into `chrome.storage.local`.

## Release

Bump `version` in `manifest.json`, add a matching `## <version>` section
to `CHANGELOG.md` (what changed for people using the popup), and push to
`main`. `.github/workflows/release.yml` then runs the dependency-free
tests, zips the committed tree (`git archive`, minus the dev files
`.gitattributes` marks `export-ignore`), posts it to Slack with that
changelog section, and tags `v<version>`. No section, no release: the run
fails, and pushing the section retries it (the workflow also runs on
`CHANGELOG.md` changes). A version that already has a tag never posts
again, so ordinary pushes post nothing. A failed post leaves no tag: fix the cause
and rerun it from the Actions tab (**Run workflow**) — also how a version
that was never bumped through a push (the first one) goes out.

The README image is a real render of `popup.html` (chrome.\* stubbed):
`npm run promo` rewrites `promo/bns-devtools.png` plus zh/en Slack-size
copies in `promo/out/`. Rerun it after visible popup changes, not on every
version bump — the image doesn't need the latest version number. Run it on
macOS: its emoji centering and fonts are tuned to Apple's.

One-time setup: the Slack app's bot token (`files:write` scope) as the repo
secret `SLACK_BOT_TOKEN`, the channel ID as the repo variable
`SLACK_CHANNEL_ID`, and the bot invited to the channel
(`/invite @<app name>`) — without the invite the upload fails with
`not_in_channel`.

## Login codes

Staging and production take a password only from `bns_customer`
accounts. Every other account logs in with a 6-digit code mailed to it,
so that is what Localhost Accounts does for accounts saved without a
password (WP Editor signs in with Google instead):

- A login that needs a code turns the popup into a **code screen** and
  puts a "code" badge on the toolbar icon. Fetch the code from your
  mail — the popup closes when you click away, and reopening it over any
  tab brings the code screen back — and type or paste it: it is sent at
  the sixth digit. It waits 3 minutes; a refused code just asks again.
- Or let the extension read it: turn on **Login codes from Gmail** in
  ⚙️ (or click "read it from Gmail for me" on the code screen), pick
  your company account in Google's sign-in window and allow it. The code
  is then read from that account's Gmail — the row shows which — and
  nothing needs typing. Off by default, and switching it off revokes the
  access.
- Either way a login is kept: the next click on that account and market
  signs in at once until the server ends the session (about 30 days).

For the Gmail switch, the account's mail has to reach that mailbox and be
addressed to the account itself (your address or a `+alias` of it): the
extension asks Gmail, read-only, for mail sent to the address that is
logging in, and takes the 6 digits from the newest one that arrived
after the login asked. It needs a company Google account — Google
refuses any other in its window. Nothing is sent anywhere but the market
being logged in to.

### Gmail API client (once, by whoever maintains the extension)

The switch signs in through one Google Cloud OAuth client, whose id is
`GMAIL_CLIENT` in `bg.js`. To create it, signed in to
[console.cloud.google.com](https://console.cloud.google.com) with a
company account:

1. Create a project under the company's organization (the project
   picker → **New project**).
2. **APIs & Services → Library** → Gmail API → **Enable**.
3. **Google Auth platform → Get started**: an app name, your email as
   support and contact, and **Audience: Internal** (company accounts
   only; this is what lets it read Gmail without Google's app review).
4. **Google Auth platform → Clients → Create client**: application type
   **Web application**, and under **Authorized redirect URIs** exactly
   `https://onbceafgclechafbbpldogjjfkbjokon.chromiumapp.org/` — the
   extension's ID (fixed by the manifest `key`; check it against
   `chrome://extensions`), with the slash at the end. Nothing under
   Authorized JavaScript origins.
5. Put the client ID it shows (`….apps.googleusercontent.com`) in
   `bg.js` → `GMAIL_CLIENT` and reload the extension. It is not a
   secret: it ships to everyone in the code. The client secret Google
   shows beside it is not used; leave it out.

Google's window says what is wrong when it refuses: `redirect_uri_mismatch`
is step 4's address not matching to the letter, and "access blocked" on a
company account is the Google Workspace admin limiting which apps may
reach Gmail — the admin then has to trust this client ID in the Admin
console's API controls.

## Configure

Page scopes — each tool defines its own, in its own file (the
differences are deliberate; Basic Auth is intentionally narrower):

- **Basic Auth** → `rules.json` (`regexFilter` per rule) —
  `localhost` + `test-*.buynship.com` only
- **Event Console** → `manifest.json` (`content_scripts.matches`) —
  `localhost` + all `*.buynship.com` / `*.buynship.vn` + the production
  storefronts (`*.buyandship.today` / `.cn` / `.com.tw` / `.com.my` /
  `.com.sg` / `.ph` / `.in` / `.co.jp`)
- **Onboarding page** → `manifest.json` (`host_permissions`) — `bg.js`
  registers `onboarding.js` with that list as its `matches`
- **Build Version** → `test-*.buynship.com` + the regional
  `mo`/`au`/`uk`/`ae`/`global.buynship.com` + `*.buynship.vn` + the
  production storefronts. Two layers: the `manifest.json`
  `content_scripts` entry injects on everything Event Console covers
  except `localhost`, minus `/wp-admin` paths (`exclude_matches`) —
  match patterns can't express `test-*.` — and `badgeCovers` in
  `site-scope.js` draws the buynship.com line at runtime (`popup.js`
  locks the card from the same predicate)
- **A/B bucket** → `manifest.json` (`host_permissions`) —
  `popup.js` (`siteReady`) matches the active tab's host against that
  list via `site-scope.js` (`hostInScope`), so there is no separate list
  to sync. Deliberately not `chrome.permissions.contains()`: the
  `activeTab` grant would make that claim every current tab is covered.
- **Market Switcher** → `site-scope.js` (`MARKETS`: code, flag,
  production host; staging is always `test-<code>.buynship.com`).
  `test_site_scope.js` checks every row against `host_permissions`, the
  badge scope and the staging auth rule.
- **WP Editor** → `site-scope.js` (`marketFor`): staging and production
  hosts in `MARKETS`, minus `/wp-admin` paths and incognito tabs
  (`popup.js` `initWpEditor`). The markets it fans out to are the same
  table.
- **Langkey Finder** → `site-scope.js` (`isMcrPath`): the member centre's
  router base, `[/<lang>]/account/v2020/…`, on any `host_permissions`
  host. The same path test tells the Build Version badge a page is MCR.

- **Test Shipments** → `site-scope.js` (`marketFor`): staging hosts, and
  `localhost` (`popup.js` `initShipments`). Its statuses and the two
  requests it sends are `SHIPMENT_STATUSES` and `shipmentRequests` there.

Everything else (the Basic Auth rules themselves) lives in `rules.json`:

- **Rules 1 & 4** — the injection, one rule per scope (1 = localhost,
  4 = `test-*.buynship.com`) so the popup can toggle each scope
  individually via `updateStaticRules` (Chrome keeps that across
  restarts but not updates — `bg.js` `restoreRulesets` re-applies it).
  `value` holds the credential (base64 of `user:pass`; regenerate with
  `printf 'user:pass' | base64` — keep it identical in both rules,
  `test_rules.js` enforces this).
- **Rules 2–3** — exclusions that keep the header OFF `/ps-api` and
  `/mercari-production` on localhost. `/ps-api` carries its own Bearer
  token (injection would overwrite it); the Mercari dev-proxy paths
  (`/api/mercari-production` in bns-web-revamp2024,
  `/mercari-api/mercari-production` in bns-web-member — rule 3's
  substring matches both) forward to the production Mercari API, which
  rejects the gate credential. Revamp2024's proxy also strips Basic
  headers itself (`nuxt.config.ts`), so there the rule is
  defense-in-depth — don't treat that strip hook as redundant.

After any edit, run `node test_rules.js` (fails fast on a broken pattern
or priority, before Chrome ever loads it), then hit the refresh icon on
the extension card.

**Adding a new API path?** Exclude it if either: (a) the dev proxy
forwards it to a production host, or (b) the request carries its own
`Authorization: Bearer` token. Copy rule 2 and pick an unused `id`.

## Test

- `npm run check` — Prettier, quick-lint-js on the extension's scripts
  (`quick-lint-js.config` lists the globals they share), and the tests
  that need no browser (`npm run test:unit`). The pre-commit hook
  (`.githooks/`, switched on by `npm install`) and CI
  (`.github/workflows/check.yml`, every push) both run it.
- `node test_rules.js` — validates `rules.json` after any edit.
- `node test_site_scope.js` — checks `site-scope.js` host matching against
  `manifest.json` `host_permissions` and the `rules.json` `regexFilter`s.
- `node test_event_console.js` (also run by `npm run test:e2e`) —
  end-to-end check of the Event Console in
  headless Chromium (replays the web repos' `document.dispatchEvent`
  pattern).
- `node test_build_version.js` (also run by `npm run test:e2e`) —
  end-to-end check of the Build Version
  badge in headless Chromium (fixture served on a storefront URL via
  route interception).
- `npm run test:e2e` (`node test_incognito_ab.e2e.js`) — end-to-end check
  of the A/B card against a real incognito window in headless Chromium
  (per-card scenarios over the shared `e2e_harness.js`).
- `node test_shipments.e2e.js` (also run by `npm run test:e2e`) — the
  Test Shipments card over an incognito tab, against a stub of its three
  endpoints: ＋ new on the folded card declares a shipment and sets its
  status as the incognito tab's user (never the regular profile's),
  reloads the tab and remembers the tracking number; Update then aims at
  it; a refused update is reported and nothing is remembered as changed.
- `node test_market.e2e.js` (also run by `npm run test:e2e`) — the Market
  Switcher over a real incognito window: a plain click must navigate the
  incognito tab, ⌘-click must open the new tab in the incognito window.
- `node test_auth_persist.e2e.js` (also run by `npm run test:e2e`) — the
  toolbar icon follows the Basic Auth scope switches, and the switches
  survive an extension update (`chrome.runtime.reload()`, same as ⟳).
- `node test_ua.e2e.js` (also run by `npm run test:e2e`) — page loads and
  fetches reach the server with `P5B0EU` appended to the real User-Agent.
- `node test_onboarding.e2e.js` (also run by `npm run test:e2e`) — the ⚙️
  Onboarding page switch, on an incognito tab: a fixture modelled on
  `/onboarding2/` (inline parse-time read, removed on leaving) sees the
  flag on every load while it's on, and never once it's off.
  `test_auth_persist.e2e.js` checks the registration is recreated after
  an update (Chrome clears it on every one).
- `node test_langkey.js` — the Langkey Finder's pure parts: the invisible
  tags a pick puts on translations, and typed-text matching.
- `node test_langkey_routes.js` — the pure part of the page tags: the
  file bns-web-member's build writes (`langkey-routes.json`), joined to
  the router's records.
- `node test_langkey_routes.e2e.js` (also run by `npm run test:e2e`) — the
  page tags and Page code, on a member centre in miniature with a real
  vue-router and a `langkey-routes.json` written by hand: the tags, the
  route in front, a build with no file, a file in a newer format. Whether
  the build writes the file right is tested in bns-web-member.
- `node test_langkey.e2e.js` (also run by `npm run test:e2e`) — the
  Langkey Finder over an incognito tab, on a fixture page running real
  Vue, vue-i18n and vue-router (test-only devDependencies at
  bns-web-member's majors): the card opens the panel on a pick, the list
  is exactly what the page rendered and follows a dialog and a route
  change, a pick tells three identical buttons apart, and closing leaves nothing behind.
- `node test_login_code.e2e.js` (also run by `npm run test:e2e`) — the
  login behind Localhost Accounts, over an incognito
  localhost tab, with staging's API and the Gmail API stubbed: an account
  without a password turns the popup into the code screen, which is
  still there after closing and reopening; a refused code keeps waiting
  and the right one signs localhost in; with the Gmail switch on the
  code is read, not typed; a kept login is reused without a code, and
  one the server no longer takes mails a new one; a password logs in
  without a code, and a refused password says why.
- `npm run test:accounts` with `BNS_TEST_EMAIL` and `BNS_TEST_PASSWORD`
  set to a `bns_customer` staging account (`node test_accounts.e2e.js`;
  kept out of `test:e2e` because it hits real staging) — Localhost
  Accounts over an incognito localhost tab.
- `node test_wpe_login.e2e.js` (also run by `npm run test:e2e`) — the
  WP Editor batch's logins, with the markets' API and Google stubbed: a
  login the server dropped is made again, two markets share one Google
  sign-in, and a sign-in for another address, a closed window, a market
  that refuses the token and a newly created account are each reported.
- `npm run test:wp-editor` with `BNS_TEST_EDITOR_EMAIL` set
  (`node test_wp_editor.e2e.js`; kept out of `test:e2e`
  because it hits real staging as your editor account: it prints a
  Google sign-in link to open in your own browser and asks for the
  address it lands on, or takes `BNS_TEST_GOOGLE_TOKEN`) — the WP
  Editor card is locked over an incognito staging tab; a batch logs in as
  the editor on the selected markets (hk and tw, with the one token) and opens one grouped
  editor tab per page (hk twice, none for a deselected market); a second run doesn't log
  in again (login cookies unchanged); a path that exists nowhere reports
  "no page"; with the source tab closed mid-batch the editors still open.

The browser tests use the repo's Playwright dev dependency: needs
Node ≥ 22, setup once with `npm install && npx playwright install chromium`.

## Debug

`chrome://extensions` → this card → **service worker** link: the console
logs `INJECTED` / `excluded` for every matched request. If an API only
fails while the icon shows the green dot, toggle OFF to confirm, then
check the log.
(This log only works for unpacked extensions.)

The same console says why **Login codes from Gmail** hasn't found a
code, in lines starting `[login code]`: how many new emails to the
account Gmail has, how many hold a 6-digit code and how many of those
the server refused — or Google's own error. Counts only, never a subject
or a code.

## Icons

Sources are `icon.svg` (plain), `icon-dot.svg` (auth ON — green dot,
transparent moat mask keeps it clear of the mark) and `icon-grey.svg`
(tab out of scope); regenerate PNGs with:

```sh
rsvg-convert -w 128 -h 128 icon.svg -o icon-128.png
rsvg-convert -w 128 -h 128 icon-dot.svg -o icon-dot-128.png
rsvg-convert -w 128 -h 128 icon-grey.svg -o icon-grey-128.png
```

## Sharing

Point colleagues at the `#bns-dev-extension` Slack channel — **Install**
above is the whole flow, and **Update** keeps them current. The CI zip
never contains `_metadata/` (it is untracked); if you hand over a zip by
hand instead, exclude it — Chrome creates that folder itself and refuses to
load an unpacked extension that contains one.
