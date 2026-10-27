# BNS Basic Auth

Chrome extension that injects the BNS test-env Basic Auth gate header
(`Authorization: Basic …`) on `localhost` and the staging domains, so you
never retype the credentials. Clicking the toolbar button opens a panel —
one card per tool (just Basic Auth for now), each with its own toggle.
The Basic Auth card also has per-scope switches (`localhost` /
`test-*.buynship.com`) and shows the excluded paths. Icon mirrors the
master toggle: orange logo = ON, gray logo with slash = OFF.

Staging hosts are matched by pattern — `test-<anything>.buynship.com` —
so a new staging market is covered automatically. One matching gotcha:
browse dev servers via `localhost`, not `127.0.0.1` — IP URLs get no
injection.

## Install

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. **Load unpacked** → select this folder
4. Pin "BNS Basic Auth" via the puzzle-piece toolbar menu

## Configure

Everything lives in `rules.json`:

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

## Debug

`chrome://extensions` → this card → **service worker** link: the console
logs `INJECTED` / `excluded` for every matched request. If an API only
fails while the icon is orange, toggle OFF to confirm, then check the log.
(This log only works for unpacked extensions.)

## Icons

Sources are `icon.svg` / `icon-off.svg`; regenerate PNGs with:

```sh
rsvg-convert -w 128 -h 128 icon.svg -o icon-128.png
rsvg-convert -w 128 -h 128 icon-off.svg -o icon-off-128.png
```

## Sharing

Copy or zip this folder **excluding `_metadata/`** — Chrome creates that
folder itself and refuses to load an unpacked extension that contains one.
