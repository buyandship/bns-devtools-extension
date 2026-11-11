// E2E check for the Localhost Accounts card on an INCOGNITO localhost tab,
// against REAL staging: a card click has bg.js log in on
// test-<region>.buynship.com (landing in the regular profile's jar — the
// extension runs there) and copy the session into the incognito tab's jar,
// never the regular localhost jar, and put the profile's own staging login
// back as it was. Then proves the copied cookies are a live session whose
// id and names, and the region's own settings, reached the bns_dev_settings
// cookie, that sign-out keeps only the region there,
// that two overlapping switches are queued rather than corrupting the
// restore, and that a request that never answers ends at bg.js's deadline
// (the real 20s) with the staging jar restored, instead of hanging the
// queue.
//
// Needs a staging test account (not in the default test:e2e chain):
//   BNS_TEST_EMAIL=… BNS_TEST_PASSWORD=… [BNS_TEST_REGION=hk] \
//     node test_accounts.e2e.js [extension-dir]
// Exit 0 = pass, 1 = bug present, 2 = harness error (incl. missing env).
const { runIncognitoTest } = require("./e2e_harness");

const { BNS_TEST_EMAIL: EMAIL, BNS_TEST_PASSWORD: PASSWORD } = process.env;
const REGION = process.env.BNS_TEST_REGION ?? "hk";
const SESSION = /^wordpress_logged_in_/;
// the staging gate header, as rule 4 (test-* scope) injects it
const BASIC = require("./rules.json").find((r) => r.id === 4).action
  .requestHeaders[0].value;
// tokens minted for the previous account — the switch must drop them
const STALE = ["tokenBuyforyou_TWSIJELK", "tokenProductSharing_TWSIJELK"];

if (!EMAIL || !PASSWORD) {
  console.error("HARNESS ERROR: set BNS_TEST_EMAIL and BNS_TEST_PASSWORD");
  process.exit(2);
}

runIncognitoTest(async ({ ext, sitePage, win, openPopup, worker, sleep }) => {
  await ext.evaluate(
    (accounts) => chrome.storage.local.set({ accounts }),
    [{ email: EMAIL, password: PASSWORD }],
  );
  await sitePage.evaluate(
    (names) => names.forEach((n) => (document.cookie = `${n}=old; path=/`)),
    STALE,
  );
  // the profile's "own" staging login: the login overwrites this cookie, so
  // the restore must bring the old value back (and drop the new session)
  const STAGING = `https://test-${REGION}.buynship.com/`;
  await ext.evaluate(
    (url) =>
      chrome.cookies.set({
        url,
        name: "_bns_logged_in",
        value: "previous",
        secure: true,
      }),
    STAGING,
  );

  const jars = () =>
    ext.evaluate(async (winId) => {
      const [tab] = await chrome.tabs.query({ windowId: winId });
      const stores = await chrome.cookies.getAllCookieStores();
      const incog = stores.find((s) => s.tabIds.includes(tab.id)).id;
      const get = (storeId) =>
        chrome.cookies.getAll({ domain: "localhost", storeId });
      return { incognito: await get(incog), regular: await get("0") };
    }, win.id);
  const summary = (popup) =>
    popup.evaluate(`document.querySelector('#acct-summary').textContent`);
  const waitSummary = async (popup, want) => {
    for (let i = 0; i < 40; i++) {
      const s = await summary(popup);
      if (s.startsWith(want)) return s;
      await sleep(250);
    }
    const why = await popup.evaluate(
      `document.querySelector('#acct-msg').textContent`,
    );
    throw new Error(`summary never became "${want}…" — ${why}`);
  };

  const popup = await openPopup();
  await waitSummary(popup, "signed out");
  // pick the region first (signed out over there), then the account
  await popup.evaluate(
    `const r = document.querySelector('#acct-region');
     r.value = "${REGION}";
     r.dispatchEvent(new Event("change"));`,
  );
  await waitSummary(popup, `signed out · ${REGION}`);
  await popup.evaluate(`document.querySelector('#acct-list .use').click()`);
  const signedIn = await waitSummary(popup, EMAIL);
  console.log("status line after sign-in:", JSON.stringify(signedIn));

  const after = await jars();
  const named = (jar, n) => jar.find((c) => c.name === n)?.value;
  const session = after.incognito.filter((c) => SESSION.test(c.name));
  console.log(
    "incognito localhost jar:",
    after.incognito.map((c) => c.name).join(", "),
  );
  console.log(
    "regular localhost jar:",
    after.regular.map((c) => c.name).join(", ") || "(empty)",
  );

  const stagingJar = await ext.evaluate(
    (url) => chrome.cookies.getAll({ url }),
    STAGING,
  );
  console.log(
    "regular staging jar after sign-in:",
    stagingJar
      .filter((c) => /^(_bns_logged_in|wordpress_)/.test(c.name))
      .map((c) =>
        c.name === "_bns_logged_in" ? `${c.name}=${c.value}` : c.name,
      )
      .join(", ") || "(no session cookies)",
  );

  // the copied cookies must be a working session on that region
  const me = await fetch(`https://test-${REGION}.buynship.com/api/users/me`, {
    headers: {
      Authorization: BASIC,
      Accept: "application/json",
      Cookie: after.incognito.map((c) => `${c.name}=${c.value}`).join("; "),
    },
  });
  // a response without data must FAIL (exit 1), not throw (exit 2)
  const meData = (me.ok ? (await me.json()).data : null) ?? {};
  // bns_dev_settings is URI-encoded JSON keyed like MCR's settings; a
  // missing name is stored as ""
  const devSettings = (jar) => {
    try {
      return JSON.parse(decodeURIComponent(named(jar, "bns_dev_settings")));
    } catch {
      return {};
    }
  };
  const dev = devSettings(after.incognito);
  const IDENTITY = ["user_id", "first_name", "last_name", "full_name"];
  const devKey = (k) => (k === "user_id" ? k : `user_${k}`);
  const identityMatches = IDENTITY.every(
    (k) => dev[devKey(k)] === (meData[k] ?? ""),
  );
  // the region's own settings, so MCR behaves as that site
  const regionMatches =
    dev.current_country === REGION &&
    dev.current_country2?.id === REGION &&
    !!dev.current_language &&
    dev.root_url === `https://test-${REGION}.buynship.com`;
  console.log(
    "/api/users/me with the copied cookies:",
    me.status,
    meData.email,
    JSON.stringify(Object.fromEntries(IDENTITY.map((k) => [k, meData[k]]))),
    "· bns_dev_settings:",
    JSON.stringify(dev),
  );

  await popup.evaluate(`document.querySelector('#acct-out').click()`);
  await waitSummary(popup, `signed out · ${REGION}`);
  const out = await jars();
  console.log(
    "after sign-out:",
    out.incognito.map((c) => c.name).join(", ") || "(empty)",
  );

  // Two overlapping switches, as from two popup openings: the second is
  // fired the moment the first's session lands in the staging jar, i.e.
  // before its restore. bg.js must queue them — unqueued, the second
  // snapshots the first's test session as the profile's own and restores
  // it for good. Sent from an extension page with no popup open, so it also
  // shows bg.js finishes the localhost side by itself.
  const overlap = await ext.evaluate(
    async ({ winId, region, account, basic }) => {
      const [tab] = await chrome.tabs.query({ windowId: winId });
      const storeId = (await chrome.cookies.getAllCookieStores()).find((s) =>
        s.tabIds.includes(tab.id),
      ).id;
      const req = { account, region, basic, storeId, tabId: tab.id };
      const url = `https://test-${region}.buynship.com/`;
      const first = chrome.runtime.sendMessage({ switchAccount: req });
      // whether the second really lands mid-way through the first: a slow
      // staging (poll timeout) or a restore faster than the first poll
      // would let the check pass without any overlap
      let overlapped = false;
      for (let i = 0; i < 400 && !overlapped; i++) {
        const jar = await chrome.cookies.getAll({ url });
        overlapped = jar.some((c) => c.name.startsWith("wordpress_logged_in_"));
        if (!overlapped) await new Promise((r) => setTimeout(r, 5));
      }
      const second = chrome.runtime.sendMessage({ switchAccount: req });
      const replies = await Promise.all([first, second]);
      return {
        overlapped,
        replies,
        staging: await chrome.cookies.getAll({ url }),
        local: await chrome.cookies.getAll({ domain: "localhost", storeId }),
      };
    },
    {
      winId: win.id,
      region: REGION,
      account: { email: EMAIL, password: PASSWORD },
      basic: BASIC,
    },
  );
  // no overlap = the check proved nothing: a setup problem (exit 2), not a
  // pass and not "bug present"
  if (!overlap.overlapped)
    throw new Error(
      "overlap check: the first switch's session never showed up in the staging jar within 2s — the second switch didn't overlap it",
    );
  console.log(
    "overlapping switches:",
    JSON.stringify(overlap.replies),
    "· staging _bns_logged_in:",
    named(overlap.staging, "_bns_logged_in"),
    "· localhost account:",
    named(overlap.local, "bns_dev_account"),
  );

  // A stalled request: /api/users/me never answers — the one asked after
  // the login has landed in the staging jar, so the restore is at stake.
  // bg.js's fetch is swapped inside the service worker for one that hangs
  // on that URL but honors its signal, as a real fetch does. The switch
  // must end at bg.js's own deadline (nothing is shortened: ~20s) with the
  // staging jar restored and localhost as it was, and the queue must then
  // take the next switch. Without a deadline it never ends (40s cap here).
  await (
    await worker()
  ).evaluate(() => {
    const real = fetch;
    globalThis.fetch = (url, opts) =>
      String(url).endsWith("/api/users/me")
        ? new Promise((_, reject) =>
            opts?.signal?.addEventListener("abort", () =>
              reject(opts.signal.reason),
            ),
          )
        : real(url, opts);
    globalThis.unstubFetch = () => (globalThis.fetch = real);
  });
  const stalled = await ext.evaluate(
    async ({ winId, region, account, basic }) => {
      const [tab] = await chrome.tabs.query({ windowId: winId });
      const storeId = (await chrome.cookies.getAllCookieStores()).find((s) =>
        s.tabIds.includes(tab.id),
      ).id;
      const req = { account, region, basic, storeId, tabId: tab.id };
      const url = `https://test-${region}.buynship.com/`;
      const capped = (reply) =>
        Promise.race([
          reply,
          new Promise((r) =>
            setTimeout(() => r({ error: "no reply in 40s" }), 40_000),
          ),
        ]);
      const localJar = async () =>
        (await chrome.cookies.getAll({ domain: "localhost", storeId }))
          .map((c) => `${c.name}=${c.value}`)
          .sort()
          .join("; ");
      const before = await localJar();
      const pending = chrome.runtime.sendMessage({ switchAccount: req });
      // the stall only tests the restore once the login is in the jar
      let landed = false;
      for (let i = 0; i < 400 && !landed; i++) {
        const jar = await chrome.cookies.getAll({ url });
        landed = jar.some((c) => c.name.startsWith("wordpress_logged_in_"));
        if (!landed) await new Promise((r) => setTimeout(r, 5));
      }
      // timed from the landing, i.e. the stalled request alone: the login
      // before it takes however long staging takes
      const landedAt = Date.now();
      const reply = await capped(pending);
      const seconds = Math.round((Date.now() - landedAt) / 1000);
      const staging = await chrome.cookies.getAll({ url });
      const localUnchanged = (await localJar()) === before;
      return { landed, reply, seconds, staging, localUnchanged, req };
    },
    {
      winId: win.id,
      region: REGION,
      account: { email: EMAIL, password: PASSWORD },
      basic: BASIC,
    },
  );
  if (!stalled.landed)
    throw new Error(
      "stall check: the login never showed up in the staging jar within 2s — the stalled request didn't put the restore at stake",
    );
  // ?.: the stub is already gone if Chrome restarted the worker meanwhile
  await (await worker()).evaluate(() => globalThis.unstubFetch?.());
  const next = await ext.evaluate(
    (req) =>
      Promise.race([
        chrome.runtime.sendMessage({ switchAccount: req }),
        new Promise((r) =>
          setTimeout(() => r({ error: "no reply in 40s" }), 40_000),
        ),
      ]),
    stalled.req,
  );
  console.log(
    "stalled /api/users/me:",
    JSON.stringify(stalled.reply),
    `after ${stalled.seconds}s · staging _bns_logged_in:`,
    named(stalled.staging, "_bns_logged_in"),
    "· localhost unchanged:",
    stalled.localUnchanged,
    "· next switch:",
    JSON.stringify(next),
  );

  return (
    /timed out/.test(stalled.reply?.error) && // ended at the deadline
    stalled.seconds < 30 && // …which is under Chrome's 30s fetch limit
    named(stalled.staging, "_bns_logged_in") === "previous" && // …restored
    !stalled.staging.some((c) => SESSION.test(c.name)) &&
    stalled.localUnchanged && // a failed switch leaves localhost as it was
    next?.ok === true && // the queue isn't stuck behind it
    session.length > 0 && // session copied into the incognito jar
    !after.regular.some((c) => SESSION.test(c.name)) && // …not the regular one
    regionMatches &&
    named(after.incognito, "bns_dev_account") === EMAIL &&
    STALE.every((n) => named(after.incognito, n) === undefined) && // dropped
    !!meData.user_id &&
    identityMatches && // the account's id and all three names
    named(stagingJar, "_bns_logged_in") === "previous" && // staging restored
    !stagingJar.some((c) => SESSION.test(c.name)) && // …new session not left
    meData.email?.toLowerCase() === EMAIL.toLowerCase() && // live session
    overlap.replies.every((r) => r?.ok) &&
    named(overlap.staging, "_bns_logged_in") === "previous" && // queued
    !overlap.staging.some((c) => SESSION.test(c.name)) &&
    named(overlap.local, "bns_dev_account") === EMAIL && // bg.js did localhost
    !out.incognito.some(
      (c) =>
        SESSION.test(c.name) ||
        (c.name.startsWith("bns_dev_") && c.name !== "bns_dev_settings"),
    ) &&
    devSettings(out.incognito).current_country === REGION && // keeps region
    devSettings(out.incognito).user_id === undefined // …but not the account
  );
});
