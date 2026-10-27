# BNS DevTools extension

Chrome MV3, no build step, no framework — plain HTML/CSS/JS only.
Run `node test_rules.js` after any edit to `rules.json`.
Format with `npx prettier --write .` (default config; `.prettierignore`
excludes Chrome's `_metadata/`) before committing.

## Popup design — fixed, do not redesign

Decided 2026-07 after prototyping three layouts; "tool modules" won because
new features slot in without redesign.

- `popup.html` is a dark panel: header (logo, "BNS DevTools", ON/OFF pill),
  then **one collapsible `<details class="module">` card per tool**, each
  with its own toggle in the `<summary>` row and a one-line monospace
  status summary. (Exception, user-requested 2026-07: the local_rand_0to9
  card has no status line — an ⓘ `title` tooltip after the title
  instead.) Cards remember their expand/collapse state via
  `chrome.storage.local` `openCards`; the `open` attribute is only the
  first-run default.
- Adding a feature = adding a card that copies the Basic Auth card's
  markup and reuses the existing CSS custom properties in `popup.html`
  (`--orange #f97316` accent, `#16181f` background). Wire logic in
  `popup.js`, remember MV3 CSP forbids inline scripts/handlers.
- Do not introduce tabs, frameworks, a build step, or new styling systems.
