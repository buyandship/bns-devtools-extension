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
