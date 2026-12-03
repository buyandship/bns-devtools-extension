// E2E check for the login behind Localhost Accounts (bg.js
// storefrontLogin) and the popup's code screen, in the real popup over a
// real incognito localhost tab. No staging: bg.js's fetch is stubbed to
// answer as test-hk's API and Google's userinfo, and its "login" drops a
// session cookie in the jar the way the real one does; Google's sign-in
// window opens for real, already sent back to the market with a token in
// its address (as test_wpe_login.e2e.js has it).
//   1. an account without a password: the click mails a code and the popup
//      becomes the code screen. Closed and reopened, it is still the code
//      screen. A refused code says so and keeps waiting; the right one signs
//      localhost in — in the reopened popup, which never sent the switch.
//      The screen offers "open Gmail ↗" and nothing that reads the mail.
//   2. the same account again: its kept session is reused, no code mailed.
//   3. an account with a password logs in with it: no code mailed.
//   4. a kept session the server no longer takes: a code is mailed again.
//   5. a password the server refuses fails with the reason, mails no code,
//      and leaves localhost as it was.
//   6. the server down (503) when a kept session is tried: the switch
//      fails, no code is mailed and the session is still kept.
//   7. a kept session the server no longer takes, and the code cancelled
//      in a popup reopened since: that popup says so, and the row is ✉.
//   8. the add form: ticking "it signs in with Google" clears and hides the
//      password, ticking the password one clears it; re-adding a saved
//      email that way replaces the account, which then carries the flag.
//   9. a Google account with no kept session shows G; its click opens one
//      sign-in window (in the regular profile, its landing page kept from
//      loading), mails no code and signs the incognito localhost in — with
//      the popup that was clicked closed, as the window closes it. The row
//      turns ⚡.
//  10. the same account again: the kept session, no window, no token.
//  11. the window answers for another address: the switch fails naming both
//      with a hint — in the popup bg.js brings back, the window having
//      closed the one clicked — no token is posted, localhost is unchanged.
//  12. the window is closed unanswered: the switch fails saying so, once,
//      in the popup brought back, and nothing is mailed.
//  13. the storefront reports a new account: the switch goes through and a
//      popup opened since shows the note, once.
//  14. the market lists no Google login in its settings (as ae and in):
//      a Google account's click opens no window, mails a code and takes it
//      on the code screen.
//  15. the popup closed before the code is asked for: bg.js brings the code
//      screen back. The code typed in a popup over another window's tab, as
//      over the mail: that popup says the login worked, in a strip; the
//      card over localhost shows the account and no strip.
//  16. a login cancelled over that other tab: the strip says why.
//  17. a switch sent by a content script, from inside the localhost page,
//      gets no answer: bg.js takes its jobs from the popup alone.
// The profile's own staging jar ends as it began: empty.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_login_code.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");

const HOST = "test-hk.buynship.com";
const OTP = "/users/request-email-otp";

runIncognitoTest(async ({ ext, openPopup, popupOpened, worker, sleep }) => {
  await ext.evaluate(() =>
    chrome.storage.local.set({
      showAccounts: true,
      accounts: [
        { email: "code@x" },
        { email: "pw@x", password: "right" },
        { email: "bad@x", password: "wrong" },
        { email: "g@x", google: true },
      ],
    }),
  );

  // right before each step: Chrome restarts an idle worker, stub and all —
  // so what the "server" and "Google" remember lives in storage.session
  // (t_log: every API call; t_dead: session cookies it no longer takes;
  // t_new: its Google login makes the account) and the jar
  const stub = async () =>
    (await worker()).evaluate(
      ({ HOST }) => {
        // Google's sign-in window (bg.js googleToken) opens for real,
        // already sent back to the market with a token in its address.
        // t_google: "wrong" (another address signs in) or "closed" (the
        // window is closed unanswered). t_windows counts them; t_window is
        // how the last one opened: in which profile, and with its landing
        // page kept from loading
        globalThis.realCreate ??= chrome.windows.create.bind(chrome.windows);
        chrome.windows.create = async (opts) => {
          if (!String(opts.url).startsWith("https://accounts.google.com/"))
            return globalThis.realCreate(opts);
          const { t_google, t_windows = 0 } = await chrome.storage.session.get([
            "t_google",
            "t_windows",
          ]);
          const back = new URL(opts.url).searchParams.get("redirect_uri");
          const { matchedRules } =
            await chrome.declarativeNetRequest.testMatchOutcome({
              url: back,
              type: "main_frame",
            });
          const win = await globalThis.realCreate({
            ...opts,
            url:
              t_google === "closed"
                ? "about:blank"
                : `${back}#access_token=${t_google === "wrong" ? "theirs" : "mine"}&token_type=Bearer`,
          });
          await chrome.storage.session.set({
            t_windows: t_windows + 1,
            t_window: {
              incognito: win.incognito,
              blocked: matchedRules.some((r) => r.rulesetId === "_session"),
            },
          });
          if (t_google === "closed")
            setTimeout(() => chrome.windows.remove(win.id), 600);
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
                  ? "G@x"
                  : "other@x",
            });
          if (!url.startsWith(`https://${HOST}/api/`))
            return globalThis.realFetch(url, opts);
          const path = new URL(url).pathname.replace("/api", "");
          const body = opts.body ? JSON.parse(opts.body) : {};
          const {
            t_log = [],
            t_dead = [],
            t_down,
            t_new,
            t_nogoogle,
          } = await chrome.storage.session.get([
            "t_log",
            "t_dead",
            "t_down",
            "t_new",
            "t_nogoogle",
          ]);
          await chrome.storage.session.set({
            t_log: [...t_log, `${path} ${body.email ?? ""}`.trim()],
          });
          const cookie = {
            url: `https://${HOST}/`,
            name: "wordpress_logged_in_e2e",
          };
          if (path === "/settings")
            return json(200, {
              data: {
                current_country: {
                  id: "hk",
                  url: `https://${HOST}`,
                  languages: {},
                },
                current_language: "zh",
                // as staging's markets list it — ae and in without Google
                member_auth: {
                  otp_login: "yes",
                  ...(!t_nogoogle && {
                    social_login: { google: { type: "oauth2" } },
                  }),
                },
              },
            });
          if (path === "/users/request-email-otp") return json(200, {});
          if (path === "/users/email-otp")
            return body.otp === "000000"
              ? json(422, { message: "wrong code" })
              : json(200, { data: { token: "t" } });
          if (path === "/sessions") {
            if (body.provider === "basic" && body.password !== "right")
              return json(401, { message: "Unauthorized" });
            // Google's token says who: g@x is the one address "mine" is for
            if (body.provider === "google" && body.token !== "mine")
              return json(401, { message: "Unauthorized" });
            await chrome.cookies.set({
              ...cookie,
              value: encodeURIComponent(
                `${body.provider === "google" ? "g@x" : body.email}|${Date.now()}`,
              ),
              secure: true,
              httpOnly: true,
            });
            return json(200, { data: t_new ? { new_account: "yes" } : {} });
          }
          if (path === "/users/me") {
            if (t_down) return json(503, {});
            const c = await chrome.cookies.get(cookie);
            return c && !t_dead.includes(c.value)
              ? json(200, {
                  data: { user_id: decodeURIComponent(c.value).split("|")[0] },
                })
              : json(401, {});
          }
          return json(404, {});
        };
      },
      { HOST },
    );
  const logged = (line) =>
    ext.evaluate(
      async (line) =>
        ((await chrome.storage.session.get("t_log")).t_log ?? []).filter(
          (l) => l === line,
        ).length,
      line,
    );
  const mailed = (email) => logged(`${OTP} ${email}`);

  const look = (popup) =>
    popup.evaluate(`({
      coding: document.body.classList.contains('coding'),
      email: document.querySelector('#code-email').textContent,
      wrong: document.querySelector('#code-in').classList.contains('wrong'),
      says: document.querySelector('#code-msg').textContent,
      gmailRow: document.querySelector('#menu').textContent.includes('Gmail'),
      summary: document.querySelector('#acct-summary').textContent,
      msg: document.querySelector('#acct-msg').textContent,
      err: document.querySelector('#acct-msg').classList.contains('err'),
      end: document.querySelector('#end-strip').hidden ? '' : document.querySelector('#end-strip').textContent,
      endErr: document.querySelector('#end-strip').classList.contains('err'),
      rows: [...document.querySelectorAll('#acct-list .use')].map((b) => b.textContent),
    })`);
  // the popup once `want` holds of what it shows, or as it is after 15s
  const until = async (popup, want) => {
    let seen;
    for (let i = 0; i < 60; i++) {
      seen = await look(popup);
      if (want(seen)) break;
      await sleep(250);
    }
    return seen;
  };
  const open = async () => {
    const popup = await openPopup();
    await until(popup, (s) => s.summary);
    return popup;
  };
  const reopen = async (popup) => {
    await popup.evaluate("window.close()").catch(() => {});
    await sleep(500);
    return open();
  };
  const click = (popup, email) =>
    popup.evaluate(
      `[...document.querySelectorAll('#acct-list .use')].find((b) => b.textContent.includes(${JSON.stringify(email)})).click()`,
    );
  const type = (popup, code) =>
    popup.evaluate(`(() => {
      const input = document.querySelector('#code-in');
      input.value = ${JSON.stringify(code)};
      input.dispatchEvent(new Event('input'));
    })()`);
  const as = (email) => (s) => !s.coding && s.summary.startsWith(email);
  // a click on a row whose login opens Google's sign-in window: the window
  // takes the focus, so the popup that was clicked closes and the switch
  // ends without it. Resolves to a popup opened since — or, with `back`,
  // to the one bg.js brings back itself: for a login that failed, or one
  // that now waits for its code
  const away = async (popup, email, back = false) => {
    // closed in the click's own task, once the switch is sent: a stubbed
    // sign-in is answered sooner than a popup can be closed from here
    await popup
      .evaluate(
        `[...document.querySelectorAll('#acct-list .use')].find((b) => b.textContent.includes(${JSON.stringify(email)})).click(); setTimeout(() => window.close())`,
      )
      .catch(() => {});
    if (back) {
      const brought = await popupOpened();
      await until(brought, (s) => s.summary);
      return brought;
    }
    await sleep(1500);
    return open();
  };
  const google = () =>
    ext.evaluate(async () => {
      const { t_windows = 0, t_window } = await chrome.storage.session.get([
        "t_windows",
        "t_window",
      ]);
      return { windows: t_windows, ...t_window };
    });
  // Google tokens posted to the market: the one login with no email in it
  const posted = () => logged("/sessions");

  // 1.
  await stub();
  let popup = await open();
  const before = await look(popup);
  await click(popup, "code@x");
  const asked = await until(popup, (s) => s.coding);
  popup = await reopen(popup);
  const reopened = await look(popup);
  await type(popup, "000000");
  const refused = await until(popup, (s) => s.wrong);
  await type(popup, "the code is 123456, thanks");
  const typed = await until(popup, as("code@x"));
  console.log("typed:", JSON.stringify({ asked, reopened, refused, typed }));

  // 2.
  await stub();
  const mailedOnce = await mailed("code@x");
  await click(popup, "code@x");
  const reused = await until(popup, as("code@x"));
  const mailedStill = await mailed("code@x");

  // 3.
  await click(popup, "pw@x");
  const byPassword = await until(popup, as("pw@x"));
  const pwMail = await mailed("pw@x");

  // 4. the server forgets code@x's kept session
  const forgotten = (email) =>
    ext.evaluate(
      async ({ HOST, email }) => {
        const { sessions } = await chrome.storage.local.get("sessions");
        await chrome.storage.session.set({
          t_dead: sessions[email][HOST].map((c) => c.value),
        });
      },
      { HOST, email },
    );
  await forgotten("code@x");
  await stub();
  await click(popup, "code@x");
  const askedAgain = await until(popup, (s) => s.coding);
  await type(popup, "777777");
  const again = await until(popup, as("code@x"));
  const mailedTwice = await mailed("code@x");

  // 5.
  await stub();
  await click(popup, "bad@x");
  const bad = await until(popup, (s) => s.err);
  const badMail = await mailed("bad@x");
  console.log("refused password:", JSON.stringify(bad));

  // 6.
  await ext.evaluate(() => chrome.storage.session.set({ t_down: true }));
  await stub();
  await click(popup, "code@x");
  const down = await until(popup, (s) => s.err && s.msg.includes("503"));
  const downMail = await mailed("code@x");
  const stillKept = await ext.evaluate(
    async (HOST) =>
      !!(await chrome.storage.local.get("sessions")).sessions["code@x"]?.[HOST],
    HOST,
  );
  await ext.evaluate(() => chrome.storage.session.remove("t_down"));
  console.log("server down:", JSON.stringify(down), downMail, stillKept);

  // 7. cancelled as the code screen cancels, in a popup that didn't ask
  await forgotten("code@x");
  await stub();
  await click(popup, "code@x");
  await until(popup, (s) => s.coding);
  popup = await reopen(popup);
  await popup.evaluate("chrome.runtime.sendMessage({ loginCode: null })");
  const cancelled = await until(popup, (s) => s.err);
  console.log("cancelled:", JSON.stringify(cancelled));

  // 8. the add form, on an email already saved with a password
  const form = await popup.evaluate(`(() => {
    const $ = (s) => document.querySelector(s);
    const seen = () => ({
      haspw: $('#acct-haspw').checked,
      google: $('#acct-google').checked,
      hidden: $('#acct-pwrow').hidden,
      required: $('#acct-pass').required,
      pass: $('#acct-pass').value,
    });
    $('#acct-email').value = 'bad@x';
    $('#acct-haspw').click();
    $('#acct-pass').value = 'secret';
    $('#acct-google').click();
    const ticked = seen();
    $('#acct-haspw').click();
    const back = seen();
    $('#acct-google').click();
    $('#acct-add').requestSubmit();
    return { ticked, back };
  })()`);
  const added = await until(popup, (s) => s.rows.includes("Gbad@x"));
  const saved = await ext.evaluate(async () =>
    (await chrome.storage.local.get("accounts")).accounts.filter(
      (a) => a.email === "bad@x",
    ),
  );
  console.log("add form:", JSON.stringify({ form, saved }), added.rows);

  // 9.
  await stub();
  popup = await away(popup, "g@x");
  const byGoogle = await until(
    popup,
    (s) => as("g@x")(s) && s.rows.includes("⚡g@x"),
  );
  const first = { ...(await google()), posted: await posted() };
  console.log("Google:", JSON.stringify(byGoogle), JSON.stringify(first));

  // 10. another account in between, so the popup shows this switch end
  await stub();
  await click(popup, "pw@x");
  await until(popup, as("pw@x"));
  await click(popup, "g@x");
  const googleAgain = await until(popup, as("g@x"));
  const second = { ...(await google()), posted: await posted() };
  const gMail = await mailed("g@x");
  const tokenKept = await ext.evaluate(async () =>
    JSON.stringify([
      await chrome.storage.local.get(),
      await chrome.storage.session.get(),
    ]).includes("mine"),
  );

  // 11.
  await ext.evaluate(() => chrome.storage.session.set({ t_google: "wrong" }));
  await stub();
  popup = await away(popup, "bad@x", true);
  const wrong = await until(popup, (s) => s.err);
  const afterWrong = { ...(await google()), posted: await posted() };
  console.log("another address:", JSON.stringify(wrong.msg), afterWrong);

  // 12.
  await ext.evaluate(() => chrome.storage.session.set({ t_google: "closed" }));
  await stub();
  popup = await away(popup, "bad@x", true);
  const closed = await until(popup, (s) => s.err);
  const afterClosed = await google();
  popup = await reopen(popup);
  const closedOnce = await look(popup);
  const googleMail = await mailed("bad@x");
  console.log("window closed:", JSON.stringify(closed.msg), afterClosed);

  // 13. g@x's kept session is gone, and the region has no such account
  await forgotten("g@x");
  await ext.evaluate(async () => {
    await chrome.storage.session.remove("t_google");
    await chrome.storage.session.set({ t_new: true });
  });
  await stub();
  popup = await away(popup, "g@x");
  const created = await until(popup, (s) => s.msg.includes("new account"));
  popup = await reopen(popup);
  const createdOnce = await look(popup);
  console.log("new account:", JSON.stringify(created));

  // 14.
  await ext.evaluate(async () => {
    await chrome.storage.session.remove("t_new");
    await chrome.storage.session.set({ t_nogoogle: true });
  });
  await stub();
  const windowsBefore = (await google()).windows;
  await click(popup, "bad@x");
  const noGoogle = await until(popup, (s) => s.coding);
  const noGoogleWhere = await popup.evaluate(
    "document.querySelector('#code-where').textContent",
  );
  await type(popup, "123456");
  const byCode = await until(popup, as("bad@x"));
  const noGoogleWindows = (await google()).windows - windowsBefore;
  const noGoogleMail = await mailed("bad@x");
  console.log("no Google login:", noGoogleWhere, JSON.stringify(byCode.rows));

  // 15. the click's popup closed before the code is asked for; the code
  // typed in a popup over another window's tab, as over the mail
  const elsewhere = await ext.evaluate(
    async () => (await chrome.windows.getCurrent()).id,
  );
  await stub();
  popup = await away(popup, "code@x", true);
  const brought = await until(popup, (s) => s.coding);
  popup = await openPopup(elsewhere);
  await until(popup, (s) => s.coding);
  // on opening it had nothing to say of the switch before this one
  const quiet = (await look(popup)).end === "";
  await type(popup, "123456");
  const said = await until(popup, (s) => s.end);
  popup = await open();
  const home = await until(popup, as("code@x"));
  console.log("typed elsewhere:", JSON.stringify(said.end), said.summary);

  // 16. and cancelled there
  await forgotten("code@x");
  await stub();
  await click(popup, "code@x");
  await until(popup, (s) => s.coding);
  popup = await openPopup(elsewhere);
  await until(popup, (s) => s.coding);
  await popup.evaluate("chrome.runtime.sendMessage({ loginCode: null })");
  const saidFailed = await until(popup, (s) => s.endErr);
  // not looked for on the card over localhost as well (7. has that):
  // headless Chrome has every window in front, so bg.js brings a popup back
  // there beside this one, and it takes the card's one telling
  console.log("cancelled elsewhere:", JSON.stringify(saidFailed.end));

  // the landing page is the storefront's own again
  const stillBlocked = await ext.evaluate(
    async (url) =>
      (
        await chrome.declarativeNetRequest.testMatchOutcome({
          url,
          type: "main_frame",
        })
      ).matchedRules.some((r) => r.rulesetId === "_session"),
    `https://${HOST}/?panel=login&status=google-login-success`,
  );

  const jar = await ext.evaluate(
    async (HOST) => (await chrome.cookies.getAll({ domain: HOST })).length,
    HOST,
  );

  // 17. Last: answered, it would sign localhost out
  const fromPage = await ext.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "*://localhost/*" });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () =>
        chrome.runtime
          .sendMessage({ switchAccount: { region: "hk", account: null } })
          .then(
            (reply) => reply ?? "unanswered",
            (e) => ({ rejected: e.message }),
          ),
    });
    return result;
  });
  console.log("from a content script:", JSON.stringify(fromPage));

  const checks = {
    "an account without a kept login is marked ✉":
      before.rows.some((r) => r === "✉code@x") &&
      before.rows.some((r) => r === "⚡pw@x"),
    "the click turns the popup into the code screen":
      asked.coding && asked.email === "code@x",
    "the code screen offers the mail, and nothing reads it":
      asked.says === "open Gmail ↗" && !before.gmailRow,
    "a reopened popup is still the code screen":
      reopened.coding && reopened.email === "code@x",
    "a refused code says so and keeps waiting": refused.wrong && refused.coding,
    "the right code signs localhost in, in the reopened popup":
      as("code@x")(typed),
    "its row is ⚡ from then on": typed.rows.includes("⚡code@x"),
    "a kept session is reused, no code mailed":
      as("code@x")(reused) && mailedOnce === 1 && mailedStill === 1,
    "a password logs in, no code mailed":
      as("pw@x")(byPassword) && pwMail === 0,
    "a kept session the server refuses mails a code again":
      askedAgain.coding && as("code@x")(again) && mailedTwice === 2,
    "a refused password fails with the reason, no code mailed":
      bad.err &&
      bad.msg.includes("bns_customer") &&
      badMail === 0 &&
      bad.summary.startsWith("code@x"),
    "a login cancelled in a reopened popup says so there, and the row is ✉":
      cancelled.err &&
      cancelled.msg.includes("login cancelled") &&
      cancelled.rows.includes("✉code@x") &&
      cancelled.summary.startsWith("code@x"),
    "a server error fails the switch: the kept session stays, no code mailed":
      down.err && down.msg.includes("503") && downMail === 2 && stillKept,
    "ticking Google clears and hides the password, and the other way round":
      form.ticked.google &&
      !form.ticked.haspw &&
      form.ticked.hidden &&
      !form.ticked.required &&
      form.ticked.pass === "" &&
      form.back.haspw &&
      !form.back.google &&
      !form.back.hidden,
    "re-adding an email with Google ticked replaces it: the flag, no password":
      JSON.stringify(saved) ===
        JSON.stringify([{ email: "bad@x", google: true }]) &&
      added.rows.includes("Gbad@x"),
    "a Google account without a kept login is marked G":
      before.rows.includes("Gg@x"),
    "its click opens one sign-in window and signs localhost in: no code, ⚡":
      as("g@x")(byGoogle) &&
      byGoogle.rows.includes("⚡g@x") &&
      first.windows === 1 &&
      first.posted === 1 &&
      gMail === 0,
    "the sign-in window opens in the regular profile, its landing page blocked":
      first.incognito === false && first.blocked === true,
    "the same account again uses the kept session: no window, no token":
      as("g@x")(googleAgain) && second.windows === 1 && second.posted === 1,
    "the Google token is stored nowhere": !tokenKept,
    "a sign-in for another address fails naming both, with what to do":
      wrong.err &&
      wrong.msg.includes("signed in to Google as other@x, not bad@x") &&
      wrong.msg.includes("add it again without Google") &&
      wrong.summary.startsWith("g@x"),
    "its token is posted to no market":
      afterWrong.windows === 2 && afterWrong.posted === 1,
    "a sign-in window closed unanswered fails saying so, in the popup it brings back":
      closed.err &&
      closed.msg.includes("the Google sign-in window was closed") &&
      closed.summary.startsWith("g@x") &&
      afterClosed.windows === 3,
    "a failed Google sign-in mails no code, and is said once":
      googleMail === 0 && !closedOnce.err,
    "a new account: the switch goes through, and a popup opened since says so":
      !created.err &&
      created.msg === `Google sign-in created a new account on ${HOST}` &&
      as("g@x")(created),
    "the note is shown once": !createdOnce.msg.includes("new account"),
    "a market with no Google login mails a Google account its code: no window":
      noGoogle.coding &&
      noGoogle.email === "bad@x" &&
      noGoogleWhere === `${HOST} · Localhost Accounts` &&
      noGoogleMail === 1 &&
      noGoogleWindows === 0,
    "…and the code signs localhost in, the login kept":
      as("bad@x")(byCode) && byCode.rows.includes("⚡bad@x"),
    "a code asked for with the popup closed brings the code screen back":
      brought.coding && brought.email === "code@x",
    "a code typed over another tab: that popup says the login worked":
      quiet &&
      said.end === "✓ code@x signed in on localhost · hk" &&
      !said.endErr &&
      said.summary === "localhost only",
    "…and the card over localhost shows it, with no strip":
      as("code@x")(home) && !home.end,
    "a login cancelled over another tab: that popup says why":
      saidFailed.endErr &&
      saidFailed.end === `⚠ Localhost Accounts: ${HOST}: login cancelled`,
    "the storefront's own Google landing page is blocked no longer":
      !stillBlocked,
    "the profile's staging jar is left as it was": jar === 0,
    "a switch sent from a page's content script is not taken":
      fromPage === "unanswered",
  };
  for (const [name, ok] of Object.entries(checks))
    console.log(`${ok ? "✓" : "✗"} ${name}`);
  return Object.values(checks).every(Boolean);
});
