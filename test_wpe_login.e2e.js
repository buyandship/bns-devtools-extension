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
//      editors open, both logins kept.
//   4. the sign-in is for another Google address: every login fails with
//      whose it was, and the token is posted to no market.
//   5. the sign-in window is closed unanswered: every login fails saying
//      so, after one window, not one per market.
//   6. one market refuses the token: it fails, the other opens.
//   7. one market had no such account and Google's login made one: the
//      report says so.
//
// Loads real staging URLs (any response will do — only the tabs matter).
// Setup once: npm install && npx playwright install chromium
// Usage: node test_wpe_login.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");

const TW = "test-tw.buynship.com";
const SG = "test-sg.buynship.com";
const BASIC = require("./rules.json").find((r) => r.id === 4).action
  .requestHeaders[0].value;
const cookieValue = (token) =>
  encodeURIComponent(`ed|9999999999|${token}|hmac`);

runIncognitoTest(async ({ ext, worker, sleep }) => {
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
  // a market. t_google: "wrong" (another address signs in) or "closed" (the
  // window is closed unanswered). t_blind: hosts that show no editor to
  // anyone; t_refuse: hosts that refuse the token; t_new: hosts where the
  // login made a new account
  const stub = async () =>
    (await worker()).evaluate(
      ({ HOSTS, live }) => {
        // one at a time: the markets log in at once
        let counting = Promise.resolve();
        const count = (key) =>
          (counting = counting.then(async () =>
            chrome.storage.session.set({
              [key]: ((await chrome.storage.session.get(key))[key] ?? 0) + 1,
            }),
          ));
        globalThis.realCreate ??= chrome.windows.create.bind(chrome.windows);
        chrome.windows.create = async (opts) => {
          if (!String(opts.url).startsWith("https://accounts.google.com/"))
            return globalThis.realCreate(opts);
          await count("t_windows");
          const { t_google } = await chrome.storage.session.get("t_google");
          if (t_google === "closed") {
            const win = await globalThis.realCreate({
              ...opts,
              url: "about:blank",
            });
            setTimeout(() => chrome.windows.remove(win.id), 600);
            return win;
          }
          const back = new URL(opts.url).searchParams.get("redirect_uri");
          return globalThis.realCreate({
            ...opts,
            url: `${back}#access_token=${t_google === "wrong" ? "theirs" : "mine"}&token_type=Bearer`,
          });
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
          } = await chrome.storage.session.get([
            "t_blind",
            "t_refuse",
            "t_new",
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
          if (path === "/sessions") {
            await count("t_posts");
            const body = JSON.parse(opts.body);
            if (
              body.provider !== "google" ||
              body.token !== "mine" ||
              t_refuse.includes(host)
            )
              return json(401, { message: "Unauthorized" });
            await chrome.cookies.set({
              ...cookie,
              value: live,
              secure: true,
              httpOnly: true,
            });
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
      { HOSTS: [TW, SG], live: cookieValue("live") },
    );
  // the batch message the card's button sends; resolves its results by
  // market, e.g. { tw: { post: "1" }, sg: { error: "…" } }
  const run = async (markets) => {
    await stub();
    await ext.evaluate(
      async ({ markets, tabId, winId, BASIC }) => {
        const { wpeAccount: account } =
          await chrome.storage.local.get("wpeAccount");
        window.batchDone = false;
        window.batch = chrome.runtime.sendMessage({
          editOnMarkets: {
            env: "staging",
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
      { markets, tabId, winId, BASIC },
    );
    for (let i = 0; i < 120; i++) {
      await sleep(250);
      if (await ext.evaluate(() => window.batchDone)) break;
    }
    const reply = await ext.evaluate(() =>
      window.batchDone ? window.batch : null,
    );
    return Object.fromEntries(
      (reply?.result?.results ?? []).map(({ market, ...rest }) => [
        market,
        rest,
      ]),
    );
  };
  const server = (state) =>
    ext.evaluate(async (state) => {
      await chrome.storage.session.remove([
        "t_google",
        "t_blind",
        "t_refuse",
        "t_new",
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
  show("no editor there", blind, afterBlind);

  // 3.
  await loggedOut();
  await server({});
  const both = await run(["tw", "sg"]);
  const afterBoth = await counts();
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

  const checks = {
    "a login the server dropped is made again, and the editor opens":
      dropped.tw?.post === "1" &&
      afterDropped.windows === 1 &&
      afterDropped.posts === 1,
    "a market that shows no editor to a fresh login is reported, once":
      blind.tw?.error === "not logged in" &&
      afterBlind.windows === 1 &&
      afterBlind.posts === 1,
    "two markets share one Google sign-in, and both logins are kept":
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
  };
  for (const [name, ok] of Object.entries(checks))
    console.log(`${ok ? "✓" : "✗"} ${name}`);
  return Object.values(checks).every(Boolean);
});
