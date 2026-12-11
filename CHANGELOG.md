# Changelog

Release notes for the Slack post. Written for teammates using the popup,
not for developers: say what changed between releases and where to find it,
not how the commits got there. The release workflow posts the section
matching `manifest.json`'s `version` and refuses to release without one.

## 1.19

### 🔍 New card: Langkey Finder

Finds the i18n key behind any text on a member-centre page (`…/account/v2020/…`). Turn it on in ⚙️ → Optional cards. **It replaces the standalone Langkey Finder extension, so remove that one.**

- **Pick:** click **Open** (or set a shortcut: unfold the card → **Set in Chrome ↗**), then click any text; its key is copied. Esc cancels.
- **Search** by the text you see or part of a key ("Hi Angus" finds `Hi {firstName}`).
- **Browse:** _On this page_ lists the keys rendered now; _Page code_ lists every key the page can show. _Page code_ appears only where the site's build carries its page list; without it the rest still works.
- **Guesses are marked `?`:** the text was translated before the panel opened, or isn't a translation at all.
- Not carried over: `/path` search (use _Page code_) and the language dropdown (switch market instead).

## 1.18

### 🔑 Logging in: Google or an emailed code

Staging and production now take a password only from `bns_customer` accounts; every other account signs in with Google or a 6-digit code sent to its email. Both login cards follow: **Localhost Accounts** and **WP Editor** (⚙️ → Optional cards).

- **Do this:** a saved account that isn't `bns_customer` now fails with a hint. Add it again without the password.
- **Localhost Accounts:** add an account by email. Tick _it has a password_ only for `bns_customer`, _it signs in with Google_ for your company address. ⚡ signs in, `G` opens Google first, ✉ mails a code first.
- **WP Editor:** saves your own editor email, no password. One small Google window covers every market; pick your account the first time, after that it closes itself.
- **Emailed code:** the popup becomes one code field and the toolbar icon shows "code". Reopen the popup and paste the code within 3 minutes; it sends at the sixth digit. AE and IN have no Google login, so they always use the code.
- **Kept for a month:** after one login on a market, later clicks sign in at once.

## 1.17

- **⚙️ Settings menu** in the header, for settings that apply to the whole popup rather than one site.
- **Event Console moved** from its card into ⚙️. Same on/off switch; your setting is kept.
- **Cloudflare bypass** (new, off by default): turn it on in ⚙️ if bot checks block you on BNS sites. It adds a bypass token to your browser's User-Agent on BNS domains.
- **Onboarding page** (new, off by default): switch it on in ⚙️ and every BNS page load sets `show_onboarding_page` in localStorage, so you can open the post-signup onboarding page (/onboarding or /onboarding2) as often as you like instead of being sent home. Normally only a fresh signup gets that. It applies from the next page load; turn it off when you're done.
- **Localhost Accounts** (new, hidden): signs your local MCR dev server into a staging test account you've saved in the card, against the staging region you pick. A switch reloads every open tab of that dev server, so none is left showing the previous account. To show it, open ⚙️ and tick **Localhost Accounts** under Optional cards.
- **WP Editor** (new, hidden): on a staging or production page, opens the WordPress editor for that page on every market you tick, as one group of background tabs next to yours (hk opens twice, zh-HK and English). Save the shared editor account in the card once (kept unencrypted in your Chrome profile); each run logs in as it on the markets where you aren't already, replacing whoever you were logged in as there. The card then lists what happened per market, e.g. "no page" where the page doesn't exist; the list stays on that tab until it navigates or reloads. Nothing is saved until you click Update in a tab. To show it, open ⚙️ and tick **WP Editor** under Optional cards.
- **Tools that don't apply to the current site shrink to one line** saying where they do work (e.g. "localhost only"), instead of a full greyed-out card.
- **ⓘ explanations** now open as a readable bubble half a second after you hover the ⓘ (or reach it with Tab).

### Fixes

- Market Switcher: switching from an hk English page (`/en/…`) to another market no longer keeps `/en` in the address, which opened a 404 there. Switching hk between staging and production still keeps you on the English page.
- Build detection now works on markets with a language prefix in the path (e.g. test-hk `/en/…`), which used to show "(not found)".
- The popup no longer opens scrolled past the header when several cards are expanded.
- Dark theme no longer shows a white scrollbar strip.
