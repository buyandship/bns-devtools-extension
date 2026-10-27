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
// Which Basic Auth injection rule covers a hostname (null = none).
// Mirrors the modifyHeaders regexFilters in rules.json — test_site_scope.js
// asserts the two stay in sync.
function authRuleFor(hostname) {
  return hostname === "localhost"
    ? 1
    : /^test-[a-z0-9-]+\.buynship\.com$/.test(hostname)
      ? 4
      : null;
}

if (typeof module !== "undefined")
  module.exports = { hostInScope, authRuleFor };
