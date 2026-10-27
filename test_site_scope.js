// Self-check for site-scope.js against the real manifest host_permissions
// and rules.json regexFilters — run `node test_site_scope.js`.
const assert = require("assert");
const {
  hostInScope,
  authRuleFor,
  badgeCovers,
  MARKETS,
  marketHost,
  marketFor,
  marketUrl,
} = require("./site-scope");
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

// Market Switcher table (MARKETS): every production host must be in the
// extension's scope (or the card sends people where the extension is
// inactive) and pass badgeCovers (the .buynship.com rows must agree with
// REGIONAL_HOST); every staging host must hit the staging auth rule; and
// marketFor must round-trip both.
const codes = MARKETS.map(([c]) => c);
assert.strictEqual(new Set(codes).size, codes.length, "duplicate market code");
for (const [code, , host] of MARKETS) {
  assert(hostInScope(host, patterns), `production host out of scope: ${host}`);
  assert(badgeCovers(host), `badgeCovers rejects production host: ${host}`);
  assert.strictEqual(marketHost("production", code), host);
  assert.deepStrictEqual(marketFor(host), { env: "production", market: code });
  const staging = marketHost("staging", code);
  assert.strictEqual(authRuleFor(staging), 4, `no auth rule for ${staging}`);
  assert.deepStrictEqual(marketFor(staging), { env: "staging", market: code });
}
assert.deepStrictEqual(marketFor("localhost"), { env: "local", market: null });
assert.deepStrictEqual(marketFor("www.buynship.com"), {
  env: null,
  market: null,
});
// a future market's staging host is staging even before it has a row
assert.deepStrictEqual(marketFor("test-kr.buynship.com"), {
  env: "staging",
  market: "kr",
});

// the switcher carries path, query and hash verbatim onto the other host
// (and drops a dev server's port)
const page = new URL(
  "https://test-hk.buynship.com/en/account/v2020/orders?tab=tracking&x=1#status",
);
assert.strictEqual(
  marketUrl("staging", "tw", page),
  "https://test-tw.buynship.com/en/account/v2020/orders?tab=tracking&x=1#status",
);
assert.strictEqual(
  marketUrl("production", "hk", page),
  "https://www.buyandship.today/en/account/v2020/orders?tab=tracking&x=1#status",
);
assert.strictEqual(
  marketUrl("staging", "hk", new URL("http://localhost:3000/mercari?q=a%20b")),
  "https://test-hk.buynship.com/mercari?q=a%20b",
);

console.log("site scope OK");
