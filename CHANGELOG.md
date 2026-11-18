# Changelog

Release notes for the Slack post. Written for teammates using the popup,
not for developers: say what changed between releases and where to find it,
not how the commits got there. The release workflow posts the section
matching `manifest.json`'s `version` and refuses to release without one.

## 1.18

- **Test Shipments** (new card): on staging or localhost, **＋ new** makes a test shipment on the account you're logged in as, already at the status and weight you chose (e.g. ready to consolidate). Its Update tab moves an existing one by tracking number. To show it, open ⚙️ and tick **Test Shipments** under Optional cards.
- **Langkey Finder** (new card): finds the i18n key behind any text on a member-centre (MCR) page. It works on MCR pages (`…/account/v2020/…` on localhost, staging or production). To show it, open ⚙️ and tick **Langkey Finder** under Optional cards; the shortcut works only while it is ticked.
- **Open** in the card's row (no need to unfold the card), or the shortcut, opens a panel on the page ready to pick: click a text and its key is copied. It tells identical texts apart, e.g. the six different keys that all read "Cancel". Esc, or typing in the search box, drops the pick. The panel stays on the page while you use it.
- **When the tip says "matched by text"**, the keys are guesses: that text was translated before the panel opened (a toast, the shipment tab labels) or isn't a translation at all (text from the API), so you get every message that reads the same, and hovering one boxes the text you picked. Without that line, the key is the text's own.
- **The shortcut** has no key until you set one: unfold the card and **Set in Chrome ↗** opens Chrome's page for it.
- **Type the text you see**, or part of a key. A placeholder matches whatever was put in it: "Hi Angus" finds `Hi {firstName}`.
- **On this page** lists the keys rendered right now. Keys in something hidden, such as a closed dialog, are listed last and marked "hidden". Hover a key to see where it is on the page; click it to copy.
- **The pages a key is on** are tagged under it: the page you are on in orange, the others as links. `shared` is code every page loads, like the menus; a `?` is a guess, for a key the app builds while running. Hover a tag to see what it means.
- **Page code** (new tab) lists every key the page you are on can show, including what isn't rendered yet, such as an error message.
- Tags and Page code come from a page list that MCR's own build now writes, so they appear on a site once it runs a build that has it. On an older build, or a localhost dev server, the panel works without them.
- Drag the panel by its header. Close it with × or the shortcut; Esc only cancels a pick.
- It reads the page's own translations, so there is no key list to update and it always matches the build you are looking at. Text translated before the panel opened and not since isn't listed.
- **It replaces the standalone Langkey Finder extension, so remove that one.** Not carried over: `/path` search (open the page and use Page code), and the language dropdown (a page only loads its own language; switch market to see another).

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
