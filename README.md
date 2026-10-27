# BNS DevTools

Chrome extension with dev tools for the BNS web repos. Clicking the
toolbar button opens a panel — one card per tool, each with its own
toggle (the Market Switcher, an action rather than a state, has none):

- **Basic Auth** — injects the test-env Basic Auth gate header
  (`Authorization: Basic …`) on `localhost` and the staging domains, so
  you never retype the credentials. Per-scope switches (`localhost` /
  `test-*.buynship.com`) plus the excluded paths. The toolbar icon
  mirrors this card's toggle: green dot on the logo = ON, plain logo =
  OFF. On tabs the extension can't touch at all (non-BNS sites,
  `chrome://` pages) the whole icon greys out instead — same meaning as
  the popup's "not a BNS site — extension inactive" line.
- **Event Console** — logs `event_tracking` CustomEvents (the GA
  tracking events the web repos dispatch via `createCustomEvent`) to the
  page console. Each event is one collapsed group line —
  `[BNS event_tracking] #n <name> · /route {detail preview}` —
  glanceable without expanding; click it for the full payload as JSON
  (kept as a string, so it stays readable after navigating away) and the
  dispatch call stack.
  Works on `localhost`, `*.buynship.com` and the production
  storefronts (`*.buyandship.today` etc. — full list under Configure);
  toggling takes effect on already-open tabs without a reload (content
  script `event-console.js`, gated by `chrome.storage.local`).
- **local_rand_0to9_force** — one-tap 0–9 row that sets the `local_rand_0to9_force`
  override cookie (the storefronts — revamp2024/2023/2019, bns-web-member —
  read it as the experiment bucket ahead of the real `local_rand_0to9`, which
  keeps the server-assigned `X-Rand-Group` value) on the active
  `localhost`/`buynship.com`/production-storefront tab, then
  reloads it. Toggle OFF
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
  card and applied to open tabs live: a bottom-center pill (default)
  or a dimmed bottom-left corner tab that stays clear of cookie
  banners and chat widgets. Shows on the `test-*.buynship.com` staging
  hosts and the production storefronts (incl. `*.buynship.vn` and the
  regional `mo`/`au`/`uk`/`ae`/`global.buynship.com`) —
  deliberately not `localhost` (a dev server has no deployed build)
  nor other `buynship.com` hosts. Click the badge to hide it for that site in
  that tab — the hide survives reloads and navigation
  (`sessionStorage`) and ends when the tab closes; flip the card's
  toggle off and on to bring it back in open storefront tabs.
  Toggling takes effect on open tabs without a reload
  (content script `build-version.js`, gated by `chrome.storage.local`,
  ON by default).
- **Market Switcher** — opens the current path on another market or
  environment: `test-<market>.buynship.com` for staging, the storefront
  domain for production (14 markets; the table is `MARKETS` in
  `site-scope.js`). Pick the environment, then click a market; ⌘/Ctrl-click
  opens a background tab instead. The orange chip is where the tab is
  _now_ and only shows while the segment is on the tab's own environment.
  A plain click navigates the tab and closes the popup, since the other
  cards captured the old host when it opened. The path is carried
  verbatim (hk's `/en`
  prefix has no twin elsewhere). Greyed out on non-BNS tabs. No toggle —
  it's an action, not a state.

Staging hosts are matched by pattern — `test-<anything>.buynship.com` —
so a new staging market is covered automatically. One matching gotcha:
browse dev servers via `localhost`, not `127.0.0.1` — IP URLs get no
injection.

## Install

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. **Load unpacked** → select this folder
4. Pin "BNS DevTools" via the puzzle-piece toolbar menu

## Configure

Page scopes — each tool defines its own, in its own file (the
differences are deliberate; Basic Auth is intentionally narrower):

- **Basic Auth** → `rules.json` (`regexFilter` per rule) —
  `localhost` + `test-*.buynship.com` only
- **Event Console** → `manifest.json` (`content_scripts.matches`) —
  `localhost` + all `*.buynship.com` / `*.buynship.vn` + the production
  storefronts (`*.buyandship.today` / `.cn` / `.com.tw` / `.com.my` /
  `.com.sg` / `.ph` / `.in` / `.co.jp`)
- **Build Version** → `test-*.buynship.com` + the regional
  `mo`/`au`/`uk`/`ae`/`global.buynship.com` + `*.buynship.vn` + the
  production storefronts. Two layers: the `manifest.json`
  `content_scripts` entry injects on everything Event Console covers
  except `localhost`, minus `/wp-admin` paths (`exclude_matches`) —
  match patterns can't express `test-*.` — and `badgeCovers` in
  `site-scope.js` draws the buynship.com line at runtime (`popup.js`
  locks the card from the same predicate)
- **local_rand_0to9_force** → `manifest.json` (`host_permissions`) —
  `popup.js` (`siteReady`) matches the active tab's host against that
  list via `site-scope.js` (`hostInScope`), so there is no separate list
  to sync. Deliberately not `chrome.permissions.contains()`: the
  `activeTab` grant would make that claim every current tab is covered.
- **Market Switcher** → `site-scope.js` (`MARKETS`: code, flag,
  production host; staging is always `test-<code>.buynship.com`).
  `test_site_scope.js` checks every row against `host_permissions`, the
  badge scope and the staging auth rule.

Everything else (the Basic Auth rules themselves) lives in `rules.json`:

- **Rules 1 & 4** — the injection, one rule per scope (1 = localhost,
  4 = `test-*.buynship.com`) so the popup can toggle each scope
  individually via `updateStaticRules` (persists across restarts).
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

- `node test_rules.js` — validates `rules.json` after any edit.
- `node test_site_scope.js` — checks `site-scope.js` host matching against
  `manifest.json` `host_permissions` and the `rules.json` `regexFilter`s.
- `node test_event_console.js` — end-to-end check of the Event Console in
  headless Chromium (replays the web repos' `document.dispatchEvent`
  pattern).
- `node test_build_version.js` — end-to-end check of the Build Version
  badge in headless Chromium (fixture served on a storefront URL via
  route interception).
- `npm run test:e2e` (`node test_incognito_ab.e2e.js`) — end-to-end check
  of the A/B card against a real incognito window in headless Chromium
  (per-card scenarios over the shared `e2e_harness.js`).
- `node test_market.e2e.js` (also run by `npm run test:e2e`) — the Market
  Switcher over a real incognito window: a plain click must navigate the
  incognito tab, ⌘-click must open the new tab in the incognito window.

The browser tests use the repo's Playwright dev dependency: needs
Node ≥ 22, setup once with `npm install && npx playwright install chromium`.

## Debug

`chrome://extensions` → this card → **service worker** link: the console
logs `INJECTED` / `excluded` for every matched request. If an API only
fails while the icon shows the green dot, toggle OFF to confirm, then
check the log.
(This log only works for unpacked extensions.)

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

Copy or zip this folder **excluding `_metadata/`** — Chrome creates that
folder itself and refuses to load an unpacked extension that contains one.
