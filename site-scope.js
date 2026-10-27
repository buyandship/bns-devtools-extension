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
// test-* staging hosts on buynship.com — shared by the auth-rule map and
// the badge scope below
const TEST_HOST = /^test-[a-z0-9-]+\.buynship\.com$/;

// Which Basic Auth injection rule covers a hostname (null = none).
// Mirrors the modifyHeaders regexFilters in rules.json — test_site_scope.js
// asserts the two stay in sync.
function authRuleFor(hostname) {
  return hostname === "localhost" ? 1 : TEST_HOST.test(hostname) ? 4 : null;
}

// Does the Build Version badge cover a hostname? Never localhost (a dev
// server has no deployed build); on buynship.com only the test-* staging
// hosts qualify — www and the *-workers-test / *-workers-preview origins
// aren't browsed directly (a 2024 preview build is reached through a
// test-* host too; WordPress just points the page at the other origin);
// every other hostname passes — the callers (the manifest content_scripts
// matches, SITE.isBns in popup.js) already limit those to *.buynship.vn
// and the production storefronts.
function badgeCovers(hostname) {
  if (hostname === "localhost") return false;
  return hostname === "buynship.com" || hostname.endsWith(".buynship.com")
    ? TEST_HOST.test(hostname)
    : true;
}

if (typeof module !== "undefined")
  module.exports = { hostInScope, authRuleFor, badgeCovers };
