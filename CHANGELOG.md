# Changelog

Release notes for the Slack post. Written for teammates using the popup,
not for developers: say what changed between releases and where to find it,
not how the commits got there. The release workflow posts the section
matching `manifest.json`'s `version` and refuses to release without one.

## 1.18

- **Staging's login changed, and the two login cards follow it.** Staging and production now take a password only from `bns_customer` accounts; every other account logs in with Google or a 6-digit code sent to its email. This affects **Localhost Accounts** and **WP Editor** (⚙️ → Optional cards).
- **The code screen**: when a login needs a code, the popup turns into one field and the toolbar icon shows "code". Get the code from your mail, reopen the popup and type or paste it; it is sent at the sixth digit. It waits 3 minutes. The popup says how the login ended, and reopens itself when a login fails or needs a code.
- **Logins are kept**: once an account has logged in on a market, later clicks sign in at once for about a month.
- **Localhost Accounts**: add an account by email. Tick "it has a password (bns_customer)" only for a `bns_customer` account, and "it signs in with Google" for your own company address: no code, just Google's small window. ⚡ signs in at once, `G` opens Google's window first, ✉ mails a code first. A saved account that isn't `bns_customer` now fails with a hint: add it again without the password.
- **WP Editor**: it saves the email of your own editor account, no password, and signs in with Google. One small window covers every market you aren't logged in on: pick that account the first time, after that it closes itself.
- **AE and IN** have no Google login: there both cards ask for the emailed code instead.
- **Langkey Finder** (new card): finds the i18n key behind any text on a member-centre (MCR) page (`…/account/v2020/…` on localhost, staging or production). To show it, tick **Langkey Finder** under ⚙️ → Optional cards. **It replaces the standalone Langkey Finder extension, so remove that one.**
- **Open** in the card's row, or a shortcut (unfold the card → **Set in Chrome ↗**), opens a panel on the page ready to pick: click a text and its key is copied. Esc drops the pick; drag the panel by its header, close it with ×.
- **A dashed box and "no key seen making this text"** mean the keys listed are guesses, each marked `?`: the text was translated before the panel opened, or isn't a translation at all. Otherwise the key is the text's own.
- **Search** by the text you see or part of a key; a placeholder matches whatever was put in it ("Hi Angus" finds `Hi {firstName}`).
- **On this page** lists the keys rendered now (hidden ones last); hover a key to see where it is. **Page code** lists every key the page can show, including what isn't rendered yet.
- **Page tags** under a key say which pages it is on (`shared` is code every page loads, `?` a guess). Tags and Page code appear once a site's build has MCR's page list; older builds and localhost dev servers work without them.
- Not carried over from the old extension: `/path` search (use Page code) and the language dropdown (switch market instead).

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
