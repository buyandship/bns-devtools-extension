// E2E check for the login behind Localhost Accounts and WP Editor (bg.js
// storefrontLogin) and the popup's code screen, in the real popup over a
// real incognito localhost tab. No staging and no Gmail: bg.js's fetch is
// stubbed to answer as test-hk's API and as the Gmail API (Chrome's token
// for it stubbed too), and its "login" drops a session cookie in the jar
// the way the real one does.
//   1. an account without a password: the click mails a code and the popup
//      becomes the code screen. Closed and reopened, it is still the code
//      screen. A refused code says so and keeps waiting; the right one signs
//      localhost in — in the reopened popup, which never sent the switch.
//   2. with the Gmail switch on (chrome.storage.local gmailOn) the code is
//      read from the email sent to that account: nothing typed.
//   3. the same account again: its kept session is reused, no code mailed.
//   4. an account with a password logs in with it: no code mailed.
//   5. a kept session the server no longer takes: a code is mailed again.
//   6. a password the server refuses fails with the reason, mails no code,
//      and leaves localhost as it was.
//   7. with Gmail on and an older code email to the account still in the
//      mailbox: only the new email's code is sent.
//   8. a kept session the server no longer takes, and the code cancelled
//      in a popup reopened since: that popup says so, and the row is ✉.
//   9. the server down (503) when a kept session is tried: the switch
//      fails, no code is mailed and the session is still kept.
// The profile's own staging jar ends as it began: empty.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_login_code.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");

const HOST = "test-hk.buynship.com";
const OTP = "/users/request-email-otp";

runIncognitoTest(async ({ ext, openPopup, worker, sleep }) => {
  await ext.evaluate(() =>
    chrome.storage.local.set({
      showAccounts: true,
      accounts: [
        { email: "code@x" },
        { email: "gmail@x" },
        { email: "pw@x", password: "right" },
        { email: "bad@x", password: "wrong" },
        { email: "old@x" },
      ],
    }),
  );

  // right before each step: Chrome restarts an idle worker, stub and all —
  // so what the "server" remembers lives in storage.session (t_log: every
  // API call; t_dead: session cookies it no longer takes) and the jar
  const stub = async ({ gmail = false } = {}) =>
    (await worker()).evaluate(
      async ({ HOST, OTP, gmail }) => {
        globalThis.realFetch ??= fetch;
        // Google's sign-in, answered at once: the redirect with a token
        chrome.identity.launchWebAuthFlow = async ({ url }) =>
          `${chrome.identity.getRedirectURL()}#access_token=t&expires_in=3600&state=${new URL(url).searchParams.get("state")}`;
        if (gmail) await chrome.storage.local.set({ gmailOn: "me@x.com" });
        else await chrome.storage.local.remove("gmailOn");
        const json = (status, body) =>
          new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        globalThis.fetch = async (url, opts = {}) => {
          url = String(url);
          if (url.startsWith("https://gmail.googleapis.com/")) {
            // the mailbox: an account's code email is there once the code
            // is asked for; old@x also has one from an earlier login, whose
            // code the "server" would refuse
            const MAIL = {
              "gmail@x": "654321",
              "old@x": "222222",
              "old@x before": "000000",
            };
            const { pathname, searchParams } = new URL(url);
            const id = decodeURIComponent(
              pathname.split("/messages/")[1] ?? "",
            );
            if (id)
              return json(200, {
                snippet: `your code is ${MAIL[id]}`,
                internalDate: String(Date.now()),
              });
            const to = searchParams.get("q").match(/^to:(\S+)/)[1];
            const asked = (
              (await chrome.storage.session.get("t_log")).t_log ?? []
            ).includes(`${OTP} ${to}`);
            return json(200, {
              messages: [
                ...(asked && MAIL[to] ? [{ id: to }] : []),
                ...(MAIL[`${to} before`] ? [{ id: `${to} before` }] : []),
              ],
            });
          }
          if (!url.startsWith(`https://${HOST}/api/`))
            return globalThis.realFetch(url, opts);
          const path = new URL(url).pathname.replace("/api", "");
          const body = opts.body ? JSON.parse(opts.body) : {};
          const {
            t_log = [],
            t_dead = [],
            t_down,
          } = await chrome.storage.session.get(["t_log", "t_dead", "t_down"]);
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
            await chrome.cookies.set({
              ...cookie,
              value: encodeURIComponent(`${body.email}|${Date.now()}`),
              secure: true,
              httpOnly: true,
            });
            return json(200, { data: {} });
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
      { HOST, OTP, gmail },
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
      summary: document.querySelector('#acct-summary').textContent,
      msg: document.querySelector('#acct-msg').textContent,
      err: document.querySelector('#acct-msg').classList.contains('err'),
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

  // 1.
  await stub();
  let popup = await open();
  const before = await look(popup);
  await click(popup, "code@x");
  const asked = await until(popup, (s) => s.coding);
  await popup.evaluate("window.close()").catch(() => {});
  await sleep(500);
  popup = await open();
  const reopened = await look(popup);
  await type(popup, "000000");
  const refused = await until(popup, (s) => s.wrong);
  await type(popup, "the code is 123456, thanks");
  const typed = await until(popup, as("code@x"));
  console.log("typed:", JSON.stringify({ asked, reopened, refused, typed }));

  // 2.
  await stub({ gmail: true });
  await click(popup, "gmail@x");
  const read = await until(popup, as("gmail@x"));
  const readMail = await mailed("gmail@x");
  console.log("from Gmail:", JSON.stringify(read));

  // 3.
  await stub();
  const mailedOnce = await mailed("code@x");
  await click(popup, "code@x");
  const reused = await until(popup, as("code@x"));
  const mailedStill = await mailed("code@x");

  // 4.
  await click(popup, "pw@x");
  const byPassword = await until(popup, as("pw@x"));
  const pwMail = await mailed("pw@x");

  // 5. the server forgets code@x's kept session
  const forgotten = () =>
    ext.evaluate(async (HOST) => {
      const { sessions } = await chrome.storage.local.get("sessions");
      await chrome.storage.session.set({
        t_dead: sessions["code@x"][HOST].map((c) => c.value),
      });
    }, HOST);
  await forgotten();
  await stub();
  await click(popup, "code@x");
  const askedAgain = await until(popup, (s) => s.coding);
  await type(popup, "777777");
  const again = await until(popup, as("code@x"));
  const mailedTwice = await mailed("code@x");

  // 6.
  await stub();
  await click(popup, "bad@x");
  const bad = await until(popup, (s) => s.err);
  const badMail = await mailed("bad@x");
  console.log("refused password:", JSON.stringify(bad));

  // 7.
  await stub({ gmail: true });
  await click(popup, "old@x");
  const afterOld = await until(popup, as("old@x"));
  const sent = await logged("/users/email-otp old@x");
  console.log("old code in the mailbox:", JSON.stringify(afterOld), sent);

  // 8. cancelled as the code screen cancels, in a popup that didn't ask
  await forgotten();
  await stub();
  await click(popup, "code@x");
  await until(popup, (s) => s.coding);
  await popup.evaluate("window.close()").catch(() => {});
  await sleep(500);
  popup = await open();
  await popup.evaluate("chrome.runtime.sendMessage({ loginCode: null })");
  const cancelled = await until(popup, (s) => s.err);
  console.log("cancelled:", JSON.stringify(cancelled));

  // 9.
  await ext.evaluate(() => chrome.storage.session.set({ t_down: true }));
  await stub();
  await click(popup, "gmail@x");
  const down = await until(popup, (s) => s.err && s.msg.includes("503"));
  const downMail = await mailed("gmail@x");
  const stillKept = await ext.evaluate(
    async (HOST) =>
      !!(await chrome.storage.local.get("sessions")).sessions["gmail@x"]?.[
        HOST
      ],
    HOST,
  );
  console.log("server down:", JSON.stringify(down), downMail, stillKept);

  const jar = await ext.evaluate(
    async (HOST) => (await chrome.cookies.getAll({ domain: HOST })).length,
    HOST,
  );

  const checks = {
    "an account without a kept login is marked ✉":
      before.rows.some((r) => r === "✉code@x") &&
      before.rows.some((r) => r === "⚡pw@x"),
    "the click turns the popup into the code screen":
      asked.coding && asked.email === "code@x",
    "a reopened popup is still the code screen":
      reopened.coding && reopened.email === "code@x",
    "a refused code says so and keeps waiting": refused.wrong && refused.coding,
    "the right code signs localhost in, in the reopened popup":
      as("code@x")(typed),
    "its row is ⚡ from then on": typed.rows.includes("⚡code@x"),
    "with Gmail on the code is read, not typed":
      as("gmail@x")(read) && readMail === 1,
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
    "an older code email is passed over: only the new code is sent":
      as("old@x")(afterOld) && sent === 1,
    "a login cancelled in a reopened popup says so there, and the row is ✉":
      cancelled.err &&
      cancelled.msg.includes("login cancelled") &&
      cancelled.rows.includes("✉code@x") &&
      cancelled.summary.startsWith("old@x"),
    "a server error fails the switch: the kept session stays, no code mailed":
      down.err && down.msg.includes("503") && downMail === 1 && stillKept,
    "the profile's staging jar is left as it was": jar === 0,
  };
  for (const [name, ok] of Object.entries(checks))
    console.log(`${ok ? "✓" : "✗"} ${name}`);
  return Object.values(checks).every(Boolean);
});
