# Changelog

Release notes for the Slack post. Written for teammates using the popup,
not for developers: say what changed between releases and where to find it,
not how the commits got there. The release workflow posts the section
matching `manifest.json`'s `version` and refuses to release without one.

## 1.17

- **⚙️ Settings menu** in the header, for settings that apply to the whole popup rather than one site.
- **Event Console moved** from its card into ⚙️. Same on/off switch; your setting is kept.
- **Cloudflare bypass** (new, off by default): turn it on in ⚙️ if bot checks block you on BNS sites. It adds a bypass token to your browser's User-Agent on BNS domains.
- **Onboarding page** (new, off by default): switch it on in ⚙️ and every BNS page load sets `show_onboarding_page` in localStorage, so you can open the post-signup onboarding page (/onboarding or /onboarding2) as often as you like instead of being sent home. Normally only a fresh signup gets that. It applies from the next page load; turn it off when you're done.
- **Localhost Accounts** (new, hidden): signs your local MCR dev server into a staging test account you've saved in the card, against the staging region you pick. To show it, tap the version number in the header 7 times, then switch on **Localhost Accounts card** in ⚙️.

- **WP Editor** (new, hidden): on a staging or production page, opens the WordPress editor for that page on every market you pick, as one group of tabs next to yours (hk opens twice, zh-HK and English). Save the shared editor account in the card once (kept unencrypted in your Chrome profile, like Localhost Accounts); each run logs in as it on the markets where you aren't already, replacing whoever you were logged in as there. Markets without the page are listed as "no page", failed logins with the server's message. Nothing is saved until you click Update in a tab. To show it, tap the version number in the header 7 times, then switch on **WP Editor card** in ⚙️. This is why the update asks for the new tab groups permission.

### Fixes

- Build detection now works on markets with a language prefix in the path (e.g. test-hk `/en/…`), which used to show "(not found)".
- The popup no longer opens scrolled past the header when several cards are expanded.
- Dark theme no longer shows a white scrollbar strip.
