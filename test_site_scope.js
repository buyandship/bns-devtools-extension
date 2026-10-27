// Self-check for site-scope.js against the real manifest host_permissions
// and rules.json regexFilters — run `node test_site_scope.js`.
const assert = require("assert");
const { hostInScope, authRuleFor, badgeCovers } = require("./site-scope.js");
const patterns = require("./manifest.json").host_permissions;

// covered
assert(hostInScope("localhost", patterns));
assert(hostInScope("test-my.buynship.com", patterns));
assert(hostInScope("buynship.com", patterns));
assert(hostInScope("www.buyandship.com.tw", patterns));
assert(hostInScope("buyandship.co.jp", patterns));

// not covered
assert(!hostInScope("github.com", patterns));
assert(!hostInScope("evil-buynship.com", patterns)); // "." label boundary
assert(!hostInScope("buynship.com.evil.com", patterns));
assert(!hostInScope("localhost.evil.com", patterns));

// authRuleFor must agree with the modifyHeaders regexFilters in rules.json
const injectRules = require("./rules.json").filter(
  (r) => r.action.type === "modifyHeaders",
);
const ruleFor = (hostname) =>
  injectRules.find((r) =>
    new RegExp(r.condition.regexFilter).test(`https://${hostname}/`),
  )?.id ?? null;
for (const hostname of [
  "localhost",
  "test-my.buynship.com",
  "test-hk2.buynship.com",
  "www.buynship.com",
  "buynship.com",
  "www.buyandship.com.tw",
  "github.com",
]) {
  assert.strictEqual(authRuleFor(hostname), ruleFor(hostname), hostname);
}

// change detector: the probes above can't see an inject rule that matches
// none of them, so any inject-scope edit must fail here until authRuleFor
// and the probes are re-synced by hand
assert.deepStrictEqual(
  injectRules.map((r) => r.condition.regexFilter).sort(),
  [
    "^(https?|wss?)://localhost(:\\d+)?/",
    "^(https?|wss?)://test-[a-z0-9-]+\\.buynship\\.com(:\\d+)?/",
  ].sort(),
);

// badgeCovers: on buynship.com only test-* staging and the regional
// storefronts (mo/au/uk/ae/global) show the badge; everything else
// (manifest-limited to *.buynship.vn + the production storefronts) keeps it
assert(badgeCovers("test-my.buynship.com"));
assert(badgeCovers("test-hk2.buynship.com"));
assert(badgeCovers("mo.buynship.com"));
assert(badgeCovers("au.buynship.com"));
assert(badgeCovers("uk.buynship.com"));
assert(badgeCovers("ae.buynship.com"));
assert(badgeCovers("global.buynship.com"));
assert(badgeCovers("buynship.vn"));
assert(badgeCovers("www.buynship.vn"));
assert(badgeCovers("www.buyandship.com.tw"));
assert(badgeCovers("buyandship.co.jp"));
assert(!badgeCovers("localhost"));
assert(!badgeCovers("buynship.com"));
assert(!badgeCovers("www.buynship.com"));
assert(!badgeCovers("my-test.buynship.com")); // *-test ≠ test-*
assert(!badgeCovers("foo.test-my.buynship.com")); // no sub-subdomains
assert(!badgeCovers("www.mo.buynship.com")); // regional hosts: exact only
assert(!badgeCovers("th.buynship.com")); // dead host, deliberately excluded

// change detector: the Build Version content script must still inject on
// every extension host except localhost (match patterns can't express
// "test-*.", so badgeCovers draws the buynship.com line at runtime) —
// popup.js locks its card from SITE.badgeCovered, built on the same
// isBns-minus-localhost base
const badgeEntry = require("./manifest.json").content_scripts.find((e) =>
  e.js.includes("build-version.js"),
);
assert.deepStrictEqual(
  [...badgeEntry.matches].sort(),
  patterns.filter((p) => !p.includes("localhost")).sort(),
);

console.log("site scope OK");
