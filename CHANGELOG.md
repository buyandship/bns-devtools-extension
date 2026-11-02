# Changelog

Release notes for the Slack post. Written for teammates using the popup,
not for developers: say what changed between releases and where to find it,
not how the commits got there. The release workflow posts the section
matching `manifest.json`'s `version` and refuses to release without one.

## 1.17

- **⚙️ Settings menu** in the header, for settings that apply to the whole popup rather than one site.
- **Event Console moved** from its card into ⚙️. Same on/off switch; your setting is kept.
- **Cloudflare bypass** (new, off by default): turn it on in ⚙️ if bot checks block you on BNS sites. It adds a bypass token to your browser's User-Agent on BNS domains.
- **Localhost Accounts** (new, hidden): signs your local MCR dev server into a staging test account you've saved in the card, against the staging region you pick. To show it, tap the version number in the header 7 times, then switch on **Localhost Accounts card** in ⚙️.

### Fixes

- Build detection now works on markets with a language prefix in the path (e.g. test-hk `/en/…`), which used to show "(not found)".
- The popup no longer opens scrolled past the header when several cards are expanded.
- Dark theme no longer shows a white scrollbar strip.
