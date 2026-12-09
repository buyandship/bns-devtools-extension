# BNS DevTools extension

Chrome MV3, no build step, no framework — plain HTML/CSS/JS only; MV3 CSP
forbids inline scripts/handlers. Do not introduce tabs, frameworks, a build
step, or new styling systems.

`npm run check` (Prettier, quick-lint-js, the tests that need no browser)
runs in the pre-commit hook and in CI; `npx prettier --write .` fixes
formatting, and a global one script shares with another goes in
`quick-lint-js.config`. `npm run test:e2e` is the browser suite: run it
after changing what the popup, a card or `bg.js` does (Node ≥ 22; setup
once with `npm install && npx playwright install chromium`).

The popup always runs in the regular profile, even when opened over an
incognito window (spanning mode). Any `chrome.*` call whose default target
is "the current context" therefore hits the wrong thing on incognito tabs —
resolve the target from the active tab instead (e.g. `chrome.cookies` needs
the tab's `storeId` via `getAllCookieStores`; see `initAb` in `popup.js`).
The failure mode is silent there, so every tab-affecting feature gets an
incognito check: `e2e_harness.js` (`runIncognitoTest`) drives the real
popup over a real incognito window in headless Chrome. A new card adds a
`test_<tool>.e2e.js` scenario against it — `test_incognito_ab.e2e.js` (the
A/B card) is the pattern to copy — and its name to `test:e2e` in
`package.json`.

The manifest `key` pins the extension ID; keep it.

## Read before editing

The popup's design is fixed. Each doc records what was chosen, what was
tried and dropped, and what to leave out. A new decision goes in the doc
for its area.

- `popup.html` or `popup.js` → `docs/design/popup.md` (layout, cards,
  locked cards, controls, theme tokens).
- The ⚙️ menu (`initSettings`), an optional or developer-options card, or
  anything the menu switches — the Event Console (`event-console.js`), the
  Cloudflare bypass (`ua_rules.json`, `restoreRulesets`, `host_permissions`
  in `manifest.json`), the Onboarding flag (`onboarding.js`,
  `syncOnboarding`) → `docs/design/settings-menu.md`.
- Localhost Accounts (`switchAccount` / `regionSettings` in `bg.js`,
  `SESSION_COOKIE`, the `bns_dev_settings` cookie), and the login both
  login cards share — kept session, password, Google or emailed code
  (`storefrontLogin` / `emailedCode` in `bg.js`,
  `test_login_code.e2e.js`) → `docs/design/localhost-accounts.md`. Its
  code screen (`initCode` in `popup.js`), how a login ended (`initEnded`
  there, `jobEnded` in `bg.js`) and the popup brought back (`showPopup`
  in `bg.js`) → `docs/design/popup.md`.
- WP Editor (`editOnMarkets` and `wpe*` in `bg.js`, `popup.js`,
  `site-scope.js`), and the Google sign-in window it shares with
  Localhost Accounts (`googleToken` / `GOOGLE_CLIENT` / `LANDING_RULE` in
  `bg.js`, `test_wpe_login.e2e.js`) → `docs/design/wp-editor.md`.
- Langkey Finder (`langkey*.js`, `toggleLangkey` / `langkeyCommand` in
  `bg.js`, `isMcrPath`, the `test_langkey*` files) →
  `docs/design/langkey-finder.md`.
- Test Shipments (`initShipments` in `popup.js`, `inTab` / `shipmentJob`
  in `bg.js`, `shipment*` / `SHIPMENT_*` in `site-scope.js`,
  `test_shipments.e2e.js`) → `docs/design/test-shipments.md`.
- Staging Version (`initStagingVersion` in `popup.js`, `setStagingVersion` /
  `batchLogins` in `bg.js`, `VERSION_SETTINGS` / `buildVersion` /
  `customize*` in `site-scope.js`, `test_staging_version.e2e.js`) →
  `docs/design/staging-version.md`.
- `version` in `manifest.json`, `CHANGELOG.md`, or
  `.github/workflows/release.yml` → `docs/releasing.md`: a push to `main`
  touching either of the first two posts any untagged version to Slack.

## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/` (gitignored). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), recorded as `Status:` lines. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. Design decisions live in `docs/design/` (list above) and terms in `GLOSSARY.md`; `docs/adr/` comes later, when `/domain-modeling` first writes one. See `docs/agents/domain.md`.
