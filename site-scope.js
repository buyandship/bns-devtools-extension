// Is a hostname covered by the extension? Loaded by popup.html before
// popup.js, and by test_site_scope.js via require.
// Done by hand instead of chrome.permissions.contains() because activeTab's
// temporary grant would make that claim every current tab is in scope.
function hostInScope(hostname, patterns) {
  return patterns.some((pattern) => {
    const host = pattern.split("://")[1].split("/")[0];
    // "*.buynship.com" covers the bare domain and subdomains; ports are
    // irrelevant, match patterns ignore them
    return host.startsWith("*.")
      ? hostname === host.slice(2) || hostname.endsWith(host.slice(1))
      : hostname === host;
  });
}
// test-* staging hosts on buynship.com — shared by the auth-rule map, the
// badge scope below and marketFor (the group is the market code)
const TEST_HOST = /^test-([a-z0-9-]+)\.buynship\.com$/;
// production storefronts that live on buynship.com subdomains instead of
// their own country TLD (found 2026-09: the badge was missing there).
// Deliberately an explicit list, not a "two-letter subdomain" pattern:
// nothing but knowing the storefronts separates these from www or a
// *-test worker origin, and th.buynship.com resolves but is dead.
const REGIONAL_HOST = /^(mo|au|uk|ae|global)\.buynship\.com$/;
// Localhost Accounts session cookies: what staging's POST /api/sessions sets —
// enough on its own (/api/users/me answers with just these; laravel_session
// isn't needed). One definition for bg.js, which copies them to localhost,
// and popup.js, which reads them as "signed in" — a name in only one copy
// would be copied but never cleared on a switch, or never copied.
const SESSION_COOKIE = /^(_bns_logged_in|wordpress_(logged_in|sec)_\w+)$/;

// Is a path the member centre (MCR, bns-web-member)? Its router base is
// /account/v2020, under /<lang> on a market with a language prefix (hk's
// /en). The path is all there is to go on: the same hosts serve WordPress
// and the storefront repos. Shared by the Build Version badge and the
// Langkey Finder (popup.js, bg.js).
function isMcrPath(pathname) {
  return /^(\/[^/]+)?\/account\/v2020(\/|$)/.test(pathname);
}

// The same scope as Chrome match patterns — host patterns in, their
// member-centre patterns out — for what can't call a function (the Langkey
// Finder's right-click menu, bg.js). Looser than isMcrPath: a pattern
// can't say "one segment at most" or end the base at a "/", so whatever
// acts on a match still asks isMcrPath. What must hold is that no MCR path
// is left out; test_site_scope.js checks both over the same paths.
function mcrPatterns(hostPatterns) {
  return hostPatterns.flatMap((host) =>
    ["/account/v2020*", "/*/account/v2020*"].map((path) =>
      host.replace(/\/\*$/, path),
    ),
  );
}

// Which Basic Auth injection rule covers a hostname (null = none).
// Mirrors the modifyHeaders regexFilters in rules.json — test_site_scope.js
// asserts the two stay in sync.
function authRuleFor(hostname) {
  return hostname === "localhost" ? 1 : TEST_HOST.test(hostname) ? 4 : null;
}

// Does the Build Version badge cover a hostname? Never localhost (a dev
// server has no deployed build); on buynship.com only the test-* staging
// hosts and the regional storefronts (REGIONAL_HOST) qualify — www and
// the *-workers-test / *-workers-preview origins aren't browsed directly
// (a 2024 preview build is reached through a test-* host too; WordPress
// just points the page at the other origin);
// every other hostname passes — the callers (the manifest content_scripts
// matches, SITE.isBns in popup.js) already limit those to *.buynship.vn
// and the production storefronts.
function badgeCovers(hostname) {
  if (hostname === "localhost") return false;
  return hostname === "buynship.com" || hostname.endsWith(".buynship.com")
    ? TEST_HOST.test(hostname) || REGIONAL_HOST.test(hostname)
    : true;
}

// Market Switcher table: code, flag, production host. Staging is always
// test-<code>.buynship.com. Production hosts were checked against the
// storefront repos (2026-09); the .buynship.com entries must agree with
// REGIONAL_HOST above — test_site_scope.js checks every row against the
// manifest scope, the badge scope and the staging auth rule.
const MARKETS = [
  ["hk", "🇭🇰", "www.buyandship.today"],
  ["tw", "🇹🇼", "www.buyandship.com.tw"],
  ["sg", "🇸🇬", "www.buyandship.com.sg"],
  ["my", "🇲🇾", "www.buyandship.com.my"],
  ["ph", "🇵🇭", "www.buyandship.ph"],
  ["in", "🇮🇳", "www.buyandship.in"],
  ["jp", "🇯🇵", "www.buyandship.co.jp"],
  ["cn", "🇨🇳", "www.buyandship.cn"],
  ["vn", "🇻🇳", "www.buynship.vn"],
  ["mo", "🇲🇴", "mo.buynship.com"],
  ["au", "🇦🇺", "au.buynship.com"],
  ["uk", "🇬🇧", "uk.buynship.com"],
  ["ae", "🇦🇪", "ae.buynship.com"],
  ["global", "🌐", "global.buynship.com"],
];

function marketHost(env, code) {
  return env === "production"
    ? MARKETS.find(([c]) => c === code)[2]
    : `test-${code}.buynship.com`;
}

// Market Switcher destination: the same path, query and hash on another
// market's host (URL object in, string out — popup.js navigates to it).
// hk's /en locale prefix has no twin on other markets (they 404 on it), so
// it's dropped unless the destination is hk itself (staging ↔ production
// keeps the English page).
// ponytail: another market → hk always lands on zh-HK; nothing in the path
// says the user wanted English
function marketUrl(env, code, url) {
  const path = code === "hk" ? url.pathname : editPath(url.pathname);
  return `https://${marketHost(env, code)}${path}${url.search}${url.hash}`;
}

// Which market + environment a hostname is. env: "staging" | "production"
// | "local" (localhost, no market) | null (in scope but neither, e.g.
// www.buynship.com). A test-<m> host counts as staging even for a market
// not in MARKETS (future markets are covered automatically, like rule 4).
function marketFor(hostname) {
  const m = TEST_HOST.exec(hostname);
  if (m) return { env: "staging", market: m[1] };
  const prod = MARKETS.find(([, , host]) => host === hostname);
  if (prod) return { env: "production", market: prod[0] };
  return { env: hostname === "localhost" ? "local" : null, market: null };
}

// WP Editor (bg.js editOnMarkets): the WordPress admin bar of a page fetched
// with ?format=json — in the JSON's footer.admin_bar on 2024 pages
// (parsing also undoes JSON's \/ escaping), the whole body on
// WordPress-rendered old-template pages, which print <div id="wpadminbar">.
// WordPress only sends it to someone logged in on that market's site, so
// null = not logged in there (each market is its own WordPress login).
function adminBar(body) {
  try {
    return JSON.parse(body)?.footer?.admin_bar || null;
  } catch {} // not JSON: an old-template HTML page
  return body.includes('id="wpadminbar"') ? body : null;
}

// The page's "Edit Page" link from the
// WordPress admin bar, which only a logged-in editor gets — WordPress REST
// is off everywhere, so it's the only source of the post id. Only the
// admin bar's own Edit item counts: content can carry other posts' edit links, on either side
// of the bar (since WordPress 5.4 it's printed at the top of <body>, with
// the footer as fallback). Core renders that item as
// <li … id='wp-admin-bar-edit'><a class='ab-item' href='…'>; on an archive
// or author page it links term.php / user-edit.php, which is no page here.
// WordPress writes & as &#038; (esc_url) or &amp;. null = no editable page
// (or no admin bar at all — adminBar tells the two apart).
const EDIT_ITEM =
  /id=["']wp-admin-bar-edit["'][^>]*>\s*<a\b[^>]*?href=["']([^"']*post\.php\?post=\d+(?:&|&amp;|&#0?38;)action=edit)["']/;
function editLink(body, origin) {
  const m = EDIT_ITEM.exec(adminBar(body) ?? "");
  return m ? new URL(m[1].replace(/&amp;|&#0?38;/, "&"), origin).href : null;
}

// A path without hk's leading /en (the only locale prefix in the
// storefronts) — the WP Editor batch's path and the Market Switcher's for
// every market but hk. The trailing slash is kept for the page fetch.
function editPath(pathname) {
  return pathname.replace(/^\/en(?=\/|$)/, "") || "/";
}

// Where a tab's last WP Editor report is kept in chrome.storage.session
// (bg.js writes and drops it, popup.js shows it): a key per tab, so one
// tab's run or navigation can't touch another's report.
function wpeReportKey(tabId) {
  return `wpeReport:${tabId}`;
}

// The order the WP Editor opens pages in, grouped by content language so
// same-language editors sit next to each other:
// Traditional Chinese, English, then vi / ja / zh-CN. hk is in twice — its
// zh-HK and English pages are separate Polylang posts.
const EDIT_ORDER = [
  ["hk", "tw", "mo"],
  ["hk/en", "sg", "my", "in", "ae", "au", "ph", "uk", "global"],
  ["vn"],
  ["jp"],
  ["cn"],
].flat();

// One page per selected market, in EDIT_ORDER.
function editTargets(env, codes, path) {
  return EDIT_ORDER.map((p) => p.split("/"))
    .filter(([code]) => codes.includes(code))
    .map(([code, en]) => ({
      market: code,
      url: `https://${marketHost(env, code)}${en ? `/en${path}` : path}`,
    }));
}

// The WordPress login cookie (bg.js editorLogin) and the username it
// still logs in: the value is username|expiry|token|hmac, URL-encoded in
// the jar. null = unreadable or past its expiry, i.e. not the editor —
// WordPress lets the jar keep the cookie after the token inside expires
// (12 h longer with "remember me", a session cookie without).
// ponytail: a token revoked server-side (logout everywhere) still reads as
// logged in; retry the login once on "not logged in" if that bites
const WP_LOGIN = /^wordpress_logged_in_/;
function wpUsername(value, now = Date.now() / 1000) {
  try {
    const [username, expiry] = decodeURIComponent(value).split("|");
    return Number(expiry) > now ? username : null;
  } catch {
    return null;
  }
}

if (typeof module !== "undefined")
  module.exports = {
    hostInScope,
    isMcrPath,
    mcrPatterns,
    authRuleFor,
    badgeCovers,
    MARKETS,
    marketHost,
    marketFor,
    marketUrl,
    editLink,
    adminBar,
    editPath,
    wpeReportKey,
    EDIT_ORDER,
    editTargets,
    WP_LOGIN,
    wpUsername,
  };
