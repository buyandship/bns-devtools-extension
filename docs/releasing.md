# Releasing

Distribution is Load unpacked (decided 2026-09 over the Web Store: fee +
review for a dozen users) from a zip that `.github/workflows/release.yml`
posts to the `#bns-dev-extension` Slack channel (chosen 2026-10 so
teammates need no repo access). It runs on any push to `main` touching
`manifest.json` or `CHANGELOG.md` and posts when that `version` has no
`v<version>` tag yet — so releasing = bumping `version`, and an untagged
version goes out with the next edit to either file even without a bump.
Every bump needs a `## <version>` section in `CHANGELOG.md` (the workflow
fails without one, or with one over 2900 bytes — Slack's section cap;
pushing the section retries) — that section is the
Slack post. Write it from the
diff since the last `v*` tag, not from commit subjects (dropped 2026-11:
they narrated intermediate steps like a card added then renamed, and
missed moves existing users notice): what changed for a teammate opening
the popup, where to find it (every step — e.g. an optional card needs
its ⚙️ tick), and
fixes in user terms. Leave out anything behind developer options (user
call 2026-11-19): only those who unlock them should find it, and the post
would point everyone at it. Commit it with the bump.

Before the bump, run `npm run test:e2e`, or smoke-test tab-affecting
features by hand in an incognito window (extension allowed in incognito):
CI runs no browser tests, and a feature that misses the incognito tab
fails silently.

## Web Store package

A domain-private Chrome Web Store listing is being prepared (2026-12). Until
it is accepted the 2026-09 call above stands and Slack is where teammates
install from. `npm run store-zip` writes `bns-devtools-store-v<version>.zip`
from `HEAD` (needs `jq`), which differs from the Slack zip where the store
requires it:

- `manifest.json` at the zip's root: the store refuses one inside a folder.
- No `key`: developers report the store refuses an upload carrying one. It
  assigns its own ID, so a store install is a different extension from the
  unpacked one — settings don't carry over, and the unpacked copy has to be
  removed or both run.
- No `declarativeNetRequestFeedback`: it only feeds the `onRuleMatchedDebug`
  trace in `bg.js`, which packed installs don't have, and the review
  rejects a permission nothing uses.
- No `.md` files: the README's install steps are Load unpacked.

`npm run promo` writes the listing's images to `promo/out/`: the
screenshot `bns-devtools-store.png` (the store takes 1280×800 or 640×400
and nothing else) and the small promo tile `bns-devtools-tile.png`
(440×280). The store icon is `icon-128.png`. Publish it restricted to the domain, never Unlisted: the
package holds the staging Basic Auth credential and the Cloudflare bypass
token.
