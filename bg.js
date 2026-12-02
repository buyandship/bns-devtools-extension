importScripts("site-scope.js");

const RULESET = "rules";
const UA_RULESET = "ua"; // Cloudflare bypass (ua_rules.json)
const SCOPE = chrome.runtime.getManifest().host_permissions;
const dnr = chrome.declarativeNetRequest;

// Basic Auth as the icon sees it: the master toggle (ruleset enabled) and
// the per-scope switches (disabled static rule ids)
async function authState() {
  const [sets, disabled] = await Promise.all([
    dnr.getEnabledRulesets(),
    dnr.getDisabledRuleIds({ rulesetId: RULESET }),
  ]);
  return { on: sets.includes(RULESET), disabled };
}

// Toolbar icon: green dot on the mark = Basic Auth injecting on this tab
// (master ON and the scope rule covering its host ON — since 2026-07; the
// global dot lied on BNS sites the rules skip, and since 2026-10 it also
// honors the scope switches); plain mark = BNS site without injection;
// grey mark = tab out of scope (mirrors the popup hero's "not a BNS site —
// extension inactive" state). Every tab gets an explicit override, and
// refreshAll re-runs whenever popup.js records a toggle in storage. The
// default icon only covers the moment before a new tab's override lands.
async function refreshIcon({ on }) {
  await chrome.action.setIcon({
    path: on ? "icon-dot-128.png" : "icon-128.png",
  });
  await chrome.action.setTitle({
    title: `BNS DevTools — Basic Auth ${on ? "ON" : "OFF"}`,
  });
}

// tab.url is only readable on host_permissions hosts (no "tabs"
// permission), so an unreadable url already means out of scope
// (chrome://, web store, non-BNS sites).
function inScope(url) {
  return (
    /^https?:/.test(url ?? "") && hostInScope(new URL(url).hostname, SCOPE)
  );
}

// Tab-scoped override, recomputed per navigation: Chrome clears tab-scoped
// icon/title on navigation. pendingUrl matters in onCreated: a tab opened
// straight at a BNS page (ctrl-click, window.open) still has an empty url
// there, and greying it would race Chrome's clear-on-commit — a cold
// service worker can lose, sticking grey on a live BNS tab until its next
// navigation. Tabs closed mid-flight make both calls fail; setIcon must
// swallow that via a lastError-reading callback, not .catch() — its custom
// bindings run an internal callback that never reads lastError, so the
// promise form logs "Unchecked runtime.lastError: No tab with id" on
// chrome://extensions even when the rejection is caught.
function refreshTabIcon(tab, { on, disabled }) {
  const url = tab.pendingUrl ?? tab.url;
  let path = "icon-grey-128.png";
  let title = "BNS DevTools — not a BNS site";
  if (inScope(url)) {
    const rule = authRuleFor(new URL(url).hostname);
    const active = on && rule && !disabled.includes(rule);
    path = active ? "icon-dot-128.png" : "icon-128.png";
    title = `BNS DevTools — Basic Auth ${
      !rule ? "not available on this site" : active ? "ON" : "OFF"
    }`;
  }
  chrome.action.setIcon(
    { tabId: tab.id, path },
    () => void chrome.runtime.lastError,
  );
  chrome.action.setTitle({ tabId: tab.id, title }).catch(() => {});
}

chrome.tabs.onCreated.addListener(async (tab) =>
  refreshTabIcon(tab, await authState()),
);
// The WP Editor's last report belongs to the tab it ran from, as that tab
// was: gone for good once the tab navigates, reloads or closes (user call
// 2026-11-12). It used to follow the path instead — hidden on other pages,
// back on returning, and on production's same path too — where a snapshot
// of that run read as the page's current state. Each tab has its own key
// (wpeReportKey), so other tabs and their runs don't touch it. A batch
// still running loses its tab the same way (wpeWaiting, by the job queue):
// its report is then never kept.
function dropWpeReport(id) {
  wpeWaiting.delete(id);
  chrome.storage.session.remove(wpeReportKey(id));
}
chrome.tabs.onUpdated.addListener(async (id, changeInfo, tab) => {
  if (changeInfo.status !== "loading" && !changeInfo.url) return;
  dropWpeReport(id);
  refreshTabIcon(tab, await authState());
});
chrome.tabs.onRemoved.addListener(dropWpeReport);

// installs/updates/restarts/toggles: sync the default icon, then override
// every open tab (onUpdated won't fire for them)
async function refreshAll() {
  const state = await authState();
  await refreshIcon(state);
  for (const tab of await chrome.tabs.query({})) refreshTabIcon(tab, state);
}

// DNR resets the enabled rulesets and the disabled rule ids to the manifest
// default on every extension update — including ⟳ on chrome://extensions,
// which is how colleagues update — so a Basic Auth OFF would silently come
// back ON, and a Cloudflare bypass ON (off by default since 2026-11) would
// silently go OFF. popup.js mirrors the toggles into storage (authOn,
// authDisabledRules, uaOn); put them back before anything reads the state.
async function restoreRulesets() {
  const {
    authOn = true,
    authDisabledRules = [],
    uaOn = false,
  } = await chrome.storage.local.get(["authOn", "authDisabledRules", "uaOn"]);
  if (uaOn) await dnr.updateEnabledRulesets({ enableRulesetIds: [UA_RULESET] });
  if (authDisabledRules.length)
    await dnr.updateStaticRules({
      rulesetId: RULESET,
      disableRuleIds: authDisabledRules,
    });
  if (!authOn)
    await dnr.updateEnabledRulesets({ disableRulesetIds: [RULESET] });
}

chrome.runtime.onInstalled.addListener(() =>
  restoreRulesets().then(refreshAll),
);
chrome.runtime.onStartup.addListener(refreshAll);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.authOn || changes.authDisabledRules))
    refreshAll();
});

// Onboarding page switch (⚙️, popup.js initSettings): onboarding.js is
// registered only while it's on, rather than a manifest content script
// that reads the switch itself — that read is async, and WordPress
// /onboarding2/ checks the flag in an inline script during HTML parse,
// which loses the race (measured 2026-11: 15/15 misses with the check at
// the top of the page). Registered, the script is a bare setItem that
// runs before any page script. Chrome clears registrations on every
// update (⟳ included), so onInstalled re-registers — load-bearing, not a
// precaution; onStartup is the precaution. Queued so rapid toggles can't
// both see "unregistered" and double-register.
const ONBOARDING_SCRIPT = "onboarding";
let onboardingSync = Promise.resolve();
function syncOnboarding() {
  onboardingSync = onboardingSync
    .then(async () => {
      const [{ onboarding = false }, registered] = await Promise.all([
        chrome.storage.local.get("onboarding"),
        chrome.scripting.getRegisteredContentScripts({
          ids: [ONBOARDING_SCRIPT],
        }),
      ]);
      if (onboarding && !registered.length)
        await chrome.scripting.registerContentScripts([
          {
            id: ONBOARDING_SCRIPT,
            matches: SCOPE,
            js: ["onboarding.js"],
            runAt: "document_start",
          },
        ]);
      else if (!onboarding && registered.length)
        await chrome.scripting.unregisterContentScripts({
          ids: [ONBOARDING_SCRIPT],
        });
    })
    .catch(console.error);
}
chrome.runtime.onInstalled.addListener(syncOnboarding);
chrome.runtime.onStartup.addListener(syncOnboarding);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.onboarding) syncOnboarding();
});

// A market host's storefront session as the regular profile's jar holds it
const sessionCookies = async (host) =>
  (await chrome.cookies.getAll({ domain: host })).filter((c) =>
    SESSION_COOKIE.test(c.name),
  );

// Every job fetch gets this deadline: one stalled request would hold up the
// shared job queue, and Chrome may stop a worker whose fetch response takes
// over 30s — mid-accountLogin that skips the staging-jar restore, leaving
// the profile signed in as the test account. Also bounds reading the body
const deadline = () => AbortSignal.timeout(20_000);

// Codes this worker has tried: one the server refused is not offered again.
// ponytail: in memory; a worker restart forgets them, at worst one refused
// code is tried twice
const usedCodes = new Set();

// --- "Login codes from Gmail" (the ⚙️ switch): the Gmail API ---------------
// chrome.storage.local gmailOn is the switch: the address of the mailbox
// being read, set once its owner has signed in to Google for it
// (gmailSwitch), absent while off.
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
// The OAuth client: a "Web application" client of the team's Google Cloud
// project, with chrome.identity.getRedirectURL() as its redirect URI
// (README → Gmail API client). Not a secret.
const GMAIL_CLIENT =
  "398512648351-3v7hnaa80obg04fjiajbrjs33r0ru786.apps.googleusercontent.com";

// Google's sign-in window is open (gmailSwitch): no silent ask runs beside
// it, and a look at Gmail meanwhile fails saying so
let signingIn = false;

// A read-only Gmail token. interactive: Google's own sign-in window, where
// the user picks the account. Otherwise the token kept from the last
// sign-in while it lasts (an hour; chrome.storage.session gmailToken), then
// a new one asked without a window, for the account that was picked —
// Google gives it as long as that account is still signed in.
// Not chrome.identity.getAuthToken: it answers for the account Chrome
// itself is signed in to, and its interactive call never came back
// (docs/design/settings-menu.md).
async function gmailToken(interactive = false) {
  let hint;
  if (!interactive) {
    const { gmailToken: kept } = await chrome.storage.session.get("gmailToken");
    if (kept?.until > Date.now()) return kept.token;
    if (signingIn) throw new Error("waiting for Google's sign-in");
    hint = (await chrome.storage.local.get("gmailOn")).gmailOn;
  }
  const state = crypto.randomUUID();
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams(
    {
      client_id: GMAIL_CLIENT,
      redirect_uri: chrome.identity.getRedirectURL(),
      response_type: "token",
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      state,
      ...(interactive
        ? { prompt: "select_account" }
        : { prompt: "none", ...(hint && { login_hint: hint }) }),
    },
  )}`;
  const back = await chrome.identity.launchWebAuthFlow({ url, interactive });
  // Google answers in the fragment: access_token and expires_in, or error
  const got = new URLSearchParams(new URL(back).hash.slice(1));
  const token = got.get("access_token");
  if (!token || got.get("state") !== state)
    throw new Error(got.get("error") ?? "no token from Google");
  await chrome.storage.session.set({
    gmailToken: {
      token,
      until: Date.now() + (Number(got.get("expires_in")) - 60) * 1000,
    },
  });
  return token;
}

// GET on the Gmail API as that account. Throws Google's own message
async function gmail(path, retried) {
  const token = await gmailToken();
  const res = await fetch(GMAIL_API + path, {
    signal: deadline(),
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401 && !retried) {
    // the kept token was ended early: drop it and ask once more
    await chrome.storage.session.remove("gmailToken");
    return gmail(path, true);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error?.message ?? `HTTP ${res.status}`);
  return json;
}

// The ids of the mail sent to `email` in the last day. By recipient, so one
// account's login never takes another's code, and message by message: a
// code email left unread doesn't stand in for the next one (Gmail's inbox
// feed, tried first, lists conversations — docs/design/localhost-accounts.md)
const mailIds = async (email) =>
  (
    (
      await gmail(
        `/messages?maxResults=20&q=${encodeURIComponent(`to:${email} newer_than:1d`)}`,
      )
    ).messages ?? []
  ).map((m) => m.id);

// The ⚙️ switch, sent by the popup (which Google's sign-in window closes).
// On: the sign-in window, then whose mailbox was granted. Off: the grant is
// revoked at Google, not only forgotten here — a grant left standing would
// hand out the next token without asking. A failure is kept for the row in
// chrome.storage.session gmailFail: the popup that asked is usually gone.
// gmailAsking, there too, is the row's "waiting for Google".
async function gmailSwitch(on) {
  await chrome.storage.session.remove("gmailFail");
  if (on) {
    await chrome.storage.session.set({ gmailAsking: true });
    console.log("[gmail switch] opening Google's sign-in window…");
    // ponytail: an extension call every 20s, in case a sign-in that takes
    // its time (a second factor) would outlast an idle service worker
    const awake = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
    try {
      signingIn = true;
      await gmailToken(true).finally(() => (signingIn = false));
      const { emailAddress } = await gmail("/profile");
      await chrome.storage.local.set({ gmailOn: emailAddress });
      console.log("[gmail switch] on:", emailAddress);
    } catch (e) {
      console.log("[gmail switch] failed:", e.message);
      throw e;
    } finally {
      clearInterval(awake);
      await chrome.storage.session.remove("gmailAsking");
    }
    return;
  }
  const token = await gmailToken().catch(() => null);
  await chrome.storage.local.remove("gmailOn");
  await chrome.storage.session.remove("gmailToken");
  if (!token) return;
  // the revoke endpoint sends no CORS headers: a form post, its answer unread
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    mode: "no-cors",
    body: new URLSearchParams({ token }),
  }).catch(() => {});
}

// The login now waiting for its emailed code — one at a time, the job queue
// sees to that. chrome.storage.session loginWait is what the popup's code
// screen shows (initCode in popup.js): { email, host, until, wrong?, tries?,
// gmail? | gmailError? }. `answer` is how that screen reaches
// the wait: a typed code, or null to cancel. Both live with this worker, so
// a restart leaves no wait behind (see the cleanup under the message
// handler).
let answer = null;

// One code for the waiting login: typed in the popup, or read from Gmail
// when the switch is on — whichever comes first. Resolves { code, typed };
// throws when cancelled or when wait.until passes. The code from Gmail is
// in the newest email to wait.email that wasn't there before the login
// asked: `before` is the ids that were, or null when the switch was off
// then (turned on from the code screen) — the email's arrival time against
// `since` decides instead.
// ponytail: Gmail is asked every 3s; push needs a Pub/Sub topic. Each
// round's extension API call also keeps the worker alive
async function emailedCode(wait, since, before) {
  let typed; // { code } once the popup answers
  let wake;
  answer = (code) => {
    typed = { code };
    wake?.();
  };
  const mail = new Map(); // message id → { code, at }, read once each
  // null: the switch is off. Else { code? }, with what was found for the log
  const look = async (owner) => {
    const ids = (await mailIds(wait.email)).filter((id) => !before?.has(id));
    for (const id of ids)
      if (!mail.has(id)) {
        const m = await gmail(`/messages/${id}?fields=snippet,internalDate`);
        mail.set(id, {
          code: mailCode(m.snippet ?? ""),
          at: Number(m.internalDate),
        });
      }
    const fresh = ids
      .map((id) => mail.get(id))
      .filter((m) => before || m.at >= since);
    const usable = fresh
      .filter((m) => m.code && !usedCodes.has(m.code))
      .sort((a, b) => b.at - a.at);
    return {
      code: usable[0]?.code,
      // counts only, never a subject or a code
      log: `${owner}: ${fresh.length} new email(s) to ${wait.email}, ${fresh.filter((m) => m.code).length} with a code, ${fresh.filter((m) => usedCodes.has(m.code)).length} of them refused`,
    };
  };
  // the wait as the popup shows it, written when it changes
  let shown;
  const show = async (extra) => {
    const state = JSON.stringify({ ...wait, ...extra });
    if (state !== shown)
      await chrome.storage.session.set({ loginWait: JSON.parse(state) });
    shown = state;
  };
  try {
    for (let logged; ;) {
      if (typed) {
        if (!typed.code) throw new Error("login cancelled");
        return { code: typed.code, typed: true };
      }
      if (Date.now() > wait.until) throw new Error("no code within 3 minutes");
      const { gmailOn } = await chrome.storage.local.get("gmailOn");
      // the screen is up before the first look at Gmail answers
      if (!shown) await show(gmailOn && { gmail: gmailOn });
      const found = gmailOn
        ? await look(gmailOn).catch((e) => ({ error: e.message }))
        : null;
      // not once a code was typed: the screen is waiting for its verdict,
      // and any change here would read as one
      if (!typed)
        await show(
          found?.error
            ? { gmailError: `Gmail: ${found.error}` }
            : found && { gmail: gmailOn },
        );
      if (found?.code && !typed) return { code: found.code };
      // why a look found no code, in this worker's console (README → Debug),
      // once per change
      const line = found?.error ?? found?.log;
      if (line && line !== logged) console.log("[login code]", line);
      logged = line;
      // a code typed during the look is taken now, not after the sleep
      if (!typed)
        await new Promise((r) => {
          wake = r;
          setTimeout(r, 3000);
        });
    }
  } finally {
    answer = null;
  }
}
// --- WP Editor's login: the storefront's own "Sign in with Google" ---------
// The storefront's Google OAuth client, one per environment for every
// market (settings.member_auth.social_login.google.id.web on any market's
// page), so one sign-in's token logs the editor in on all of them
// (docs/design/wp-editor.md).
const GOOGLE_CLIENT = {
  staging:
    "341714417441-icbjatil9e9i5c92sjmehmbkdk8bl44k.apps.googleusercontent.com",
  production:
    "198779982427-kgs42dpfbqfukfql2mbep2k43k39ok9j.apps.googleusercontent.com",
};

// A Google access token for `email`, as the storefront gets its own: its
// OAuth redirect (loginHelper.ts in bns-web-revamp2024), in a window of its
// own, back to `host` — a market of that environment, where the token
// arrives in the address. Not chrome.identity.launchWebAuthFlow: that only
// returns to the extension's own redirect URL, which the storefront's
// client doesn't list. The window closes itself once Google answers —
// at once when the account is signed in to Chrome and has agreed before.
// Throws when it is closed first, isn't answered in 3 minutes (the wait
// holds the job queue), or the token is for another address: posted to a
// market, that one would log in — or sign up — as someone else there.
async function googleToken(env, host, email) {
  const back = `https://${host}/?panel=login&status=google-login-success`;
  const win = await chrome.windows.create({
    url: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: GOOGLE_CLIENT[env],
      redirect_uri: back,
      response_type: "token",
      scope: "https://www.googleapis.com/auth/userinfo.email",
      login_hint: email,
    })}`,
    type: "popup",
    width: 500,
    height: 650,
  });
  const tabId = win.tabs[0].id;
  // the address Google sent the window back to. Heard as it changes — the
  // storefront's page takes the token out of it once it runs — and looked
  // for below too: behind staging's gate the address may only ever be
  // pending
  let landed;
  const onUpdated = (id, change) => {
    if (id === tabId && change.url?.startsWith(back)) landed = change.url;
  };
  chrome.tabs.onUpdated.addListener(onUpdated);
  try {
    for (const until = Date.now() + 180_000; !landed;) {
      if (Date.now() > until)
        throw new Error("no Google sign-in within 3 minutes");
      // each look also keeps the worker alive
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (!tab) throw new Error("the Google sign-in window was closed");
      const url = tab.pendingUrl || tab.url || "";
      if (url.startsWith(back)) landed = url;
      else await new Promise((r) => setTimeout(r, 250));
    }
  } finally {
    chrome.tabs.onUpdated.removeListener(onUpdated);
    chrome.windows.remove(win.id).catch(() => {});
  }
  const answer = new URLSearchParams(new URL(landed).hash.slice(1));
  const token = answer.get("access_token");
  if (!token)
    throw new Error(
      `Google sign-in failed: ${answer.get("error") ?? "no token came back"}`,
    );
  const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${token}` },
    signal: deadline(),
  });
  const who = (await res.json().catch(() => null))?.email;
  if (!res.ok || !who)
    throw new Error(
      `Google didn't say whose sign-in it was: HTTP ${res.status}`,
    );
  if (who.toLowerCase() !== email.toLowerCase())
    throw new Error(`signed in to Google as ${who}, not ${email}`);
  return token;
}

// Put `cookies` in the regular profile's jar as the host's storefront
// session, in place of whichever one is there
async function setSession(host, cookies) {
  const url = (c) => `https://${host}${c.path}`;
  for (const c of await sessionCookies(host))
    await chrome.cookies.remove({ url: url(c), name: c.name });
  for (const c of cookies)
    await chrome.cookies.set({
      url: url(c),
      ...(c.hostOnly ? {} : { domain: c.domain }),
      path: c.path,
      name: c.name,
      value: c.value,
      secure: c.secure,
      httpOnly: c.httpOnly,
      sameSite: c.sameSite,
      expirationDate: c.expirationDate, // undefined = session cookie
    });
}

// A login's session cookies, kept so the next login as that account on that
// host needs no code: chrome.storage.local sessions[email][host], staging
// and production alike, unencrypted like the passwords beside them. A
// WordPress login lasts 30 days; storefrontLogin asks the
// server before trusting one. cookies null = forget it. One write at a
// time: a WP Editor batch logs its markets in at once, and each write is
// the whole key read back and set
let sessionWrite = Promise.resolve();
const saveSession = (email, host, cookies) =>
  (sessionWrite = sessionWrite
    .catch(() => {})
    .then(async () => {
      const { sessions = {} } = await chrome.storage.local.get("sessions");
      if (cookies) (sessions[email] ??= {})[host] = cookies;
      else delete sessions[email]?.[host];
      await chrome.storage.local.set({ sessions });
    }));

// Storefront login on any market host — staging test-<market> or the
// production storefront. In order: the session saved from the account's
// last login there, if the server still takes it; else its password, for
// an account saved with one (only bns_customer accounts may log in by
// password); else a Google token, when the caller has a way to one (WP
// Editor: google() resolves it); else the emailed code — ask for one, get
// it from the popup or Gmail (emailedCode), trade it for a token, log in
// with that. An account's kind is whether it was saved with a password: one
// the server refuses fails, it doesn't fall through to a code. basic is the
// staging Basic Auth header, left out on production. Returns the host's
// session cookies, the account's /api/users/me, and created: the market
// had no such account and Google's login made one. Whether the cookies stay
// in the jar is the caller's call (accountLogin() below puts the profile's
// own back).
async function storefrontLogin({ host, email, password, basic, google }) {
  // body or none = POST or GET. Resolves whatever the status: { ok, status,
  // json }
  const api = async (path, body) => {
    const res = await fetch(`https://${host}/api${path}`, {
      method: body ? "POST" : "GET",
      signal: deadline(),
      // must land in the jar: fetch hides Set-Cookie, so the jar is the
      // only place the session can be read from
      credentials: "include",
      headers: {
        ...(basic && { Authorization: basic }),
        ...(body && { "Content-Type": "application/json" }),
        Accept: "application/json",
        "Accept-Language": "en",
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const json = (await res.json().catch(() => null)) ?? {};
    return { ok: res.ok, status: res.status, json };
  };
  const failed = ({ status, json }) =>
    `${host}: ${json.message ?? json.error?.message ?? `HTTP ${status}`}`;
  const post = async (path, body) => {
    const r = await api(path, body);
    if (!r.ok) throw new Error(failed(r));
    return r.json;
  };
  const me = async () => {
    const r = await api("/users/me");
    return r.ok ? (r.json.data ?? null) : null;
  };

  const { sessions } = await chrome.storage.local.get("sessions");
  const saved = sessions?.[email]?.[host];
  if (saved) {
    // tried in the jar, and whoever was logged in there goes back unless
    // the server takes it: a login that then fails or is cancelled must not
    // leave a dead session in their place
    const was = await sessionCookies(host);
    try {
      await setSession(host, saved);
      const r = await api("/users/me");
      if (r.ok && r.json.data?.user_id)
        return { cookies: saved, user: r.json.data };
      // the server's own trouble says nothing about the session: it is kept
      if (r.status >= 500 || r.status === 429) throw new Error(failed(r));
    } catch (e) {
      await setSession(host, was);
      throw e;
    }
    await setSession(host, was);
    await saveSession(email, host, null); // expired, or logged out elsewhere
  }

  let created = false;
  if (password) {
    const r = await api("/sessions", { provider: "basic", email, password });
    if (!r.ok)
      throw new Error(
        r.status < 500
          ? `${failed(r)} — only bns_customer accounts log in by password: add any other again without one`
          : failed(r),
      );
  } else if (google) {
    const r = await post("/sessions", {
      provider: "google",
      token: await google(),
    });
    created = r.data?.new_account === "yes";
  } else {
    // the mail already there for this address is never this login's code
    // (emailedCode). since, with a few seconds' slack for this clock against
    // Google's, stands in when Gmail couldn't be asked yet
    const since = Date.now() - 5000;
    const { gmailOn } = await chrome.storage.local.get("gmailOn");
    const before = gmailOn
      ? await mailIds(email).then(
          (ids) => new Set(ids),
          () => null,
        )
      : null;
    await post("/users/request-email-otp", { email, use_token: "yes" });
    const wait = { email, host, until: Date.now() + 180_000 };
    // on the toolbar icon: the popup is closed while the user fetches the code
    chrome.action.setBadgeBackgroundColor({ color: "#f97316" });
    chrome.action.setBadgeText({ text: "code" });
    let token;
    try {
      while (!token) {
        const { code, typed } = await emailedCode(wait, since, before);
        usedCodes.add(code);
        const r = await api("/users/email-otp", { email, otp: code });
        // refused: mistyped, or not this login's code after all.
        // The wait goes on — the popup says so. 410 ends it: the storefront's
        // own form gives it a message of its own, read here as "this code
        // is gone" (not seen happening)
        if (r.ok) {
          token = r.json.data?.token;
          if (!token) throw new Error("no token from /api/users/email-otp");
        } else if ([410, 429].includes(r.status) || r.status >= 500)
          throw new Error(failed(r).replace(`${host}: `, ""));
        else {
          console.log(
            `[login code] ${typed ? "a typed code" : "the code read from Gmail"} was refused:`,
            failed(r),
          );
          wait.wrong = !!typed;
          // loginWait must change for the popup to hear of a second refusal
          wait.tries = (wait.tries ?? 0) + 1;
        }
      }
    } catch (e) {
      throw new Error(`${host}: ${e.message}`);
    } finally {
      await chrome.storage.session.remove("loginWait");
      chrome.action.setBadgeText({ text: "" });
    }
    await post("/sessions", { provider: "email-otp", email, token });
  }
  const cookies = await sessionCookies(host);
  if (!cookies.length) throw new Error(`${host}: no session cookie came back`);
  await saveSession(email, host, cookies);
  return { cookies, user: await me(), created };
}

// Localhost Accounts switch (initAccounts in popup.js) runs here, not in the
// popup: the popup document dies on blur, which would cut the sequence off
// mid-way — dropping the staging-jar restore, or leaving localhost
// half-switched. The service worker runs it through. It shares the regular
// profile's jar, so the login lands there whatever the tab is — no storeId
// on the staging calls; the localhost writes use the tab's storeId, which
// the popup resolves (tabStoreId). The profile's own staging login is
// snapshotted first and put back in the finally (failed logins too); only
// the jar entries change — the account's session stays valid server-side,
// so the copy on localhost keeps working.
async function accountLogin({ host, email, password, basic }) {
  const before = await sessionCookies(host);
  try {
    const { cookies, user } = await storefrontLogin({
      host,
      email,
      password,
      basic,
    });
    // the account's real id and names: MCR keys its per-user cookies and
    // localStorage by user_id and shows the names, and locally only learns
    // them from the bns_dev_settings cookie
    if (!user?.user_id)
      throw new Error(`${host}: no user_id from /api/users/me`);
    const { user_id, first_name, last_name, full_name } = user;
    return { cookies, user: { user_id, first_name, last_name, full_name } };
  } finally {
    await setSession(host, before);
  }
}

// The region's real values for the settings MCR's local stage otherwise
// hardcodes (bns-web-member merges them over its defaults, see
// getDevSettings there): country, language, currency, site URLs. Public —
// no session, so it stays out of the jar. current_country also routes the
// dev server's /api proxy (its vite.config.ts)
async function regionSettings(host, basic) {
  const res = await fetch(
    `https://${host}/api/settings?k[]=current_country&k[]=current_language`,
    {
      signal: deadline(),
      credentials: "omit",
      headers: { Authorization: basic, Accept: "application/json" },
    },
  );
  const data = res.ok ? (await res.json()).data : null;
  if (!data?.current_country?.id || !data.current_language)
    throw new Error(`${host}: no current_country from /api/settings`);
  const country = { ...data.current_country };
  // global's ~1.6 KB list of countries would push the cookie toward its
  // 4 KB cap; MCR reads only id/name/currency_decimal off current_country2
  // and takes that list from all_countries
  delete country.countries;
  const language = data.current_language;
  return {
    current_country: country.id,
    current_language: language,
    current_country2: country,
    root_url: country.url,
    base_url: country.languages?.[language]?.url ?? country.url,
  };
}

// per-user tokens MCR mints from the session, keyed by user_id. On an MCR
// checkout that doesn't read bns_dev_settings every account shares the
// hardcoded TWSIJELK, so one left over from the previous account would
// silently act as that account
const TOKEN = /^token(Buyforyou|GameEngine|ProductSharing)_/;
const LOCAL = "http://localhost";

// account null = signed out on that region. Both staging calls finish
// before localhost is touched, so a failed switch leaves it as it was.
// Sequential on purpose: under Promise.all a failed settings fetch would end
// the switch while accountLogin() is still restoring the staging jar,
// letting the queue start the next login mid-restore
async function switchAccount({
  account,
  region,
  basic,
  storeId,
  origin,
  incognito,
}) {
  const host = `test-${region}.buynship.com`;
  const settings = await regionSettings(host, basic);
  const { cookies: session, user } = account
    ? await accountLogin({ host, ...account, basic })
    : { cookies: [] };
  const jar = await chrome.cookies.getAll({ domain: "localhost", storeId });
  for (const c of jar)
    if (
      SESSION_COOKIE.test(c.name) ||
      TOKEN.test(c.name) ||
      // rewritten below; also clears the per-key bns_dev_region /
      // _user_id / _*_name cookies older versions set
      c.name.startsWith("bns_dev_")
    )
      await chrome.cookies.remove({
        url: LOCAL + c.path,
        name: c.name,
        storeId,
      });
  // host-only on localhost, not Secure (the dev server is plain http)
  for (const c of session)
    await chrome.cookies.set({
      url: LOCAL + c.path,
      path: c.path,
      name: c.name,
      value: c.value,
      httpOnly: c.httpOnly,
      expirationDate: c.expirationDate,
      storeId,
    });
  const dev = (name, value) =>
    chrome.cookies.set({
      url: LOCAL,
      path: "/",
      name,
      value,
      storeId,
      expirationDate: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365,
    });
  // one JSON object keyed like MCR's window.BUYANDSHIP.settings, merged over
  // its stage defaults (src/services/index.ts). The region outlives
  // sign-out; the account's id and names don't. URI-encoded: JSON's commas
  // and quotes aren't cookie-safe, and names can hold spaces/CJK. A missing
  // name is "" so it shows empty rather than falling back to "Charlie"
  const identity = account && {
    user_id: user.user_id,
    user_first_name: user.first_name ?? "",
    user_last_name: user.last_name ?? "",
    user_full_name: user.full_name ?? "",
  };
  await dev(
    "bns_dev_settings",
    encodeURIComponent(JSON.stringify({ ...settings, ...identity })),
  );
  if (account) await dev("bns_dev_account", account.email);
  // every tab of this dev server that shares the jar, not only the popup's:
  // one left open keeps the old account and region on screen while its
  // requests go out as the new one. Same origin only — another port is
  // another project — and incognito tabs share one jar, regular ones another.
  // origin and incognito are the popup's, from the click: asked of the tab
  // now, it may have moved to another port or closed during the switch.
  // allSettled: one of these closing meanwhile doesn't fail a finished switch
  const tabs = await chrome.tabs.query({ url: "*://localhost/*" });
  await Promise.allSettled(
    tabs
      .filter(
        (t) => t.incognito === incognito && new URL(t.url).origin === origin,
      )
      .map((t) => chrome.tabs.reload(t.id)),
  );
}

// The WP Editor's login on one market host: skipped when the jar already
// holds a WordPress login cookie for the editor's username on that host,
// else the storefront login as the editor, with the batch's Google token
// (google) — replacing whoever that market was logged in as, with no
// restore (the editor must stay logged in while the tabs are edited). Each
// market's WordPress gives the account
// its own random username (seen 2026-11-05), so they're learned per host:
// this returns the username the login set, for editOnMarkets to save
// (and created, from storefrontLogin); until a host's is known every login
// cookie there counts as someone else's. url, not domain: a cookie
// WordPress set on a parent domain still decides who the page sees.
// Returns null for a login skipped on the jar's word, which the server may
// not share (it can drop a login the cookie still names): editOnMarkets
// comes back with trustJar false once the page shows no editor.
async function editorLogin(host, account, basic, google, trustJar = true) {
  const known = account.usernames?.[host];
  if (
    trustJar &&
    known &&
    (await chrome.cookies.getAll({ url: `https://${host}/` })).some(
      (c) => WP_LOGIN.test(c.name) && wpUsername(c.value) === known,
    )
  )
    return null;
  const { cookies, created } = await storefrontLogin({
    host,
    email: account.email,
    basic,
    google,
  });
  // the cookie this login set on the host, not any parent-domain one
  const cookie = cookies.find((c) => WP_LOGIN.test(c.name));
  return { username: cookie ? wpUsername(cookie.value) : null, created };
}

// WP Editor card (initWpEditor in popup.js): open the WordPress editor for
// one storefront page on every selected market, as background tabs right
// of the source tab, grouped. Here rather than in the popup for the same
// reason as switchAccount — the popup dies on blur, and the batch must
// finish. Each market logs in as the saved editor account first where it
// isn't already (editorLogin; once per host — hk's two pages share one)
// and then fetches its page (which carries the regular profile's cookies,
// so the admin bar comes back), every market at once: the logins share one
// Google sign-in (googleToken), asked for by the first market that needs
// it, so nothing has to be told apart between them. The tabs open
// afterwards, in EDIT_ORDER (grouped by language).
// Reply: { env, path, results }, one { market, post } or { market, error }
// result per page (hk twice). The message handler below also keeps it in
// storage.session for the next popup over that tab: a click away mid-batch
// closes this one before the reply lands.
// No editor is focused at the end — that closed the popup too, so its
// failures went unseen.
// ponytail: production fetches may meet Cloudflare's bot check — send the
// ua_rules.json token on them if "fetch failed" shows up there
async function editOnMarkets({
  env,
  markets,
  path,
  account,
  basic,
  tabId,
  windowId,
}) {
  const page = editPath(path);
  // the staging gate's header, sent even with the Basic Auth card off
  const stagingBasic = env === "staging" ? basic : undefined;
  // host → its editorLogin; "<host> again" → the one that didn't take the
  // jar's word, after a page there showed no editor
  const logins = new Map();
  const learned = {}; // host → the username its login set
  // the batch's one Google sign-in, back to the first market that needs a
  // login. A window closed unanswered fails every login waiting on it, and
  // isn't opened again for the rest
  let token;
  const targets = editTargets(env, markets, page);
  // once per host (hk's two pages share one); resolves null for a login
  // skipped on the jar's word
  const login = (host, trustJar = true) => {
    const key = trustJar ? host : `${host} again`;
    if (!logins.has(key))
      logins.set(
        key,
        editorLogin(
          host,
          account,
          stagingBasic,
          () => (token ??= googleToken(env, host, account.email)),
          trustJar,
        ).then(
          (done) => {
            if (done?.username) learned[host] = done.username;
            return done;
          },
          (e) => {
            // storefrontLogin's message leads with the host; the report
            // already says which market
            throw new Error(
              `login failed: ${e.message.replace(`${host}: `, "")}`,
            );
          },
        ),
      );
    return logins.get(key);
  };
  const pages = await Promise.all(
    targets.map(async ({ market, url }) => {
      const { host } = new URL(url);
      const fetchPage = async () => {
        try {
          const res = await fetch(`${url}?format=json`, {
            credentials: "include",
            headers: stagingBasic ? { Authorization: stagingBasic } : {},
            signal: deadline(),
          });
          // a 404 has no admin bar either; anything else is worth reporting
          if (!res.ok && res.status !== 404)
            return { market, error: `fetch failed: HTTP ${res.status}` };
          const body = await res.text();
          const link = editLink(body, new URL(url).origin);
          if (link) return { market, link };
          // no admin bar = WordPress doesn't see an editor despite the login
          // (e.g. the account isn't one on that market's site — each market
          // is its own WordPress); a bar without an Edit item = no post at
          // this path there
          return {
            market,
            error: adminBar(body) ? "no page" : "not logged in",
          };
        } catch (e) {
          return { market, error: `fetch failed: ${e.message}` };
        }
      };
      try {
        let done = await login(host);
        let seen = await fetchPage();
        // the jar's cookie named the editor and the page shows none: the
        // server dropped that login. Logged in for real, the page is asked
        // once more
        if (!done && seen.error === "not logged in") {
          done = await login(host, false);
          seen = await fetchPage();
        }
        // the address had no account on this market, so no editor either:
        // the storefront's Google login signs an unknown address up
        return done?.created && seen.error === "not logged in"
          ? {
              market,
              error:
                "no editor account here: Google sign-in created a customer account",
            }
          : seen;
      } catch (e) {
        return { market, error: e.message };
      }
    }),
  );
  // the source tab may have closed mid-batch: the editors then go to the
  // end of the window rather than the whole run (report, learned
  // usernames) being lost.
  // ponytail: a closed window still fails the run — windowId is gone too
  const source = await chrome.tabs.get(tabId).catch(() => null);
  const opened = [];
  for (const p of pages)
    if (p.link)
      opened.push(
        await chrome.tabs.create({
          url: p.link,
          active: false,
          windowId,
          index: source ? source.index + 1 + opened.length : undefined,
        }),
      );
  // saved once, after every login has settled: per-login writes to the
  // one storage key would race and drop each other's. Not if the account
  // was replaced or forgotten mid-batch
  if (Object.keys(learned).length) {
    const { wpeAccount } = await chrome.storage.local.get("wpeAccount");
    if (wpeAccount?.email === account.email)
      await chrome.storage.local.set({
        wpeAccount: {
          ...wpeAccount,
          usernames: { ...wpeAccount.usernames, ...learned },
        },
      });
  }
  const report = {
    env,
    path: page,
    results: pages.map(({ market, link, error }) =>
      link
        ? { market, post: new URL(link).searchParams.get("post") }
        : { market, error },
    ),
  };
  if (opened.length) {
    const groupId = await chrome.tabs.group({
      tabIds: opened.map((t) => t.id),
      createProperties: { windowId },
    });
    await chrome.tabGroups.update(groupId, {
      title: `WP edit · ${page} · ${env}`,
    });
  }
  return report;
}

// One job at a time across every popup: two logins through the one
// staging jar snapshot and restore each other's session, leaving the
// profile signed in as the test account (reproduced 2026-10 with a second
// login fired mid-way through the first). A queue in the popup can't cover
// it — each popup opening starts a fresh one. The WP Editor batch shares
// the queue: it reads the same staging jar.
// A popup reopened mid-batch doesn't know one is running; its click joins
// the identical batch already queued or running instead of opening every
// editor twice. In memory only, so a worker restart can't leave it stuck.
const JOBS = { switchAccount, editOnMarkets };
let jobQueue = Promise.resolve();
const editBatches = new Map(); // request JSON → its run
// tabId → the WP Editor batch whose report that tab is waiting for: the
// last one started from it, until the tab navigates (onUpdated above). A
// batch keeps its report only if it is still that one when it ends — so
// not one the tab left, nor one overtaken by a later run from the same tab.
// In memory like the queue (a restarted worker has no batch left to
// finish), and compared with no await before the write: as a claim in
// storage, the next run re-made it for the old batch to read back, and a
// navigation could land between the read and the write (review 2026-11-12)
const wpeWaiting = new Map();
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  // the popup's code screen: a typed code, or null to cancel the login
  if (msg?.loginCode !== undefined) return void answer?.(msg.loginCode);
  // the ⚙️ Gmail switch: here, not in the popup, which Google's consent
  // window closes mid-way
  if (msg?.gmailSwitch !== undefined) {
    gmailSwitch(msg.gmailSwitch)
      .catch((e) => chrome.storage.session.set({ gmailFail: e.message }))
      .then(() => sendResponse({}));
    return true;
  }
  const name = Object.keys(JOBS).find((k) => msg?.[k]);
  if (!name) return;
  // the account without its learned usernames: a run saves them, so a
  // popup reopened before the next click sends them along
  const { email } = msg[name].account ?? {};
  const key =
    name === "editOnMarkets" &&
    JSON.stringify({ ...msg[name], account: { email } });
  let run = key && editBatches.get(key);
  if (!run) {
    run = jobQueue.then(() => JOBS[name](msg[name]));
    if (key) {
      const { tabId } = msg[name];
      const batch = run.then(async (report) => {
        if (wpeWaiting.get(tabId) === batch) {
          wpeWaiting.delete(tabId);
          await chrome.storage.session.set({ [wpeReportKey(tabId)]: report });
        }
        return report;
      });
      run = batch;
    }
    jobQueue = run.catch(() => {});
    if (key) {
      editBatches.set(key, run);
      jobQueue.then(() => editBatches.delete(key));
    }
  }
  if (key) {
    // the click, whether it started the batch or joined it: the tab's last
    // report goes (a popup reopened mid-batch would restore it as this
    // run's result), and this batch is the one the tab waits for
    wpeWaiting.set(msg[name].tabId, run);
    chrome.storage.session.remove(wpeReportKey(msg[name].tabId));
  }
  if (name === "switchAccount") {
    // How it ended, for whichever popup is open then — after a code, mostly
    // not the one that asked (initAccounts shows a failure once). A slot
    // per cookie store: the regular and the incognito localhost each have
    // their own card
    const slot = `acctFail:${msg[name].storeId}`;
    run.then(
      () => chrome.storage.session.remove(slot),
      (e) => chrome.storage.session.set({ [slot]: e.message }),
    );
  }
  run.then(
    (result) => sendResponse({ ok: true, result }),
    (e) => sendResponse({ error: e.message }),
  );
  return true; // sendResponse is called after the handler returns
});

// A login waiting for its code lives in this worker (answer, above): one
// that starts has none, so a loginWait or a badge still there is a
// stopped worker's
chrome.storage.session.remove(["loginWait", "gmailAsking"]);
chrome.action.setBadgeText({ text: "" });

// --- Test Shipments (popup.js initShipments) -------------------------------
// The card's requests are sent from inside the tab: same origin as the
// site's own calls, so they carry that tab's login — an incognito tab's own
// jar — and the Basic Auth the browser already holds, and on localhost they
// go through the dev server's /api proxy. One after another, stopping at
// the first that fails. Resolves to one { ok, data, error } per request sent.
// `origin` is the site the popup unlocked the card for: a tab is named by
// id, and one that has since moved on — to production, say, where the
// declaration is a member's real one — must get nothing. Checked in the
// page, so by the very document that would send.
async function inTab(tabId, origin, requests) {
  const [{ result } = {}] = await chrome.scripting.executeScript({
    target: { tabId },
    func: async (origin, requests) => {
      if (location.origin !== origin)
        return [
          {
            ok: false,
            error: `This tab is now on ${location.host} — reopen the popup.`,
          },
        ];
      const out = [];
      for (const { method, path, body } of requests) {
        try {
          const res = await fetch(path, {
            method,
            signal: AbortSignal.timeout(20_000),
            headers: {
              Accept: "application/json",
              ...(body && { "Content-Type": "application/json" }),
            },
            body: body && JSON.stringify(body),
          });
          const text = await res.text();
          // a 2xx alone isn't success: a dev server that isn't the member
          // centre, or a redirect to a login page, answers 200 with HTML.
          // Every answer of the API's is wrapped in { data }
          let ok = false;
          try {
            ok = res.ok && JSON.parse(text).data != null;
          } catch {
            // not JSON
          }
          out.push({ ok, status: res.status, text });
        } catch (e) {
          out.push({ ok: false, error: e.message });
        }
        if (!out.at(-1).ok) break;
      }
      return out;
    },
    args: [origin, requests],
  });
  if (!result) throw new Error("This page didn't answer — reload it.");
  // parsed here, not in the page: a result crosses to the worker with its
  // object keys sorted, which would lose the order the site lists its
  // warehouses in
  return result.map(({ ok, status, text, error }) => {
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // not JSON: an HTML error page, or no body at all
    }
    return {
      ok,
      data: json?.data,
      error: ok
        ? null
        : (error ??
          json?.error?.message ??
          (status < 300
            ? `HTTP ${status}, but not the API's answer — is this the right server?`
            : `HTTP ${status}`)),
    };
  });
}
// The market's warehouses and an item category, for the card's Create tab
async function shipmentOptionsJob({ tabId, origin }) {
  const [res] = await inTab(tabId, origin, [
    { method: "GET", path: SHIPMENT_SETTINGS },
  ]);
  if (!res.ok) throw new Error(res.error);
  return shipmentOptions(res.data);
}
// Create or Update, run here rather than in the popup: the popup dies on
// blur, and a click on the page mid-run would skip the reload and forget
// the tracking number of a shipment that was just declared. Whatever
// reached the server is remembered — the last ten per site, newest first:
// the newest opens the Update field, and a remembered number entered there
// brings its status and weight — and the tab reloaded to show it, a create
// whose status change failed included: that shipment exists, at publish.
async function shipmentJob({ tabId, origin, create, trackno, status, weight }) {
  const results = await inTab(
    tabId,
    origin,
    shipmentRequests({ create, trackno, status, weight }),
  );
  const { host } = new URL(origin);
  const failed = results.find((r) => !r.ok);
  const sent = results.filter((r) => r.ok).length;
  if (sent) {
    const set = !failed && !(create && status === "publish");
    const now = set
      ? { trackno, status, weight }
      : { trackno, status: "publish", weight: "" };
    const { shipMade = {} } = await chrome.storage.local.get("shipMade");
    shipMade[host] = [
      now,
      ...(shipMade[host] ?? []).filter((s) => s.trackno !== trackno),
    ].slice(0, 10);
    await chrome.storage.local.set({ shipMade });
    await chrome.tabs.reload(tabId);
  }
  if (failed)
    throw new Error(
      sent
        ? `${trackno} was declared, but its status was not set: ${failed.error}`
        : failed.error,
    );
}
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const run = msg?.shipment
    ? shipmentJob(msg.shipment)
    : msg?.shipmentOptions
      ? shipmentOptionsJob(msg.shipmentOptions)
      : null;
  if (!run) return;
  run.then(
    (result) => sendResponse({ ok: true, result }),
    (e) => sendResponse({ error: e.message }),
  );
  return true; // sendResponse is called after the handler returns
});

// --- Langkey Finder (popup.js initLangkey, the keyboard shortcut) ---------
// Opens the finder's panel on a member-centre tab, or closes it if it's
// up. langkey.js goes into the page's MAIN world — vue-i18n is only
// reachable there — and on demand rather than as a manifest content
// script: it is wanted on one tab a few times a day, not on every page
// load. langkey-routes.js goes in first: the panel asks it which pages a
// key is on. Named by tab id, so an incognito tab works from the regular
// profile. Resolves to { open } or { error }.
async function toggleLangkey(tabId) {
  const { theme = "system" } = await chrome.storage.local.get("theme");
  const run = (inject) =>
    chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      ...inject,
    });
  await run({ files: ["langkey-routes.js", "langkey.js"] });
  const [{ result }] = await run({
    func: (theme) => window.__bnsLangkey.toggle(theme),
    args: [theme],
  });
  // toggle() threw in the page (Chrome resolves with no result): an error
  // the card can show, rather than a popup that closes on nothing
  return result ?? { error: "the finder couldn't start — reload the page" };
}
// Runs func in every member-centre tab, where a finder may be up.
async function eachFinder(func, args = []) {
  for (const tab of await chrome.tabs.query({})) {
    if (!onMcr(tab)) continue;
    chrome.scripting
      .executeScript({ target: { tabId: tab.id }, world: "MAIN", func, args })
      .catch(() => {}); // a discarded or still-loading tab: nothing is up
  }
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  // The theme is read once at open, so a pick in the popup's toggle is
  // pushed to every finder already up. `?.` twice: a page may hold no
  // finder, or one injected before this method existed (the first copy
  // stays).
  if (changes.theme)
    eachFinder(
      (theme) => window.__bnsLangkey?.theme?.(theme),
      [changes.theme.newValue ?? "system"],
    );
  // Unticking the card turns the tool off, so a finder left up goes too:
  // the shortcut could no longer close it. toggle() opens one when none is
  // up, hence the check for the panel first.
  if (changes.showLangkey && !changes.showLangkey.newValue)
    eachFinder(() => {
      if (document.getElementById("__bns_langkey"))
        window.__bnsLangkey?.toggle();
    });
});
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg?.langkey) return;
  toggleLangkey(msg.langkey).then(sendResponse, (e) =>
    sendResponse({ error: e.message }),
  );
  return true;
});
// The shortcut grants activeTab on whatever tab is in front, so
// the scope check is ours to make: without it langkey.js would land on any
// site.
function onMcr(tab) {
  if (!/^https?:/.test(tab?.url ?? "")) return false;
  const url = new URL(tab.url);
  return hostInScope(url.hostname, SCOPE) && isMcrPath(url.pathname);
}
// The shortcut is Chrome's own command, rebound at
// chrome://extensions/shortcuts (the card shows the binding and links
// there): an extension can't rebind its command, and a keydown listener of
// ours — prototyped on branch prototype/langkey-open — is heard
// only while the page has focus and has to sit on every BNS page.
// The shortcut is dead while the card is unticked under ⚙️ Optional cards
// (user call): hiding the card turns the tool off. Chrome keeps
// the binding either way; an extension can't unbind its own command.
async function langkeyCommand(tab) {
  const { showLangkey } = await chrome.storage.local.get("showLangkey");
  return showLangkey && onMcr(tab) ? toggleLangkey(tab.id) : null;
}
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "toggle-langkey") langkeyCommand(tab).catch(console.error);
});

// Debug trace: logs every Basic Auth rule match (injections AND exclusions)
// in the service worker console — chrome://extensions → this card →
// "service worker".
// onRuleMatchedDebug only exists for unpacked extensions, hence the guard —
// which also keeps packed installs from re-fetching rules.json on every
// service-worker wake. The event only carries the rule id, so look the
// action up in rules.json — labels stay honest no matter which rules get
// added later.
if (dnr.onRuleMatchedDebug) {
  const ruleActionById = fetch(chrome.runtime.getURL("rules.json"))
    .then((res) => res.json())
    .then((rules) => new Map(rules.map((r) => [r.id, r.action.type])));

  dnr.onRuleMatchedDebug.addListener(async (info) => {
    // the "ua" ruleset matches every request and reuses rule ids
    if (info.rule.rulesetId !== RULESET) return;
    const action = (await ruleActionById).get(info.rule.ruleId);
    const what = action === "modifyHeaders" ? "INJECTED" : "excluded";
    console.log(what, info.request.method, info.request.url);
  });
}
