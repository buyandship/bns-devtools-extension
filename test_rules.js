// Self-check for rules.json — run `node test_rules.js` after any edit.
const assert = require("node:assert");
const rules = require("./rules.json");
const manifest = require("./manifest.json");

assert.strictEqual(
  manifest.declarative_net_request.rule_resources[0].path,
  "rules.json",
);
const ids = rules.map((r) => r.id);
assert.strictEqual(new Set(ids).size, ids.length, "duplicate rule ids");

const inject = rules.find((r) => r.action.type === "modifyHeaders");
const excludes = rules.filter((r) => r.action.type === "allow");
assert(inject, "no injection rule");
assert.strictEqual(inject.action.requestHeaders[0].header, "Authorization");
for (const r of excludes) {
  assert(
    r.priority > inject.priority,
    `exclusion rule ${r.id} must outrank the injection rule`,
  );
}

// DNR applies regexFilter case-insensitively by default, hence the "i".
const re = new RegExp(inject.condition.regexFilter, "i");

const markets = "global hk mo jp sg tw my in ae au ph uk vn cn".split(" ");
const shouldMatch = [
  "http://localhost/",
  "http://localhost:3000/api/foo",
  "ws://localhost:3000/_nuxt/hmr",
  "https://test-kr.buynship.com/", // future market: covered automatically
  ...markets.map((m) => `https://test-${m}.buynship.com/`),
];
const mustNotMatch = [
  "https://buynship.com/",
  "https://www.buynship.com/", // production must never get the gate header
  "https://test.buynship.com/", // deliberately out of scope
  "https://bns-web-revamp2024-workers-test.buynship.com/", // deliberately out of scope
  "https://mytest.buynship.com/",
  "https://test-hk.buynship.com.evil.com/",
  "https://evil.com/test-hk.buynship.com",
  "http://127.0.0.1:3000/", // known gotcha: browse via localhost instead
];
for (const url of shouldMatch) assert(re.test(url), `should match: ${url}`);
for (const url of mustNotMatch) assert(!re.test(url), `must NOT match: ${url}`);

console.log("rules.json OK");
