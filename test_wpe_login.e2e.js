// E2E check for the WP Editor batch's logins (bg.js editOnMarkets /
// editorLogin / googleToken). No editor account, no Google and no staging
// API: bg.js's fetch is stubbed as test-tw's and test-sg's API and page —
// a "server" that takes one login cookie only, the one its own login sets —
// and as Google's userinfo; Google's sign-in window opens for real, already
// sent back to the market with a token in its address.
//   1. the jar holds a login cookie that names the editor and hasn't
//      expired, but the server has dropped that login: the page shows no
//      editor, so the market is logged in for real — one Google sign-in —
//      and its editor opens.
//   2. the server shows no editor even to a fresh login (the account isn't
//      one on that market): "not logged in", once — no login loop, no
//      second sign-in.
//   3. two markets logged in nowhere: one sign-in window for both, both
//      editors open, both logins kept — and a production login found kept
//      is kept no longer: only staging's are.
//   4. the sign-in is for another Google address: every login fails with
//      whose it was, and the token is posted to no market.
//   5. the sign-in window is closed unanswered: every login fails saying
//      so, after one window, not one per market.
//   6. one market refuses the token: it fails, the other opens.
//   7. one market had no such account and Google's login made one: the
//      report says so.
//   8. neither market lists a Google login in its settings (as ae and in):
//      no window, each logs in with its own emailed code, the second mailed
//      only once the first has logged in, and both editors open.
//   9. one market without Google beside one with it, the sign-in window
//      slow to answer: the code is mailed and waited for only once the
//      window is gone — never both up — and both editors open.
//  10. a production market, with a login kept for it that the server would
//      take: it isn't tried — the market is signed in afresh — and none is
//      kept afterwards. The market shows no editor, so no tab opens on
//      production; its sign-in window lands on a blocked address.
//  11. after every one of those, no sign-in window is left for Ctrl+Shift+T
//      to bring back, token in its address — read with the `sessions`
//      permission, which only this test's copy of the extension has.
//
// Loads real staging URLs (any response will do — only the tabs matter).
// Setup once: npm install && npx playwright install chromium
// Usage: node test_wpe_login.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");

const TW = "test-tw.buynship.com";
const SG = "test-sg.buynship.com";
const PROD = "www.buyandship.com.tw"; // tw's production storefront
// the code each market mails
const CODES = { [TW]: "111111", [SG]: "222222" };
const BASIC = require("./rules.json").find((r) => r.id === 4).action
  .requestHeaders[0].value;
const cookieValue = (token) =>
  encodeURIComponent(`ed|9999999999|${token}|hmac`);

// named, not inline: the options after it would indent every line of it
const scenario = async ({ ext, worker, sleep, SITE }) => {
  // tw already "logged in" as the editor, as far as the jar can tell
  await ext.evaluate(
    async ({ TW, value }) => {
      await chrome.storage.local.set({
        wpeAccount: { email: "e@x", usernames: { [TW]: "ed" } },
      });
      await chrome.cookies.set({
        url: `https://${TW}/`,
        name: "wordpress_logged_in_e2e",
        value,
        secure: true,
      });
    },
    { TW, value: cookieValue("dropped") },
  );
  const { winId, tabId } = await ext.evaluate(async (url) => {
    const win = await chrome.windows.create({ url, focused: true });
    return { winId: win.id, tabId: win.tabs[0].id };
  }, `https://${TW}/terms/`);

  // right before each run: Chrome restarts an idle worker, stub and all —
  // so what the "server" and "Google" remember lives in storage.session and
  // the jar. t_windows / t_posts: sign-in windows opened / tokens posted to
  // a market. t_google: "wrong" (another address signs in), "closed" (the
  // window is closed unanswered) or "slow" (it answers after 1.5s).
  // t_blind: hosts that show no editor to anyone; t_refuse: hosts that
  // refuse the token; t_new: hosts where the login made a new account;
  // t_nogoogle: hosts with no Google login, which take CODES' code
  const stub = async () =>
    (await worker()).evaluate(
      ({ HOSTS, live, CODES }) => {
        // one at a time: the markets log in at once
        let counting = Promise.resolve();
        const count = (key) =>
          (counting = counting.then(async () =>
            chrome.storage.session.set({
              [key]: ((await chrome.storage.session.get(key))[key] ?? 0) + 1,
            }),
          ));
        // t_events, in order: "mail <host>" (a code asked for), "login
        // <host>" (a code's login made), and "overlap" — a sign-in window
        // and a code wait up at once
        const note = (event) =>
          (counting = counting.then(async () =>
            chrome.storage.session.set({
              t_events: [
                ...((await chrome.storage.session.get("t_events")).t_events ??
                  []),
                event,
              ],
            }),
          ));
        globalThis.signWin = null;
        globalThis.realCreate ??= chrome.windows.create.bind(chrome.windows);
        chrome.windows.create = async (opts) => {
          if (!String(opts.url).startsWith("https://accounts.google.com/"))
            return globalThis.realCreate(opts);
          // the sign-in window, from the moment it is asked for
          globalThis.signWin = "opening";
          await count("t_windows");
          const { t_google, loginWait } = await chrome.storage.session.get([
            "t_google",
            "loginWait",
          ]);
          if (loginWait) await note("overlap");
          const back = new URL(opts.url).searchParams.get("redirect_uri");
          const answer = `${back}#access_token=${t_google === "wrong" ? "theirs" : "mine"}&token_type=Bearer`;
          if (t_google === "slow") {
            const win = await globalThis.realCreate({
              ...opts,
              url: "about:blank",
            });
            globalThis.signWin = win.id;
            setTimeout(
              () => chrome.tabs.update(win.tabs[0].id, { url: answer }),
              1500,
            );
            return win;
          }
          if (t_google === "closed") {
            const win = await globalThis.realCreate({
              ...opts,
              url: "about:blank",
            });
            setTimeout(() => chrome.windows.remove(win.id), 600);
            return win;
          }
          const win = await globalThis.realCreate({ ...opts, url: answer });
          globalThis.signWin = win.id;
          return win;
        };

        globalThis.realFetch ??= fetch;
        const json = (status, body) =>
          new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        globalThis.fetch = async (url, opts = {}) => {
          url = String(url);
          if (url.startsWith("https://www.googleapis.com/oauth2/v3/userinfo"))
            return json(200, {
              email:
                opts.headers.Authorization === "Bearer mine"
                  ? "E@x"
                  : "other@x",
            });
          const { host, pathname } = new URL(url);
          if (!HOSTS.includes(host)) return globalThis.realFetch(url, opts);
          const {
            t_blind = [],
            t_refuse = [],
            t_new = [],
            t_nogoogle = [],
            t_google,
          } = await chrome.storage.session.get([
            "t_blind",
            "t_refuse",
            "t_new",
            "t_nogoogle",
            "t_google",
          ]);
          const cookie = {
            url: `https://${host}/`,
            name: "wordpress_logged_in_e2e",
          };
          const loggedIn = (await chrome.cookies.get(cookie))?.value === live;
          if (url.includes("?format=json"))
            return new Response(
              loggedIn && !t_blind.includes(host)
                ? `<div id="wpadminbar"><ul><li id='wp-admin-bar-edit'><a class='ab-item' href='https://${host}/wp-admin/post.php?post=1&#038;action=edit'>Edit Page</a></li></ul></div>`
                : "<html>",
            );
          const path = pathname.replace("/api", "");
          const google = !t_nogoogle.includes(host);
          if (path === "/settings") {
            // with a slow sign-in window, the market without Google hears
            // of it once that window is surely up
            if (!google && t_google === "slow")
              await new Promise((r) => setTimeout(r, 400));
            return json(200, {
              data: {
                member_auth: {
                  otp_login: "yes",
                  ...(google && {
                    social_login: { google: { type: "oauth2" } },
                  }),
                },
              },
            });
          }
          if (path === "/users/request-email-otp") {
            if (
              globalThis.signWin === "opening" ||
              (globalThis.signWin &&
                (await chrome.windows.get(globalThis.signWin).then(
                  () => true,
                  () => false,
                )))
            )
              await note("overlap");
            await note(`mail ${host}`);
            return json(200, {});
          }
          // each market's own code, and no other's
          if (path === "/users/email-otp")
            return JSON.parse(opts.body).otp === CODES[host]
              ? json(200, { data: { token: "coded" } })
              : json(422, { message: "wrong code" });
          if (path === "/sessions") {
            await count("t_posts");
            const body = JSON.parse(opts.body);
            // a market without Google login takes the code's token only
            if (
              (google
                ? body.provider !== "google" || body.token !== "mine"
                : body.provider !== "email-otp" || body.token !== "coded") ||
              t_refuse.includes(host)
            )
              return json(401, {
                message: google
                  ? "Unauthorized"
                  : "Authentication failed from login provider.",
              });
            await chrome.cookies.set({
              ...cookie,
              value: live,
              secure: true,
              httpOnly: true,
            });
            if (!google) await note(`login ${host}`);
            return json(200, {
              data: {
                user_token: "u",
                ...(t_new.includes(host) && { new_account: "yes" }),
              },
            });
          }
          if (path === "/users/me")
            return loggedIn
              ? json(200, { data: { user_id: "ed" } })
              : json(401, {});
          return json(404, {});
        };
      },
      { HOSTS: [TW, SG, PROD], live: cookieValue("live"), CODES },
    );
  // the batch message the card's button sends; resolves its results by
  // market, e.g. { tw: { post: "1" }, sg: { error: "…" } }
  // codes: host → the code typed on the code screen when that host's login
  // waits for one. `waits` is what that screen was told, in turn, and
  // `events` the stub's t_events, both of the last run
  // `end` is how bg.js said the last run ended (its jobEnd text), and how
  // many popups were open a second later: every run starts with none, so
  // one there is one bg.js brought back
  const waits = [];
  let events = [];
  let end = {};
  const popupCount = () =>
    ext.evaluate(() => chrome.extension.getViews({ type: "popup" }).length);
  const run = async (markets, codes, env = "staging") => {
    await stub();
    waits.length = 0;
    await ext.evaluate(async () => {
      await chrome.storage.session.remove(["t_events", "jobEnd"]);
      for (const view of chrome.extension.getViews({ type: "popup" }))
        view.close();
    });
    await ext.evaluate(
      async ({ markets, tabId, winId, BASIC, env }) => {
        const { wpeAccount: account } =
          await chrome.storage.local.get("wpeAccount");
        window.batchDone = false;
        window.batch = chrome.runtime.sendMessage({
          editOnMarkets: {
            env,
            markets,
            path: "/terms/",
            account,
            basic: BASIC,
            tabId,
            windowId: winId,
          },
        });
        window.batch.then(() => (window.batchDone = true));
      },
      { markets, tabId, winId, BASIC, env },
    );
    for (let i = 0; i < 120; i++) {
      await sleep(250);
      if (await ext.evaluate(() => window.batchDone)) break;
      if (!codes) continue;
      const wait = await ext.evaluate(
        async () => (await chrome.storage.session.get("loginWait")).loginWait,
      );
      if (!wait || waits.at(-1)?.host === wait.host) continue;
      // the code screen, brought back for it: nothing here opened a popup
      let popup = false;
      for (let j = 0; j < 12 && !popup; j++) {
        popup = (await popupCount()) > 0;
        if (!popup) await sleep(250);
      }
      waits.push({ host: wait.host, card: wait.card, popup });
      await ext.evaluate(
        (loginCode) => chrome.runtime.sendMessage({ loginCode }),
        codes[wait.host],
      );
    }
    events = await ext.evaluate(
      async () => (await chrome.storage.session.get("t_events")).t_events ?? [],
    );
    const reply = await ext.evaluate(() =>
      window.batchDone ? window.batch : null,
    );
    // written after the reply, and the popup opened after that
    let jobEnd;
    for (let i = 0; i < 20 && !jobEnd; i++) {
      await sleep(250);
      jobEnd = await ext.evaluate(
        async () => (await chrome.storage.session.get("jobEnd")).jobEnd,
      );
    }
    await sleep(1000);
    end = { text: jobEnd?.text, popups: await popupCount() };
    reopenable.push(await closedWithToken());
    return Object.fromEntries(
      (reply?.result?.results ?? []).map(({ market, ...rest }) => [
        market,
        rest,
      ]),
    );
  };
  // 11. The closed tabs and windows Chrome would reopen at an address with
  // a token in it, after each run: at the end only, a later sign-in's
  // cleanup of the same address would cover for an earlier one's miss.
  // CONTROL is a tab of the test's own, closed first — a list without it
  // is one the test couldn't read, not one with no sign-in window in it.
  const CONTROL = `${SITE}#access_token=control`;
  const reopenable = [];
  const closedWithToken = () =>
    ext.evaluate(async (CONTROL) => {
      const tab = await chrome.tabs.create({ url: CONTROL, active: false });
      for (let i = 0; i < 100; i++) {
        if ((await chrome.tabs.get(tab.id)).status === "complete") break;
        await new Promise((r) => setTimeout(r, 50));
      }
      await chrome.tabs.remove(tab.id);
      return (
        (await chrome.sessions.getRecentlyClosed())
          .flatMap((s) => s.window?.tabs ?? [s.tab])
          .map((t) => t.url)
          // no url: a tab on a host the extension can't read
          .filter((url) => url?.includes("access_token"))
      );
    }, CONTROL);
  const server = (state) =>
    ext.evaluate(async (state) => {
      await chrome.storage.session.remove([
        "t_google",
        "t_blind",
        "t_refuse",
        "t_new",
        "t_nogoogle",
      ]);
      await chrome.storage.session.set(state);
    }, state);
  const counts = () =>
    ext.evaluate(async () => {
      const { t_windows = 0, t_posts = 0 } = await chrome.storage.session.get([
        "t_windows",
        "t_posts",
      ]);
      return { windows: t_windows, posts: t_posts };
    });
  // both markets logged in nowhere, nothing kept
  const loggedOut = () =>
    ext.evaluate(
      async (hosts) => {
        await chrome.storage.local.remove("sessions");
        for (const host of hosts)
          await chrome.cookies.remove({
            url: `https://${host}/`,
            name: "wordpress_logged_in_e2e",
          });
      },
      [TW, SG],
    );
  const kept = () =>
    ext.evaluate(async () =>
      Object.keys(
        (await chrome.storage.local.get("sessions")).sessions?.["e@x"] ?? {},
      ).sort(),
    );
  const show = (name, results, n) =>
    console.log(`${name}:`, JSON.stringify(results), JSON.stringify(n));

  // 1.
  const dropped = await run(["tw"]);
  const afterDropped = await counts();
  show("a dropped login", dropped, afterDropped);

  // 2.
  await server({ t_blind: [TW] });
  const blind = await run(["tw"]);
  const afterBlind = await counts();
  const endBlind = end;
  show("no editor there", blind, afterBlind);

  // 3.
  await loggedOut();
  await server({});
  await ext.evaluate(
    (PROD) => chrome.storage.local.set({ sessions: { "e@x": { [PROD]: [] } } }),
    PROD,
  );
  const both = await run(["tw", "sg"]);
  const afterBoth = await counts();
  const endBoth = end;
  const keptBoth = await kept();
  show("two markets", both, afterBoth);

  // 4.
  await loggedOut();
  await server({ t_google: "wrong" });
  const wrong = await run(["tw", "sg"]);
  const afterWrong = await counts();
  show("another address", wrong, afterWrong);

  // 5.
  await server({ t_google: "closed" });
  const closed = await run(["tw", "sg"]);
  const afterClosed = await counts();
  const endClosed = end;
  console.log("ended:", JSON.stringify({ endBlind, endBoth, endClosed }));
  show("window closed", closed, afterClosed);

  // 6.
  await server({ t_refuse: [SG] });
  const refused = await run(["tw", "sg"]);
  show("one market refuses", refused, await counts());

  // 7.
  await loggedOut();
  await server({ t_new: [SG], t_blind: [SG] });
  const created = await run(["tw", "sg"]);
  show("a new account", created, await counts());

  // 8.
  await loggedOut();
  await server({ t_nogoogle: [TW, SG] });
  const windowsBefore = (await counts()).windows;
  const coded = await run(["tw", "sg"], CODES);
  const codedWindows = (await counts()).windows - windowsBefore;
  const codedWaits = [...waits];
  const codedEvents = events.join();
  show("no Google login", coded, events);

  // 9.
  await loggedOut();
  await server({ t_nogoogle: [SG], t_google: "slow" });
  const mixed = await run(["tw", "sg"], CODES);
  const mixedWindows = (await counts()).windows - windowsBefore - codedWindows;
  const mixedWaits = waits.map((w) => w.host).join();
  const mixedEvents = events.join();
  show("one market without Google", mixed, events);

  // 10.
  await server({ t_blind: [PROD] });
  await ext.evaluate(
    ({ PROD, value }) =>
      chrome.storage.local.set({
        sessions: {
          "e@x": {
            [PROD]: [
              {
                name: "wordpress_logged_in_e2e",
                value,
                path: "/",
                secure: true,
                httpOnly: true,
                hostOnly: true,
              },
            ],
          },
        },
      }),
    { PROD, value: cookieValue("live") },
  );
  const beforeProd = await counts();
  const prod = await run(["tw"], undefined, "production");
  const afterProd = await counts();
  const keptProd = await kept();
  show("production", prod, afterProd);

  console.log("closed with a token, after each run:", reopenable);

  const checks = {
    "no run leaves a sign-in window that can be reopened": reopenable.every(
      (urls) => urls.length > 0 && urls.every((url) => url === CONTROL),
    ),
    "a login the server dropped is made again, and the editor opens":
      dropped.tw?.post === "1" &&
      afterDropped.windows === 1 &&
      afterDropped.posts === 1,
    "a market that shows no editor to a fresh login is reported, once":
      blind.tw?.error === "not logged in" &&
      afterBlind.windows === 1 &&
      afterBlind.posts === 1,
    "two markets share one Google sign-in, and both logins are kept, no production one":
      both.tw?.post === "1" &&
      both.sg?.post === "1" &&
      afterBoth.windows === 2 &&
      afterBoth.posts === 3 &&
      keptBoth.join() === [SG, TW].join(),
    "a sign-in for another address fails every login, posting no token":
      [wrong.tw, wrong.sg].every(
        (r) =>
          r?.error === "login failed: signed in to Google as other@x, not e@x",
      ) &&
      afterWrong.windows === 3 &&
      afterWrong.posts === 3,
    "a sign-in window closed unanswered fails every login, after one window":
      [closed.tw, closed.sg].every(
        (r) =>
          r?.error === "login failed: the Google sign-in window was closed",
      ) &&
      afterClosed.windows === 4 &&
      afterClosed.posts === 3,
    "a market that refuses the token fails alone":
      refused.tw?.post === "1" &&
      refused.sg?.error === "login failed: Unauthorized",
    "a market where the login made a new account says so":
      created.tw?.post === "1" &&
      created.sg?.error ===
        "no editor account here: Google sign-in created a customer account",
    "a batch that worked says so, and brings no popup back":
      endBoth.text === "✓ WP Editor: 2 opened" && endBoth.popups === 0,
    "a market with no editor is said, and is no reason to bring the popup back":
      endBlind.text === "⚠ WP Editor: 0 opened, 1 not (not logged in)" &&
      endBlind.popups === 0,
    "logins that failed bring the popup back, with the reason said once":
      endClosed.text ===
        "⚠ WP Editor: 0 opened, 2 not (login failed: the Google sign-in window was closed)" &&
      endClosed.popups === 1,
    "a code waited for with no popup open brings the code screen back":
      codedWaits[0]?.popup === true,
    "markets with no Google login take a code each, in turn, and no window":
      coded.tw?.post === "1" &&
      coded.sg?.post === "1" &&
      codedWindows === 0 &&
      codedWaits.length === 2 &&
      codedWaits.every((w) => w.card === "WP Editor"),
    "…the second market's code mailed only once the first has logged in": [
      [TW, SG],
      [SG, TW],
    ].some(
      ([a, b]) =>
        codedEvents ===
        [`mail ${a}`, `login ${a}`, `mail ${b}`, `login ${b}`].join(),
    ),
    "one market without Google: its code and the others' window, never both up":
      mixed.tw?.post === "1" &&
      mixed.sg?.post === "1" &&
      mixedWindows === 1 &&
      mixedWaits === SG &&
      mixedEvents === [`mail ${SG}`, `login ${SG}`].join(),
    "a production market signs in afresh past a kept login, and keeps none":
      prod.tw?.error === "not logged in" &&
      afterProd.windows - beforeProd.windows === 1 &&
      afterProd.posts - beforeProd.posts === 1 &&
      !keptProd.includes(PROD),
  };
  for (const [name, ok] of Object.entries(checks))
    console.log(`${ok ? "✓" : "✗"} ${name}`);
  return Object.values(checks).every(Boolean);
};
runIncognitoTest(scenario, { permissions: ["sessions"] });
