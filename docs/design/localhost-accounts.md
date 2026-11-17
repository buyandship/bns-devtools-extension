# Localhost Accounts card

Localhost only, added 2026-10; named Test Accounts until 2026-11 — renamed
so it reads as an MCR-localhost convenience. An action card: no toggle,
absent from `renderHero()` (`popup.md`).

It logs in fresh via `POST /api/sessions` on every click rather
than saving sessions, so accounts never go stale, and restores the
profile's own staging cookies afterwards (the login must pass through
the jar — `fetch` hides `Set-Cookie`). The whole switch (login, localhost
cookies, reload) runs in `bg.js` `switchAccount`, because the popup dies
on blur and would cut it off mid-way, and `bg.js` queues switches across
popups — two overlapping logins snapshot and restore each other's
session (reproduced 2026-10). The session cookie pattern is
`SESSION_COOKIE` in `site-scope.js`, shared by `bg.js` and `popup.js`.

It writes one
`bns_dev_settings` cookie (URI-encoded JSON keyed like MCR's
`window.BUYANDSHIP.settings`): the region's `current_country` /
`current_language` / `current_country2` / `root_url` / `base_url` from
its public `/api/settings` (`regionSettings` in `bg.js`), plus the
account's `user_id` / `user_*_name` from `/api/users/me`. bns-web-member
merges it over its stage settings (`getDevSettings`) and its
`vite.config.ts` proxy routes by `current_country`. Keep it under the
4 KB cookie cap — `global`'s `countries` list is dropped for that.

Its e2e test hits real staging (`npm run test:accounts` with
`BNS_TEST_EMAIL` / `BNS_TEST_PASSWORD`, kept out of `test:e2e`).
