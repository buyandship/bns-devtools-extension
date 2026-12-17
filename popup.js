const RULESET = "rules";
const UA_RULESET = "ua"; // Cloudflare bypass (ua_rules.json)
const $ = (sel) => document.querySelector(sel);

// --- Current site: which tools can even touch the active tab -------------
// Shared by every card and the hero; each init awaits siteReady before
// rendering, so SITE is always set inside the render functions.
let SITE;
const siteReady = (async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // activeTab makes tab.url readable on any http(s) tab once the popup
  // opens (so the hero can name non-BNS hosts); chrome:// pages stay
  // undefined, hence the guard
  const url = /^https?:/.test(tab?.url ?? "") ? new URL(tab.url) : null;
  // in scope = any host in manifest.json host_permissions (single source
  // of truth), matched by site-scope.js
  const isBns =
    !!url &&
    hostInScope(url.hostname, chrome.runtime.getManifest().host_permissions);
  const market = isBns ? marketFor(url.hostname) : { env: null, market: null };
  SITE = {
    tabId: tab?.id,
    windowId: tab?.windowId,
    incognito: !!tab?.incognito,
    url, // URL object; null off http(s) (chrome:// pages)
    host: url?.host ?? null,
    origin: isBns ? url.origin : null,
    isBns,
    isLocal: url?.hostname === "localhost",
    // which Basic Auth rule covers this host (site-scope.js, null = none)
    authRule: url ? authRuleFor(url.hostname) : null,
    // Build Version badge scope: test-* staging + production storefronts,
    // never localhost (badgeCovers, site-scope.js) nor /wp-admin (the
    // manifest's exclude_matches keeps the content script off it)
    badgeCovered:
      isBns &&
      badgeCovers(url.hostname) &&
      !url.pathname.startsWith("/wp-admin"),
    // which market + environment the tab is on (marketFor, site-scope.js)
    market,
    // WP Editor scope: a storefront page on a known market — never
    // localhost, nor /wp-admin (no page to fan out from). Incognito tabs
    // are locked separately (SITE.incognito)
    wpeCovered:
      ["staging", "production"].includes(market.env) &&
      !url.pathname.startsWith("/wp-admin"),
    // Langkey Finder scope: a member-centre page (isMcrPath, site-scope.js)
    // on any in-scope host — localhost's dev server, staging, production
    mcr: isBns && isMcrPath(url.pathname),
  };
})();

// one Market Switcher chip: flag over code
function marketChip(code, flag) {
  const b = document.createElement("button");
  b.textContent = code;
  b.dataset.code = code;
  b.dataset.flag = flag; // drawn by the ::before in popup.html
  return b;
}

// the active tab's cookie jar: incognito tabs keep a separate one, and the
// popup itself always runs in the regular profile — without an explicit
// storeId, chrome.cookies would read/write the regular jar even for an
// incognito tab
async function tabStoreId() {
  await siteReady;
  return (await chrome.cookies.getAllCookieStores()).find((s) =>
    s.tabIds.includes(SITE.tabId),
  )?.id;
}

// The market checkboxes of a card that acts on several markets at once (WP
// Editor, Staging Version): the flag beside each code, ticked = included —
// see .region in popup.html. toggled(code, checked) on every change.
function marketBoxes(grid, toggled) {
  for (const [code, flag] of MARKETS) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.dataset.code = code;
    box.onchange = () => toggled(code, box.checked);
    const l = document.createElement("label");
    l.className = "ck";
    l.dataset.flag = flag; // drawn by the ::before in popup.html
    if (code.length > 2) l.style.gridColumn = "span 2"; // "global"
    l.append(box, code);
    grid.append(l);
  }
}

// grey out + freeze a card whose tool cannot affect the current site: .na
// shrinks it to a slim row (popup.html) that initCards won't open, and its
// status line names where the tool does work instead of the tool's state
function lockCard(card) {
  card.classList.add("na");
  for (const el of card.querySelectorAll("input, button, select"))
    el.disabled = true;
}

// A card's status slot (the .hint under its controls): help text at rest,
// progress during a run, or a failure — red and scrolled into view, since
// the slot sits at the card's bottom, often below the fold.
function say(el, text, err = false) {
  el.textContent = text;
  el.classList.toggle("err", err);
  if (err) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// One status strip for the whole popup: green dot + host when at least one
// tool is running on the current site (the locked cards below explain the
// rest); the sub line only appears on non-BNS tabs to say why everything
// is grey. Reads the live toggles (card summaries plus the settings menu's
// Event Console and Onboarding page), so whatever updates one of them calls
// this afterwards.
function renderHero() {
  $("#hero-host").textContent = SITE.host ?? "this tab";
  if (!SITE.isBns) {
    $("#hero").className = "hero oos";
    $("#hero-sub").textContent = "not a BNS site — extension inactive";
    return;
  }
  // new cards: add your toggle here — auth needs the per-rule check, so
  // this can't be a generic "summary .switch input" scan. (The Market
  // Switcher has no toggle: it navigates, it is never "on".)
  const anyActive =
    ($("#master").checked &&
      SITE.authRule &&
      $(`[data-rule="${SITE.authRule}"]`).checked) ||
    $("#ec").checked ||
    $("#ab-toggle").checked ||
    $("#set-ob").checked ||
    // badge toggle only counts on hosts the badge covers
    ($("#bv-toggle").checked && SITE.badgeCovered);
  $("#hero").className = anyActive ? "hero ok" : "hero";
  $("#hero-sub").textContent = "";
}

// --- Basic Auth: inject credentials on staging hosts via DNR ruleset ---
async function initAuth() {
  const scopeInputs = () => [...document.querySelectorAll("[data-rule]")];

  const [rules, enabledRulesets, disabled] = await Promise.all([
    fetch(chrome.runtime.getURL("rules.json")).then((r) => r.json()),
    chrome.declarativeNetRequest.getEnabledRulesets(),
    chrome.declarativeNetRequest.getDisabledRuleIds({ rulesetId: RULESET }),
    siteReady,
  ]);
  const initialOn = enabledRulesets.includes(RULESET);

  function renderAuth(on) {
    $("#auth").classList.toggle("off", !on);
    const scopes = scopeInputs()
      .filter((i) => i.checked)
      .map((i) => i.dataset.label);
    $("#summary").textContent = SITE.authRule
      ? `${on ? "" : "off — "}${scopes.join(", ") || "no scopes"}`
      : "localhost · test-* only";
    renderHero();
  }

  for (const r of rules.filter((r) => r.action.type === "allow")) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = r.condition.urlFilter;
    $("#chips").append(chip);
  }

  $("#master").checked = initialOn;
  for (const input of scopeInputs()) {
    input.checked = !disabled.includes(Number(input.dataset.rule));
    input.onchange = async () => {
      await chrome.declarativeNetRequest.updateStaticRules({
        rulesetId: RULESET,
        [input.checked ? "enableRuleIds" : "disableRuleIds"]: [
          Number(input.dataset.rule),
        ],
      });
      // mirrored for bg.js: DNR forgets disabled rules on every update, and
      // the write also triggers bg.js's toolbar icon refresh
      await chrome.storage.local.set({
        authDisabledRules: scopeInputs()
          .filter((i) => !i.checked)
          .map((i) => Number(i.dataset.rule)),
      });
      renderAuth($("#master").checked);
    };
  }

  $("#master").onchange = async (e) => {
    const on = e.target.checked;
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      on ? { enableRulesetIds: [RULESET] } : { disableRulesetIds: [RULESET] },
    );
    // same mirror as the scope switches (bg.js restoreRulesets / refreshAll)
    await chrome.storage.local.set({ authOn: on });
    renderAuth(on);
  };

  if (!SITE.authRule) lockCard($("#auth"));
  renderAuth(initialOn);
}

// --- A/B Experiments: local_rand_0to9_force override cookie on the active BNS tab ---
async function initAb() {
  // the storefronts (2024/2023/2019/member) read this testing override first and
  // leave the real local_rand_0to9 tracking the BE X-Rand-Group value — writing
  // local_rand_0to9 directly gets overwritten on the next request when logged in
  const COOKIE = "local_rand_0to9_force";
  const RAND = "local_rand_0to9";
  await siteReady;
  const abOrigin = SITE.origin;
  const storeId = abOrigin ? await tabStoreId() : undefined;

  const seg = $("#ab-seg");
  for (let n = 0; n < 10; n++) {
    const b = document.createElement("button");
    b.textContent = n;
    b.onclick = () => setBucket(String(n));
    seg.append(b);
  }

  async function setBucket(value) {
    if (!abOrigin) return;
    await chrome.cookies.set({
      url: abOrigin,
      name: COOKIE,
      value,
      path: "/",
      storeId,
      // 365 days, matching the storefronts' own cookie — a session cookie
      // would silently unpin the bucket on browser restart
      expirationDate: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365,
    });
    await chrome.tabs.reload(SITE.tabId);
    renderAb(value);
  }

  // value: cookie string, or null when unset / no BNS tab
  function renderAb(value) {
    $("#ab").classList.toggle("off", value === null);
    $("#ab-toggle").checked = value !== null;
    [...seg.children].forEach((b) =>
      b.classList.toggle("on", b.textContent === value),
    );
    // renderHero last: it reads the live #ab-toggle state, so the update
    // above must land first
    renderHero();
  }

  $("#ab-toggle").onchange = async (e) => {
    if (!abOrigin) {
      e.target.checked = false;
      return;
    }
    if (e.target.checked) {
      // pin the server-assigned bucket, so switching on changes nothing
      // until a digit is picked (0 when the tab has none)
      const rand = await chrome.cookies.get({
        url: abOrigin,
        name: RAND,
        storeId,
      });
      await setBucket(/^\d$/.test(rand?.value) ? rand.value : "0");
    } else {
      await chrome.cookies.remove({ url: abOrigin, name: COOKIE, storeId });
      await chrome.tabs.reload(SITE.tabId);
      renderAb(null);
    }
  };

  if (!abOrigin) {
    $("#ab-summary").textContent = "BNS sites only";
    lockCard($("#ab"));
    renderAb(null);
    return;
  }
  const get = (name) => chrome.cookies.get({ url: abOrigin, name, storeId });
  const [cookie, rand] = await Promise.all([get(COOKIE), get(RAND)]);
  // read-only readout of the server-assigned bucket. Deliberately never
  // "=4 → 7" while forcing: forcing doesn't change this cookie, and the
  // toggle + orange digit already show the forced bucket
  $("#ab-summary").textContent = rand
    ? `${RAND}=${rand.value}`
    : `${RAND} unset`;
  renderAb(cookie ? cookie.value : null);
}

// --- Build Version: repo/version badge, test-* staging + storefronts ---
async function initBadge() {
  const [{ buildBadge, badgeLayout }] = await Promise.all([
    chrome.storage.local.get({ buildBadge: true, badgeLayout: "corner" }),
    siteReady,
  ]);
  const covered = SITE.badgeCovered;
  // read only when not covered: in scope on a host the badge covers, the
  // one reason left is /wp-admin
  const onWpAdmin = SITE.isBns && badgeCovers(SITE.url.hostname);
  // the tab's detected version, e.g. "2024: v166". No answer at all means
  // the content script isn't there: Chrome doesn't inject into tabs opened
  // before the extension was installed or updated
  const version = covered
    ? await chrome.tabs
        .sendMessage(SITE.tabId, "bv-version")
        .then((r) => (r ? `${r.repo}: ${r.version}` : "no build found"))
        .catch(() => "reload to detect")
    : null;

  function renderBadge(on) {
    $("#bv").classList.toggle("off", !on);
    $("#bv-summary").textContent = covered
      ? `${on ? "" : "off — "}${version}`
      : onWpAdmin
        ? "not on /wp-admin"
        : "staging · production only";
    renderHero();
  }

  $("#bv-toggle").checked = buildBadge;
  $("#bv-toggle").onchange = async (e) => {
    await chrome.storage.local.set({ buildBadge: e.target.checked });
    renderBadge(e.target.checked);
  };

  for (const b of $("#bv-seg").children) {
    b.classList.toggle("on", b.dataset.layout === badgeLayout);
    b.onclick = async () => {
      await chrome.storage.local.set({ badgeLayout: b.dataset.layout });
      for (const x of $("#bv-seg").children) x.classList.toggle("on", x === b);
    };
  }

  if (!covered) lockCard($("#bv"));
  renderBadge(buildBadge);
}

// --- Market Switcher: open this path on another market / environment ---
// Layout chosen 2026-09 from three prototypes (chip grid / market × env
// matrix / select + two env buttons): environment segment, then one chip
// per market. The orange chip is where this tab is *now* — like the A/B
// card's digit, not a selection — and is absent while the segment shows
// the other environment. A plain click navigates the tab and closes the
// popup: every other card captured the old host at init (the A/B card's
// cookie origin, the hero, the lock states), so a popup left open would
// be half stale.
async function initMarkets() {
  await siteReady;
  const seg = $("#mkt-env");
  const grid = $("#mkt-grid");
  const hint = $("#mkt-hint");
  const HINT = hint.textContent;
  const url = SITE.url;
  const here = SITE.market;
  let env = here.env === "production" ? "production" : "staging";
  const dest = (e, code) => marketUrl(e, code, url);

  function paint() {
    for (const b of seg.children)
      b.classList.toggle("on", b.dataset.env === env);
    for (const b of grid.children)
      b.classList.toggle(
        "on",
        env === here.env && b.dataset.code === here.market,
      );
    $("#mkt-summary").textContent = !SITE.isBns
      ? "BNS sites only"
      : here.env === "local"
        ? `localhost · ${url.pathname}`
        : here.env
          ? `${here.env} · ${here.market} · ${url.pathname}`
          : `${url.host} · ${url.pathname}`;
  }

  for (const b of seg.children)
    b.onclick = () => {
      env = b.dataset.env;
      paint();
    };
  for (const [code, flag] of MARKETS) {
    const b = marketChip(code, flag);
    if (SITE.isBns) {
      b.onmouseenter = () => (hint.textContent = dest(env, code));
      b.onmouseleave = () => (hint.textContent = HINT);
    }
    b.onclick = async (e) => {
      const href = dest(env, code);
      if (e.metaKey || e.ctrlKey) {
        // background tab beside this one, in this tab's window — the popup
        // runs in the regular profile, so the default "current window"
        // would be wrong over an incognito window (see initAb)
        await chrome.tabs.create({
          url: href,
          active: false,
          openerTabId: SITE.tabId,
          windowId: SITE.windowId,
        });
        return;
      }
      await chrome.tabs.update(SITE.tabId, { url: href });
      window.close();
    };
    grid.append(b);
  }
  paint();
  if (!SITE.isBns) lockCard($("#mkt"));
}

// --- Localhost Accounts: sign localhost (MCR dev server) in as a staging account ---
// A click logs the account in on test-<region>.buynship.com (bg.js
// storefrontLogin): with the session saved from its last login there if the
// server still takes it, else its password (a bns_customer account, saved
// with one), Google's sign-in window (a real Google address, saved as one)
// or a code mailed to it (any other — the code screen, initCode, asks for
// it). Each row says which a click will be: ⚡ at once, G Google's window
// first, ✉ a code first. fetch can't read Set-Cookie, so the session is
// picked up from this profile's staging jar and copied onto localhost — the
// scripts/derive-local-auth.mjs trick from bns-web-member, live. The
// profile's own staging login is snapshotted first and put back after, so
// only localhost changes (2026-10; signing staging tabs in too was tried
// and dropped). The dev server's Vite
// proxy forwards the cookies to the backend named by current_country in
// bns_dev_settings (bns-web-member vite.config.ts), which also carries the
// region's language/currency/URLs and the account's id and names for MCR's
// stage settings; without the cookie it uses .env.stage.
// Like the Market Switcher this is an action, not a state: no toggle, and
// absent from renderHero's anyActive.
async function initAccounts() {
  // ponytail: .env.stage's committed region; reading the dev server's real
  // default would need an endpoint on it
  const DEFAULT_REGION = "hk";
  const HINT = $("#acct-msg").textContent;

  const [{ accounts: saved, sessions: kept }, rules] = await Promise.all([
    // sessions: email → host → the login bg.js kept (saveSession)
    chrome.storage.local.get({ accounts: [], sessions: {} }),
    fetch(chrome.runtime.getURL("rules.json")).then((r) => r.json()),
    siteReady,
  ]);
  let accounts = saved;
  let sessions = kept;
  // the staging gate's credentials: rule 4 is the test-* scope
  // (authRuleFor in site-scope.js). Sent explicitly so login works even
  // with the Basic Auth card switched off
  const BASIC = rules.find((r) => r.id === 4).action.requestHeaders[0].value;
  const storeId = SITE.isLocal ? await tabStoreId() : undefined;
  const msg = (text, err) => say($("#acct-msg"), text, err);

  // who the tab is signed in as, from its own jar (incognito-correct, and
  // a cleared jar reads as signed out)
  async function current() {
    if (!SITE.isLocal) return { email: null, region: DEFAULT_REGION };
    const jar = await chrome.cookies.getAll({ domain: "localhost", storeId });
    const val = (name) => jar.find((c) => c.name === name)?.value ?? null;
    const signedIn = jar.some((c) => SESSION_COOKIE.test(c.name));
    let region = null;
    try {
      region = JSON.parse(
        decodeURIComponent(val("bns_dev_settings")),
      )?.current_country;
    } catch {} // absent or malformed: the dev server's default
    return {
      email: signedIn ? val("bns_dev_account") : null,
      region: region ?? DEFAULT_REGION,
    };
  }
  let state = await current();

  // account null = signed out on that region. The whole switch — staging
  // login, localhost cookies, reload — runs in bg.js (switchAccount), so it
  // completes even if this popup closes mid-way; this only reports back
  async function run(account, region) {
    msg(
      account
        ? `Signing in ${account.email} on test-${region}…`
        : `Signing out of localhost (region ${region})…`,
    );
    const reply = await chrome.runtime
      .sendMessage({
        switchAccount: {
          account,
          region,
          basic: BASIC,
          storeId,
          // which tabs to reload, as of this click — not the tab's id: it
          // may be elsewhere by the time the switch gets there
          origin: SITE.origin,
          incognito: SITE.incognito,
        },
      })
      .catch((e) => ({ error: e.message }));
    if (!reply?.ok) {
      render(); // the region dropdown goes back to where localhost still is
      msg(`⚠ ${reply?.error ?? "no reply from bg.js"}`, true);
      return;
    }
    state = await current();
    render();
    msg(reply.result.note ?? HINT);
  }
  // clicks queue so the status line follows them in order (bg.js
  // serializes the switches themselves, across popups). pick reads state
  // when its turn comes, not at click time — a click made mid-switch would
  // otherwise undo that switch
  let chain = Promise.resolve();
  const apply = (pick) => (chain = chain.then(() => run(...pick())));

  function render() {
    // blank off localhost: the locked card has no region to show
    region.value = SITE.isLocal ? state.region : "";
    $("#acct-list").replaceChildren(
      ...accounts.map((a) => {
        const row = document.createElement("div");
        row.className = "acct-row";
        const use = document.createElement("button");
        use.className = "use";
        // what the click costs, on the region picked
        const kept = sessions[a.email]?.[`test-${state.region}.buynship.com`];
        const glyph = document.createElement("span");
        glyph.className = "glyph";
        const [mark, cost] = a.password
          ? ["⚡", "Signs in at once: password"]
          : kept
            ? ["⚡", "Signs in at once: logged in within the last 30 days"]
            : a.google
              ? [
                  "G",
                  "Opens Google's sign-in window first — it takes the focus, so this popup closes",
                ]
              : ["✉", "Mails a code to the account first"];
        glyph.textContent = mark;
        use.title = cost;
        use.append(glyph, a.email);
        use.classList.toggle("on", a.email === state.email);
        use.onclick = () => apply(() => [a, state.region]);
        const del = document.createElement("button");
        del.className = "del";
        del.textContent = "✕";
        del.title = `Forget ${a.email}`;
        del.onclick = async () => {
          accounts = accounts.filter((x) => x !== a);
          delete sessions[a.email]; // its kept logins go with it
          await chrome.storage.local.set({ accounts, sessions });
          render();
        };
        row.append(use, del);
        return row;
      }),
    );
    $("#acct-summary").textContent = !SITE.isLocal
      ? "localhost only"
      : `${state.email ?? "signed out"} · ${state.region}`;
  }

  // a dropdown, not the Market Switcher's flag grid: identical grids got
  // each other's clicks (see .region in popup.html)
  const region = $("#acct-region");
  for (const [code, flag] of MARKETS)
    region.append(
      new Option(`${flag} ${code} · test-${code}.buynship.com`, code),
    );
  region.onchange = () => {
    const code = region.value; // now: a queued pick would read a later choice
    // switching region keeps the account (it re-logs in over there)
    apply(() => [accounts.find((a) => a.email === state.email) ?? null, code]);
  };
  $("#acct-out").onclick = () => apply(() => [null, state.region]);
  // an account's kind is which box is ticked: bns_customer accounts log in
  // with their password, a real Google address with Google, every other
  // (neither ticked) by emailed code. Never both: ticking one clears the
  // other, and the password with its box
  const showPass = () => {
    $("#acct-pwrow").hidden = !$("#acct-haspw").checked;
    $("#acct-pass").required = $("#acct-haspw").checked;
    if (!$("#acct-haspw").checked) $("#acct-pass").value = "";
  };
  $("#acct-haspw").onchange = () => {
    if ($("#acct-haspw").checked) $("#acct-google").checked = false;
    showPass();
  };
  $("#acct-google").onchange = () => {
    if ($("#acct-google").checked) $("#acct-haspw").checked = false;
    showPass();
  };
  $("#acct-add").onsubmit = async (e) => {
    e.preventDefault();
    const email = $("#acct-email").value.trim();
    // re-adding an email replaces it: how an account's kind is changed
    accounts = [
      ...accounts.filter((a) => a.email !== email),
      $("#acct-haspw").checked
        ? { email, password: $("#acct-pass").value }
        : $("#acct-google").checked
          ? { email, google: true }
          : { email },
    ];
    await chrome.storage.local.set({ accounts });
    e.target.reset();
    showPass();
    render();
  };

  // a switch this popup didn't send still ends on this card: a login that
  // waited for its code is mostly answered in a popup reopened since.
  // bns_dev_account is the last cookie switchAccount writes
  chrome.cookies.onChanged.addListener(async ({ cookie }) => {
    if (
      cookie.name !== "bns_dev_account" ||
      cookie.domain !== "localhost" ||
      cookie.storeId !== storeId
    )
      return;
    state = await current();
    render();
  });
  // How a switch on this cookie store ended, kept by bg.js for whichever
  // popup is open then — Google's sign-in window closes the one that asked:
  // why it failed, or a note about one that worked. Shown once
  const FAIL = `acctFail:${storeId}`;
  const NOTE = `acctNote:${storeId}`;
  async function ended() {
    const { [FAIL]: error, [NOTE]: note } = await chrome.storage.session.get([
      FAIL,
      NOTE,
    ]);
    if (!SITE.isLocal || !(error || note)) return;
    // only what is shown: a note behind a failure waits for the next popup
    await chrome.storage.session.remove(error ? FAIL : NOTE);
    render();
    msg(error ? `⚠ ${error}` : note, !!error);
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    // the kept logins change under an open popup — bg.js keeps one after a
    // login, forgets one the server refuses — and each row's ⚡ follows
    if (area === "local" && changes.sessions) {
      sessions = changes.sessions.newValue ?? {};
      if (SITE.isLocal) render(); // a locked card's rows stay disabled
    }
    if (
      area === "session" &&
      (changes[FAIL]?.newValue || changes[NOTE]?.newValue)
    )
      ended();
  });

  // rows first: lockCard only disables the controls that exist
  render();
  if (!SITE.isLocal) lockCard($("#acct"));
  await ended();
}

// --- WP Editor: open this page's WordPress editor on every market ---
// The batch (log in as the saved editor where needed, fetch each market's
// page, find the admin bar's Edit link, open and group the editors) runs in
// bg.js editOnMarkets, so it finishes if the popup closes (any click
// away). The editor account is saved like Localhost Accounts' (an email in
// chrome.storage.local), but one, not a list: saving replaces it. bg.js
// adds its WordPress usernames (one per market host) as logins learn them.
// An action like the Market Switcher: no toggle, absent from renderHero.
// The markets are checkboxes (ticked = included), not the Switcher's flag
// grid — see .region in popup.html.
async function initWpEditor() {
  const [{ wpeExcluded, wpeAccount }, kept, rules] = await Promise.all([
    // deselected market codes; { email, usernames? } or null
    chrome.storage.local.get({ wpeExcluded: [], wpeAccount: null }),
    // this tab's last report, kept by bg.js (the key needs SITE.tabId)
    siteReady.then(() => chrome.storage.session.get(wpeReportKey(SITE.tabId))),
    fetch(chrome.runtime.getURL("rules.json")).then((r) => r.json()),
  ]);
  const wpeReport = kept[wpeReportKey(SITE.tabId)];
  // saved before the code login: no editor account takes a password now
  if (wpeAccount?.password) {
    delete wpeAccount.password;
    await chrome.storage.local.set({ wpeAccount });
  }
  // the staging gate's header, as initAccounts sends it (rule 4)
  const BASIC = rules.find((r) => r.id === 4).action.requestHeaders[0].value;
  // incognito is locked: the editors would open in the regular profile's jar
  const live = SITE.wpeCovered && !SITE.incognito;
  let env = SITE.market.env === "production" ? "production" : "staging";
  let excluded = wpeExcluded;
  let account = wpeAccount;
  let running = false;
  const selected = () =>
    MARKETS.map(([c]) => c).filter((c) => !excluded.includes(c));

  // the logins bg.js kept for an account go with it
  const forget = async (email) => {
    const { sessions = {} } = await chrome.storage.local.get("sessions");
    delete sessions[email];
    await chrome.storage.local.set({ sessions });
  };

  function render() {
    for (const b of $("#wpe-env").children)
      b.classList.toggle("on", b.dataset.env === env);
    for (const box of $("#wpe-grid").querySelectorAll("input"))
      box.checked = !excluded.includes(box.dataset.code);
    const n = selected().length;
    $("#wpe-go").textContent = running
      ? "Opening editors…"
      : !account
        ? "Save the editor account first"
        : `Edit this page on ${n} market${n === 1 ? "" : "s"}`;
    $("#wpe-go").disabled = running || !n || !live || !account;
    $("#wpe-acct").replaceChildren();
    if (account) {
      const row = document.createElement("div");
      row.className = "acct-row";
      const who = document.createElement("span");
      who.className = "who";
      who.textContent = account.email;
      const del = document.createElement("button");
      del.className = "del";
      del.textContent = "✕";
      del.title = `Forget ${account.email}`;
      del.disabled = !live;
      del.onclick = async () => {
        await forget(account.email);
        account = null;
        await chrome.storage.local.remove("wpeAccount");
        render();
      };
      row.append(who, del);
      $("#wpe-acct").append(row);
    }
    $("#wpe-summary").textContent = !SITE.wpeCovered
      ? SITE.market.env === "staging" || SITE.market.env === "production"
        ? "not on /wp-admin"
        : "staging · production only"
      : SITE.incognito
        ? "not available in incognito"
        : `${env} · ${editPath(SITE.url.pathname)}`;
  }

  for (const b of $("#wpe-env").children)
    b.onclick = () => {
      env = b.dataset.env;
      render();
    };
  const exclude = async (codes) => {
    excluded = codes;
    render();
    await chrome.storage.local.set({ wpeExcluded: excluded });
  };
  marketBoxes($("#wpe-grid"), (code, on) =>
    exclude(on ? excluded.filter((c) => c !== code) : [...excluded, code]),
  );
  $("#wpe-all").onclick = () => exclude([]);
  $("#wpe-none").onclick = () => exclude(MARKETS.map(([c]) => c));

  // the status line after a run: the page, then one line per failure reason
  // (codes uppercased — "in" read as a word), then the opened count:
  //   staging · /terms/
  //   ⚠ no page: IN, JP
  //   ✓ 13 opened
  // Also shown when the popup reopens — a click away mid-batch closes it
  // before the reply lands — but only over the tab it ran from: bg.js
  // drops it once that tab navigates or reloads. Otherwise, and before any
  // run, the line is the hint (HINT).
  const HINT = $("#wpe-msg").textContent;
  function showReport({ env, path, results }) {
    const failed = new Map(); // error → pages
    let hk = 0;
    for (const r of results) {
      // hk's second result is its /en page (editTargets)
      const page = r.market === "hk" && hk++ ? "hk/en" : r.market;
      if (!r.error) continue;
      const pages = failed.get(r.error) ?? [];
      // hk's two pages share one login: say a failed one once
      if (!(r.error.startsWith("login failed") && page === "hk/en"))
        pages.push(page);
      failed.set(r.error, pages);
    }
    const opened = results.filter((r) => !r.error).length;
    // the failure lines alone are red (.err): the page and the opened count
    // are not errors
    const warn = (text) =>
      Object.assign(document.createElement("span"), {
        className: "err",
        textContent: text,
      });
    say($("#wpe-msg"), "");
    $("#wpe-msg").classList.add("report");
    $("#wpe-msg").append(
      `${env} · ${path}`,
      ...[...failed].flatMap(([e, pages]) => [
        "\n",
        warn(`⚠ ${e}: ${pages.join(", ").toUpperCase()}`),
      ]),
      ...(opened ? [`\n✓ ${opened} opened`] : []),
    );
    return failed.size;
  }
  $("#wpe-add").onsubmit = async (e) => {
    e.preventDefault();
    const email = $("#wpe-email").value.trim();
    // saved over another account: that one is forgotten like a removed one
    if (account && account.email !== email) await forget(account.email);
    account = { email };
    await chrome.storage.local.set({ wpeAccount: account });
    e.target.reset();
    render();
  };
  $("#wpe-go").onclick = async () => {
    running = true;
    render();
    // the last run's report would sit beside "Opening editors…" (bg.js
    // drops the stored one when the message below arrives)
    $("#wpe-msg").classList.remove("report");
    say($("#wpe-msg"), HINT);
    // as saved now: bg.js may have learned usernames since this popup
    // opened, and without it every market logs in again
    account = (await chrome.storage.local.get("wpeAccount")).wpeAccount;
    if (!account) {
      running = false;
      render();
      return;
    }
    const reply = await chrome.runtime
      .sendMessage({
        editOnMarkets: {
          env,
          markets: selected(),
          path: SITE.url.pathname,
          account,
          basic: BASIC,
          tabId: SITE.tabId,
          windowId: SITE.windowId,
        },
      })
      .catch((e) => ({ error: e.message }));
    running = false;
    render();
    // scrolled to only after a run: a report restored on open must leave
    // the popup at the top
    if (reply?.ok) {
      if (showReport(reply.result))
        $("#wpe-msg").scrollIntoView({ block: "nearest", behavior: "smooth" });
    } else {
      $("#wpe-msg").classList.add("report");
      say($("#wpe-msg"), `⚠ ${reply?.error ?? "no reply from bg.js"}`, true);
    }
  };

  render();
  if (live && wpeReport) showReport(wpeReport);
  // and a batch that ends while this popup is open, whichever popup sent
  // it: its logins' codes are mostly typed in one reopened since
  chrome.storage.onChanged.addListener((changes, area) => {
    const report = changes[wpeReportKey(SITE.tabId)]?.newValue;
    if (live && area === "session" && report) showReport(report);
  });
  if (!live) lockCard($("#wpe"));
}

// --- Staging Version: a repo's build on the staging markets --------------
// An action card (no toggle, absent from renderHero), under developer
// options. Nothing about it depends on the tab — bg.js setStagingVersion
// talks to the staging markets' WordPress from the regular profile's jar —
// so it is locked nowhere, incognito included. It logs in as the WP Editor
// card's saved account (wpeAccount): the same person's WordPress account.
// The markets are checkboxes like that card's, with a set of their own
// (mvExcluded). The repo is picked per popup and starts on the member
// centre: one remembered would send the next paste to the other repo's
// setting. The last run's report is bg.js's to keep (chrome.storage.session
// mvReport): Google's sign-in window closes the popup that asked.
// docs/design/staging-version.md.
async function initStagingVersion() {
  const [{ wpeAccount, mvExcluded }, { mvReport, mvRunning }, rules] =
    await Promise.all([
      chrome.storage.local.get({ wpeAccount: null, mvExcluded: [] }),
      chrome.storage.session.get(["mvReport", "mvRunning"]),
      fetch(chrome.runtime.getURL("rules.json")).then((r) => r.json()),
    ]);
  // the staging gate's header, as initWpEditor sends it (rule 4)
  const BASIC = rules.find((r) => r.id === 4).action.requestHeaders[0].value;
  const HINT = $("#mv-msg").textContent;
  // "3360/273d330": the build number says which, the sha's start confirms
  const short = (version) => version.replace(/(\/.{7}).*/, "$1");
  let account = wpeAccount;
  let excluded = mvExcluded;
  let repo = "member";
  // a batch is running — this popup's, or one an earlier popup sent (bg.js
  // mvRunning)
  let running = !!mvRunning;
  let last = "staging"; // or how the last run ended
  const selected = () =>
    MARKETS.map(([c]) => c).filter((c) => !excluded.includes(c));

  function render() {
    for (const b of $("#mv-repo").children)
      b.classList.toggle("on", b.dataset.repo === repo);
    for (const box of $("#mv-grid").querySelectorAll("input"))
      box.checked = !excluded.includes(box.dataset.code);
    const n = selected().length;
    $("#mv-go").textContent = running
      ? "Setting…"
      : !account
        ? "Save the WP Editor account first"
        : `Set ${repo} on ${n} staging market${n === 1 ? "" : "s"}`;
    $("#mv-go").disabled =
      running || !account || !n || !buildVersion($("#mv-in").value);
    $("#mv-summary").textContent = last;
  }

  // the status line after a run: the repo and version, one line per failure
  // reason (codes uppercased, as the WP Editor's), then the count:
  //   member · 3360/273d330
  //   ⚠ no Customizer access: IN, JP
  //   ✓ 9 set, 3 already on it
  //   was 3359/<sha>: HK, TW, …
  // The "was" lines are the way back from a wrong click: what each market
  // it set was on before, in full so it can be pasted back, and nowhere
  // else once the next run starts (bg.js drops mvReport).
  function showReport({ repo, version, results, error }) {
    $("#mv-msg").classList.add("report");
    if (error) {
      last = "⚠ failed";
      say($("#mv-msg"), `⚠ ${error}`, true);
      return render();
    }
    const failed = new Map(); // error → markets
    for (const r of results)
      if (r.error)
        failed.set(r.error, [...(failed.get(r.error) ?? []), r.market]);
    const done = results.filter((r) => !r.error);
    const same = done.filter((r) => r.same).length;
    const before = new Map(); // the version before → the markets set from it
    for (const r of done)
      if (!r.same) before.set(r.was, [...(before.get(r.was) ?? []), r.market]);
    const warn = (text) =>
      Object.assign(document.createElement("span"), {
        className: "err",
        textContent: text,
      });
    say($("#mv-msg"), "");
    $("#mv-msg").append(
      `${repo} · ${short(version)}`,
      ...[...failed].flatMap(([e, markets]) => [
        "\n",
        warn(`⚠ ${e}: ${markets.join(", ").toUpperCase()}`),
      ]),
      ...(done.length
        ? [
            `\n✓ ${done.length - same} set${same ? `, ${same} already on it` : ""}`,
          ]
        : []),
      ...[...before].map(
        ([was, markets]) =>
          `\nwas ${was || "(empty)"}: ${markets.join(", ").toUpperCase()}`,
      ),
    );
    last = `${failed.size ? "⚠" : "✓"} ${repo} · ${done.length}/${results.length} on ${short(version)}`;
    render();
  }

  for (const b of $("#mv-repo").children)
    b.onclick = () => {
      repo = b.dataset.repo;
      render();
    };
  const exclude = async (codes) => {
    excluded = codes;
    render();
    await chrome.storage.local.set({ mvExcluded: excluded });
  };
  marketBoxes($("#mv-grid"), (code, on) =>
    exclude(on ? excluded.filter((c) => c !== code) : [...excluded, code]),
  );
  $("#mv-all").onclick = () => exclude([]);
  $("#mv-none").onclick = () => exclude(MARKETS.map(([c]) => c));
  $("#mv-in").oninput = render;
  $("#mv-form").onsubmit = async (e) => {
    e.preventDefault();
    // what the button said when it was pressed: the repo could be switched
    // while the account is read
    const sent = { repo, version: buildVersion($("#mv-in").value) };
    const { version } = sent;
    const markets = selected();
    // as saved now: bg.js may have learned usernames since this popup opened
    account = (await chrome.storage.local.get("wpeAccount")).wpeAccount;
    if (running || !version || !markets.length || !account) return render();
    running = true;
    $("#mv-msg").classList.remove("report");
    say($("#mv-msg"), HINT);
    render();
    const reply = await chrome.runtime
      .sendMessage({
        setStagingVersion: { ...sent, markets, account, basic: BASIC },
      })
      .catch((e) => ({ error: e.message }));
    running = false;
    showReport(
      reply?.ok
        ? reply.result
        : { error: reply?.error ?? "no reply from bg.js" },
    );
    if ($("#mv-msg").querySelector(".err"))
      $("#mv-msg").scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  render();
  if (mvReport) showReport(mvReport);
  chrome.storage.onChanged.addListener((changes, area) => {
    // a batch that ends while this popup is open, whichever popup sent it
    if (area === "session" && changes.mvReport?.newValue)
      showReport(changes.mvReport.newValue);
    if (area === "session" && changes.mvRunning) {
      running = !!changes.mvRunning.newValue;
      render();
    }
    // the account saved or forgotten in the WP Editor card
    if (area === "local" && changes.wpeAccount) {
      account = changes.wpeAccount.newValue ?? null;
      render();
    }
  });
}

// --- The code screen: a login waiting for its emailed code -----------------
// Staging and production take a password only from bns_customer accounts;
// every other login is mailed a 6-digit code (bg.js storefrontLogin). While
// one waits, bg.js keeps chrome.storage.session loginWait and this takes the
// popup over with one field — whatever tab it is opened over, since the
// popup closes on the way to the mail and is mostly reopened there. A typed
// code (or a paste holding one) goes to bg.js at the sixth digit.
async function initCode() {
  const input = $("#code-in");
  let wait = (await chrome.storage.session.get("loginWait")).loginWait ?? null;
  let folded = false; // "back to the tools": a strip instead of the screen
  let sent = false; // a typed code is with bg.js, no verdict yet

  const showLeft = () => {
    const s = Math.max(0, Math.round((wait.until - Date.now()) / 1000));
    const el = $("#code-left");
    el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} left`;
    el.classList.toggle("late", s <= 30);
  };
  function render() {
    // bg.js gives up at wait.until; a wait still here after that is stale
    const live = !!wait && wait.until > Date.now();
    document.body.classList.toggle("coding", live && !folded);
    $("#code").hidden = !live || folded;
    $("#code-strip").hidden = !live || !folded;
    if (!live) return;
    $("#code-strip-t").textContent = `⏳ waiting for a code · ${wait.email}`;
    $("#code-email").textContent = wait.email;
    $("#code-where").textContent = `${wait.host} · ${wait.card}`;
    showLeft();
    input.disabled = sent;
    input.classList.toggle("wrong", !!wait.wrong && !sent);

    // the line under the field: what is happening, or what you can do
    const msg = [];
    if (sent) msg.push("checking…");
    else {
      if (wait.wrong)
        msg.push(
          Object.assign(document.createElement("span"), {
            className: "err",
            textContent: "That code was refused. Use the newest email.",
          }),
        );
      msg.push(
        Object.assign(document.createElement("a"), {
          className: "link",
          textContent: "open Gmail ↗",
          target: "_blank",
          // authuser: that account's inbox when it's signed in here,
          // Gmail's default account otherwise
          href: `${GMAIL}mail/?authuser=${encodeURIComponent(wait.email)}#search/${encodeURIComponent(`to:(${wait.email}) newer_than:1d`)}`,
        }),
      );
    }
    $("#code-msg").replaceChildren(...msg);
    if (!folded && !sent) input.focus();
  }

  input.oninput = () => {
    // a paste of the email's whole sentence works: its 6 digits in a row
    const digits = input.value.replace(/\D/g, "");
    const code =
      input.value.match(/(?<!\d)\d{6}(?!\d)/)?.[0] ??
      (digits.length >= 6 ? digits.slice(0, 6) : null);
    if (!code) return;
    sent = true;
    render();
    chrome.runtime.sendMessage({ loginCode: code }).catch(() => {});
  };
  $("#code-cancel").onclick = () =>
    chrome.runtime.sendMessage({ loginCode: null }).catch(() => {});
  $("#code-hide").onclick = () => {
    folded = true;
    render();
  };
  $("#code-show").onclick = () => {
    folded = false;
    render();
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "session" || !changes.loginWait) return;
    // any change after a typed code is its verdict: refused (wrong), or
    // gone — logged in
    const next = changes.loginWait.newValue ?? null;
    if (sent || next?.host !== wait?.host) input.value = "";
    sent = false;
    wait = next;
    render();
  });
  setInterval(() => {
    if (!wait) return;
    if (wait.until <= Date.now()) return render();
    showLeft();
  }, 1000);
  render();
}

// --- How a login ended, where no card of this popup says so ----------------
// bg.js keeps the end of every Localhost Accounts switch and WP Editor batch
// in chrome.storage.session jobEnd (jobEnded there). The card that asked
// shows its own — but a code is mostly typed in a popup over the mail tab,
// where that card is locked and the code screen just goes: signed in,
// refused and timed out looked the same. So a popup that isn't on the
// card's cookie store (Localhost Accounts) or over its tab (WP Editor) says
// it in a strip above the hero, for as long as it is open: any end that
// comes while it is open, and on opening only a failure of the last 10s —
// the one bg.js brought this popup back for (showPopup there). An end
// nobody was there for is the card's to tell, not news for a popup opened
// later.
async function initEnded() {
  await siteReady;
  const storeId = SITE.isLocal ? await tabStoreId() : null;
  const show = (end) => {
    if (!end) return;
    const onCard =
      end.tabId === undefined
        ? SITE.isLocal && end.storeId === storeId
        : end.tabId === SITE.tabId;
    // an earlier one goes too: this popup's own card has the news now
    $("#end-strip").hidden = onCard;
    if (!onCard) say($("#end-strip"), end.text, end.err);
  };
  const { jobEnd } = await chrome.storage.session.get("jobEnd");
  if (jobEnd?.err && Date.now() - jobEnd.at < 10_000) show(jobEnd);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session") show(changes.jobEnd?.newValue);
  });
}

// --- Langkey Finder: the i18n key behind text on a member-centre page ----
// An action card (no toggle, absent from renderHero). Its one button — in
// the summary row, so it works with the card folded — opens the finder's
// panel on the page: langkey.js, injected into the page's own world by
// bg.js toggleLangkey — the keyboard shortcut calls the same function, so
// it lives there. The card itself only peeks at the page for its status
// line, then closes: the panel is the tool, and it has to stay usable
// while the page is clicked, which a popup can't (it dies on blur).
async function initLangkey() {
  await siteReady;
  if (!SITE.mcr) {
    $("#lk-summary").textContent = "MCR pages only";
    return lockCard($("#lk"));
  }
  // The shortcut is Chrome's to hold: shown as Chrome has it — nothing
  // until the user sets one (the manifest suggests no key) — with the way
  // to its page, the only place it can be set.
  const shortcut = (await chrome.commands.getAll()).find(
    (c) => c.name === "toggle-langkey",
  )?.shortcut;
  $("#lk-key").textContent = shortcut || "not set";
  $("#lk-rebind").textContent = `${shortcut ? "Change" : "Set"} in Chrome ↗`;
  // no windowId: chrome:// pages don't open in incognito, so over an
  // incognito tab this lands in the regular window — where it has to
  $("#lk-rebind").onclick = () =>
    chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  // MAIN world: vue-i18n hangs off the page's #app.__vue_app__, which an
  // isolated world can't see. Nothing is left on the page by this look.
  const [{ result: page } = {}] = await chrome.scripting
    .executeScript({
      target: { tabId: SITE.tabId },
      world: "MAIN",
      func: () => {
        const provides =
          document.getElementById("app")?.__vue_app__?._context.provides;
        const sym =
          provides &&
          Object.getOwnPropertySymbols(provides).find(
            (s) => provides[s]?.global?.messages,
          );
        if (!sym) return null;
        const i18n = provides[sym].global;
        const count = (o) =>
          Object.values(o ?? {}).reduce(
            (n, v) =>
              n +
              (typeof v === "string"
                ? 1
                : v && typeof v === "object"
                  ? count(v)
                  : 0),
            0,
          );
        return {
          locale: i18n.locale.value,
          keys: count(i18n.messages.value[i18n.locale.value]),
          open: !!document.getElementById("__bns_langkey"),
        };
      },
    })
    .catch(() => []);
  const go = $("#lk-go");
  $("#lk-summary").textContent = page
    ? `${page.locale} · ${page.keys.toLocaleString()} keys`
    : "no vue-i18n on this page yet";
  go.textContent = page?.open ? "Close" : "Open";
  go.disabled = !page;
  go.onclick = async (e) => {
    e.preventDefault(); // a click inside <summary> would fold the card
    const res = await chrome.runtime.sendMessage({ langkey: SITE.tabId });
    if (!res?.error) return window.close();
    $("#lk").open = true; // the status slot is in the body
    say($("#lk-msg"), res.error, true);
  };
}

// --- Test Shipments: declare a test shipment, or set one's status ---------
// Two actions, each with its own fields (docs/design/test-shipments.md).
// Create's are a preset — warehouse, status, weight, kept per site — fired
// by ＋ new in the card's row or the Create tab's button. Update's aim at
// one shipment and start from where it stands. bg.js shipmentJob sends the
// requests from inside the tab, so they act as whoever that tab is logged
// in as. An action like the Market Switcher: no toggle, absent from
// renderHero.
async function initShipments() {
  const [stored] = await Promise.all([
    chrome.storage.local.get({
      shipPrefs: {},
      shipMade: {},
      devMode: false,
      showShipments: false,
    }),
    siteReady,
  ]);
  const card = $("#ship");
  const msg = $("#ship-msg");
  // the test endpoint is absent from production; localhost's dev server
  // proxies /api to the staging market it is pointed at
  if (!SITE.isLocal && SITE.market.env !== "staging") {
    $("#ship-summary").textContent = "localhost · test-* only";
    return lockCard(card);
  }

  const host = SITE.host;
  const prefs = {
    tab: "create",
    warehouse: "",
    status: "bns_warehouse",
    weight: "1",
    ...stored.shipPrefs[host],
  };
  const savePrefs = async () => {
    const { shipPrefs } = await chrome.storage.local.get({ shipPrefs: {} });
    await chrome.storage.local.set({
      shipPrefs: { ...shipPrefs, [host]: prefs },
    });
  };
  // this site's last ten, newest first: { trackno, status, weight } as the
  // card last left each — a guess, the site may have moved it since
  let made = stored.shipMade[host] ?? [];
  let options; // the market's shipmentOptions(), once the tab has answered
  let busy = false;

  const fillStatuses = (select, value) => {
    select.replaceChildren(
      ...SHIPMENT_STATUSES.map(
        ([code, means]) => new Option(`${code} — ${means}`, code),
      ),
    );
    select.value = value;
  };
  // point Update at a shipment: its next step, at the weight it has
  const aim = (shipment) => {
    $("#ship-trackno").value = shipment.trackno;
    $("#ship-to").value = nextShipmentStatus(shipment.status);
    $("#ship-to-weight").value = shipment.weight || prefs.weight;
  };
  const weighed = (weight) => weight !== "" && Number(weight) >= 0;

  function render() {
    for (const b of $("#ship-tabs").children)
      b.classList.toggle("on", b.dataset.tab === prefs.tab);
    $("#ship-create").hidden = prefs.tab !== "create";
    $("#ship-update").hidden = prefs.tab !== "update";
    // a shipment only just declared hasn't been weighed
    const declared = prefs.status === "publish";
    $("#ship-weight").disabled = declared;
    // what ＋ new makes: the card can be folded when it is clicked
    $("#ship-summary").textContent = declared
      ? "→ publish"
      : `→ ${prefs.status} · ${prefs.weight}lb`;
    $("#ship-go").disabled = $("#ship-create-go").disabled =
      busy || !options?.warehouses.length;
    $("#ship-update-go").disabled = busy;
  }
  const fail = (text) => {
    card.open = true; // ＋ new works folded; the status slot is in the body
    say(msg, text, true);
  };
  async function run(request, doing, done) {
    busy = true;
    render();
    say(msg, doing);
    const res = await chrome.runtime
      .sendMessage({
        shipment: { tabId: SITE.tabId, origin: SITE.origin, ...request },
      })
      .catch((e) => ({ error: e.message }));
    busy = false;
    made =
      (await chrome.storage.local.get({ shipMade: {} })).shipMade[host] ?? [];
    // only at what this run recorded — a create whose status change failed
    // too, it exists at publish. Not after a refused update: nothing was
    // recorded, and re-aiming would put back the status and weight the
    // refused ones replaced
    if ((res?.ok || request.create) && made[0]?.trackno === request.trackno)
      aim(made[0]);
    render();
    if (res?.ok) say(msg, `${done} Tab reloaded.`);
    else fail(res?.error ?? "The extension didn't answer — try again.");
  }
  function create() {
    if (!options.canDeclare)
      return fail("This market doesn't let members declare shipments.");
    if (!options.category)
      return fail("This market's settings list no item category.");
    if (prefs.status !== "publish" && !weighed(prefs.weight))
      return fail("Enter a weight in lb.");
    const trackno = shipmentTrackno();
    run(
      {
        create: { warehouse: prefs.warehouse, category: options.category },
        trackno,
        status: prefs.status,
        weight: prefs.weight,
      },
      `Creating ${trackno}…`,
      `Created ${trackno} at ${prefs.status}.`,
    );
  }
  function update() {
    const trackno = $("#ship-trackno").value.trim();
    const status = $("#ship-to").value;
    const weight = $("#ship-to-weight").value;
    // the declaration form's own rule for a tracking number
    if (!/^\w+$/.test(trackno))
      return fail("Enter the shipment's tracking number.");
    if (!weighed(weight)) return fail("Enter a weight in lb.");
    run(
      { trackno, status, weight },
      `Updating ${trackno}…`,
      `${trackno} is now ${status}.`,
    );
  }

  fillStatuses($("#ship-status"), prefs.status);
  fillStatuses($("#ship-to"), "bns_warehouse");
  $("#ship-weight").value = prefs.weight;
  if (made[0]) aim(made[0]);
  else $("#ship-to-weight").value = prefs.weight;

  const keep = (patch) => {
    Object.assign(prefs, patch);
    render();
    savePrefs();
  };
  $("#ship-tabs").onclick = (e) => {
    const tab = e.target.dataset.tab;
    if (tab) keep({ tab });
  };
  $("#ship-warehouse").onchange = (e) => keep({ warehouse: e.target.value });
  $("#ship-status").onchange = (e) => keep({ status: e.target.value });
  $("#ship-weight").oninput = (e) => keep({ weight: e.target.value });
  // a remembered number typed or pasted: aim at that shipment. On input,
  // not change: change waits for blur, which can be the Update click itself
  $("#ship-trackno").oninput = (e) => {
    const known = made.find((s) => s.trackno === e.target.value.trim());
    if (known) aim(known);
  };
  $("#ship-copy").onclick = async (e) => {
    await navigator.clipboard.writeText($("#ship-trackno").value.trim());
    e.target.textContent = "✓";
    setTimeout(() => (e.target.textContent = "⧉"), 700);
  };
  $("#ship-go").onclick = (e) => {
    e.preventDefault(); // a click inside <summary> would fold the card
    create();
  };
  $("#ship-create-go").onclick = create;
  $("#ship-update-go").onclick = update;
  render();

  // Create needs the market's warehouses, which only the tab can ask for.
  // Not while the card is hidden: most popups never show it, and this
  // would run a script in every staging tab they open over
  async function loadOptions() {
    const res = await chrome.runtime
      .sendMessage({
        shipmentOptions: { tabId: SITE.tabId, origin: SITE.origin },
      })
      .catch((e) => ({ error: e.message }));
    if (!res?.ok)
      return say(
        msg,
        `Create is off: this site's warehouses couldn't be read (${res?.error ?? "no answer"}). Reload the tab and reopen.`,
        true,
      );
    options = res.result;
    $("#ship-warehouse").replaceChildren(
      ...options.warehouses.map(([id, name]) => new Option(name, id)),
    );
    if (!options.warehouses.some(([id]) => id === prefs.warehouse))
      prefs.warehouse = options.warehouses[0]?.[0] ?? "";
    $("#ship-warehouse").value = prefs.warehouse;
    render();
  }
  // never awaited: the popup keeps its transitions muted until every
  // init has settled, and this one waits on the tab and the network
  // once the card shows, whichever came last: the tick, or the 7-tap unlock
  // over a tick saved while it was an optional card
  const on = { devMode: stored.devMode, showShipments: stored.showShipments };
  if (on.devMode && on.showShipments) loadOptions();
  else
    chrome.storage.onChanged.addListener(function shown(changes) {
      for (const k in on) if (changes[k]) on[k] = changes[k].newValue;
      if (!(on.devMode && on.showShipments)) return;
      chrome.storage.onChanged.removeListener(shown);
      loadOptions();
    });
}

// --- Theme: header toggle cycles auto → light → dark ---
// "system" leaves data-theme off so the popup.html prefers-color-scheme
// media query drives it (no flash); light/dark pin data-theme.
async function initTheme() {
  const ORDER = ["system", "light", "dark"];
  const ICON = { system: "🖥️", light: "☀️", dark: "🌙" };
  const btn = $("#theme");
  let theme = (await chrome.storage.local.get({ theme: "system" })).theme;

  function apply() {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    btn.textContent = ICON[theme];
    const label = `Theme: ${theme === "system" ? "auto" : theme}`;
    btn.title = label;
    btn.setAttribute("aria-label", label);
  }

  btn.onclick = async () => {
    theme = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
    apply();
    await chrome.storage.local.set({ theme });
  };

  apply();
}

// --- Settings menu (⚙️ in the header): popup-wide config, not per-site ---
// Not locked off BNS sites: these change the extension, not the tab.
// Three cards are hidden until ticked here, under Optional cards:
// Localhost Accounts and WP Editor (most people never sign localhost in or
// edit WordPress pages), and Langkey Finder (only for those who work on
// MCR's translations). Developer options (unlocked Android-style — tap
// the version 7 times) hold the cards only for those who turn them on:
// Test Shipments.
async function initSettings() {
  const [stored, enabledRulesets] = await Promise.all([
    chrome.storage.local.get({
      eventConsole: false,
      onboarding: false,
      devMode: false,
      showAccounts: false,
      showWpe: false,
      showLangkey: false,
      showShipments: false,
      showMv: false,
    }),
    chrome.declarativeNetRequest.getEnabledRulesets(),
    siteReady,
  ]);
  const s = { ...stored, uaOn: enabledRulesets.includes(UA_RULESET) };

  function render() {
    $("#acct").hidden = !s.showAccounts;
    $("#wpe").hidden = !s.showWpe;
    $("#lk").hidden = !s.showLangkey;
    $("#ship").hidden = !(s.devMode && s.showShipments);
    $("#mv").hidden = !(s.devMode && s.showMv);
    $("#ec").checked = s.eventConsole;
    $("#set-ua").checked = s.uaOn;
    $("#set-ob").checked = s.onboarding;
    $("#set-accts").checked = s.showAccounts;
    $("#set-wpe").checked = s.showWpe;
    $("#set-lk").checked = s.showLangkey;
    $("#set-ship").checked = s.showShipments;
    $("#set-mv").checked = s.showMv;
    $("#dev-group").hidden = !s.devMode;
  }
  async function save(patch) {
    Object.assign(s, patch);
    render();
    await chrome.storage.local.set(patch);
  }

  const menu = $("#menu");
  // a card ticked in the menu appears at its place in the list — under the
  // menu or below the fold — so point at it once the menu is out of the way
  // (scrolling while it's open would slide the menu off with the header)
  let added;
  const showMenu = (open) => {
    menu.hidden = !open;
    $("#menu-btn").setAttribute("aria-expanded", open);
    if (open || !added) return;
    if (!added.hidden) {
      added.scrollIntoView({ block: "nearest", behavior: "smooth" });
      // animate(), not a class with a CSS animation: the class outlived the
      // highlight, and a drag-reorder's insertBefore replayed it. filter and
      // opacity start clear because a locked card's own greying covers its
      // outline too, which left the ring a dull brown
      added.animate(
        [
          { outline: "2px solid var(--orange)", filter: "none", opacity: 1 },
          { outline: "2px solid transparent" },
        ],
        { duration: 1600, easing: "ease-out" },
      );
    }
    added = null;
  };
  $("#menu-btn").onclick = () => showMenu(menu.hidden);
  // pointerdown, not click: a disabled control never fires click, so
  // clicking one (the WP Editor's button before an account is saved) left
  // the menu open
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#menu, #menu-btn")) showMenu(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") showMenu(false);
  });

  // Event Console: content script event-console.js follows eventConsole
  // live; moved here from its own card (2026-11) — a bare on/off
  $("#ec").onchange = async (e) => {
    await save({ eventConsole: e.target.checked });
    renderHero();
  };
  $("#set-ua").onchange = async (e) => {
    const on = e.target.checked;
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      on
        ? { enableRulesetIds: [UA_RULESET] }
        : { disableRulesetIds: [UA_RULESET] },
    );
    // mirrored for bg.js restoreRulesets: DNR re-enables it on every update
    await save({ uaOn: on });
  };
  // Onboarding page: bg.js syncOnboarding registers onboarding.js off this
  $("#set-ob").onchange = async (e) => {
    await save({ onboarding: e.target.checked });
    renderHero();
  };
  const tickCard = (key, card) => (e) => {
    if (e.target.checked) added = card;
    save({ [key]: e.target.checked });
  };
  $("#set-accts").onchange = tickCard("showAccounts", $("#acct"));
  $("#set-wpe").onchange = tickCard("showWpe", $("#wpe"));
  $("#set-lk").onchange = tickCard("showLangkey", $("#lk"));
  $("#set-ship").onchange = tickCard("showShipments", $("#ship"));
  $("#set-mv").onchange = tickCard("showMv", $("#mv"));
  // like Android, turning developer options off resets what they enabled:
  // a card added to the group gets its show* key cleared here too
  $("#dev-off").onclick = () =>
    save({ devMode: false, showShipments: false, showMv: false });

  const toast = $("#toast");
  let toastTimer;
  const flash = (msg) => {
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 1600);
  };
  // countdown from the 4th tap; a 2s pause starts the count over
  let taps = 0;
  let lastTap = 0;
  $("#ver").onclick = async () => {
    if (s.devMode) return flash("Developer options are already on");
    const now = Date.now();
    taps = now - lastTap > 2000 ? 1 : taps + 1;
    lastTap = now;
    if (taps >= 7) {
      taps = 0;
      flash("Developer options on — see ⚙️");
      await save({ devMode: true });
    } else if (taps >= 4) {
      const n = 7 - taps;
      flash(`${n} more tap${n > 1 ? "s" : ""} to enable developer options`);
    }
  };

  render();
  renderHero(); // the hero counts Event Console and Onboarding page as active
}

// --- Cards: shared expand/collapse behavior for every tool card ---
async function initCards() {
  // remember each card's expand/collapse choice across popup opens
  // (the HTML `open` attribute is only the first-run default)
  const { openCards = {}, cardOrder = [] } = await chrome.storage.local.get([
    "openCards",
    "cardOrder",
  ]);
  const cards = [...document.querySelectorAll("details.module")];

  // restore the user's drag-chosen order; cards not yet in the saved
  // array (newly added tools) keep their HTML order at the end
  if (cardOrder.length) {
    const pos = (d) => {
      const i = cardOrder.indexOf(d.id);
      return i < 0 ? Infinity : i;
    };
    cards.sort((a, b) => pos(a) - pos(b));
    $("#hero").after(...cards);
  }

  // 1x1 transparent canvas = no floating screenshot ghost; the dimmed
  // card sliding through the list is the drag feedback instead
  const noGhost = document.createElement("canvas");
  noGhost.width = noGhost.height = 1;

  for (const d of cards) {
    // the restore queues a toggle event too, which shouldn't scroll; it fires
    // after a setTimeout(0), so skip it per card instead of by timer
    const want = openCards[d.id] ?? d.open;
    let restoring = want !== d.open;
    d.open = want;
    d.addEventListener("toggle", () => {
      openCards[d.id] = d.open;
      chrome.storage.local.set({ openCards });
      if (restoring) {
        restoring = false;
        return;
      }
      // a card expanded near the bottom can overflow the popup viewport;
      // scroll just enough to fully reveal it
      if (d.open) d.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });

    // a locked card is a slim row with no body to show (lockCard); checked
    // at click time, the lock lands whenever that card's init gets to it
    d.querySelector("summary").addEventListener("click", (e) => {
      if (d.classList.contains("na")) e.preventDefault();
    });

    // one view-transition group per card so reorders slide (see dragover)
    d.style.viewTransitionName = d.id;

    // drag starts only from the grip, so clicks elsewhere in the summary
    // keep toggling the card / flipping switches as before
    const grip = d.querySelector(".grip");
    if (grip) {
      // left button only: a right-click's mouseup is swallowed by the
      // context menu, which would leave the card stuck draggable
      grip.onmousedown = (e) => {
        if (e.button === 0) d.draggable = true;
      };
      grip.onclick = (e) => e.preventDefault(); // don't toggle the card
    }
    d.addEventListener("dragstart", (e) => {
      e.dataTransfer.setDragImage(noGhost, 0, 0);
      d.classList.add("dragging");
    });
    d.addEventListener("dragend", () => {
      d.draggable = false;
      d.classList.remove("dragging");
      chrome.storage.local.set({
        cardOrder: [...document.querySelectorAll("details.module")].map(
          (x) => x.id,
        ),
      });
    });
  }
  // a grip mousedown without a drag never fires dragend; clean up here
  document.addEventListener("mouseup", () => {
    for (const d of cards) d.draggable = false;
  });

  // live reorder while dragging — the moved card is its own drop indicator;
  // an idle swap slides via a view transition, mid-animation swaps snap
  // ponytail: midpoint swap can jitter over a tall open card; auto-collapse
  // the dragged card if that ever gets annoying
  let vt; // in-flight view transition
  let doMove; // latest intended reorder; a late transition callback replays it
  document.addEventListener("dragover", (e) => {
    const dragging = document.querySelector(".module.dragging");
    if (!dragging) return;
    e.preventDefault(); // keep the "move" cursor for the whole drag
    const over = e.target.closest?.("details.module");
    if (!over || over === dragging) return;
    const r = over.getBoundingClientRect();
    const target =
      e.clientY < r.top + r.height / 2 ? over : over.nextElementSibling;
    // only start a transition when the card actually changes slot
    if (target === dragging || target === dragging.nextElementSibling) return;
    doMove = () => document.body.insertBefore(dragging, target);
    // animate only when idle; swaps during an in-flight transition apply
    // instantly so a fast drag never waits out the previous slide
    if (document.startViewTransition && !vt) {
      vt = document.startViewTransition(() => doMove());
      const reset = () => (vt = undefined);
      vt.finished.then(reset, reset);
    } else doMove();
  });

  // keep switch clicks inside <summary> from collapsing the card
  for (const sw of document.querySelectorAll("summary .switch")) {
    sw.onclick = (e) => e.stopPropagation();
  }
}

// --- ⓘ explainers: the title, in a bubble under the ⓘ after half a second ---
// The text stays in each ⓘ's title in popup.html (still a native tooltip if
// this never runs); here it moves to aria-label so the two don't both show.
function initTips() {
  const tip = $("#tip");
  let timer;
  const hide = () => {
    clearTimeout(timer);
    tip.hidden = true;
  };
  for (const info of document.querySelectorAll(".info")) {
    const text = info.title;
    info.removeAttribute("title");
    info.setAttribute("aria-label", text);
    info.tabIndex = 0; // keyboard reach: focus shows it too
    const show = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        tip.textContent = text;
        tip.hidden = false;
        // under the ⓘ, or above it when the popup has no room below
        const r = info.getBoundingClientRect();
        const below = r.bottom + 6;
        tip.style.top =
          below + tip.offsetHeight > innerHeight
            ? `${Math.max(4, r.top - 6 - tip.offsetHeight)}px`
            : `${below}px`;
      }, 500);
    };
    info.onmouseenter = info.onfocus = show;
    info.onmouseleave = info.onblur = hide;
    // an ⓘ sits in a card's <summary> or a menu row's <label>: its click
    // would open the card / flip the switch
    info.onclick = (e) => e.preventDefault();
  }
}
initTips();

// running version next to the title: releases are announced in Slack
// (README → Update), so "am I on the latest?" is a glance here
$("#ver").textContent = `v${chrome.runtime.getManifest().version}`;

// each tool card = one init function; they share no state beyond SITE
// (renderHero reads the live DOM), so they run concurrently
Promise.allSettled([
  initAuth(),
  initAb(),
  initBadge(),
  initMarkets(),
  initAccounts(),
  initWpEditor(),
  initLangkey(),
  initShipments(),
  initStagingVersion(),
  initTheme(),
  initSettings(),
  initCode(),
  initEnded(),
  initCards(),
]).then((results) => {
  // allSettled absorbs rejections; surface them or a broken init is silent
  for (const r of results) if (r.status === "rejected") console.error(r.reason);
  // double rAF: the restored state must paint once with transitions still
  // muted (body.preload) — re-enabling in the same frame would animate it
  requestAnimationFrame(() =>
    requestAnimationFrame(() => document.body.classList.remove("preload")),
  );
});
