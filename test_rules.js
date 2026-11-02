// Self-check for rules.json — run `node test_rules.js` after any edit.
const assert = require("node:assert");
const rules = require("./rules.json");
const manifest = require("./manifest.json");

assert.strictEqual(
  manifest.declarative_net_request.rule_resources[0].path,
  "rules.json",
);
// Chrome caps the manifest description at 132 characters; unpacked loads
// don't check, so it drifted over unnoticed once
assert(
  manifest.description.length <= 132,
  `manifest description is ${manifest.description.length} chars (max 132)`,
);
const ids = rules.map((r) => r.id);
assert.strictEqual(new Set(ids).size, ids.length, "duplicate rule ids");

// One injection rule per scope (localhost / staging) so the popup can toggle
// them individually via updateStaticRules. popup.html's data-rule switches
// hardcode these ids — checked against popup.html below.
const LOCALHOST_ID = 1;
const STAGING_ID = 4;

const injects = rules.filter((r) => r.action.type === "modifyHeaders");
const excludes = rules.filter((r) => r.action.type === "allow");
assert.deepStrictEqual(
  injects.map((r) => r.id).sort((a, b) => a - b),
  [LOCALHOST_ID, STAGING_ID],
  "injection rule ids must match popup.html's data-rule attributes",
);
const popupRuleIds = [
  ...require("node:fs")
    .readFileSync(`${__dirname}/popup.html`, "utf8")
    .matchAll(/data-rule="(\d+)"/g),
].map((m) => Number(m[1]));
assert.deepStrictEqual(
  popupRuleIds.sort((a, b) => a - b),
  [LOCALHOST_ID, STAGING_ID],
  "popup.html data-rule switches drifted from rules.json injection ids",
);
for (const inj of injects) {
  assert.strictEqual(inj.action.requestHeaders[0].header, "Authorization");
}
const creds = new Set(injects.map((r) => r.action.requestHeaders[0].value));
assert.strictEqual(creds.size, 1, "injection rules must share one credential");
// Strict base64 (what atob accepts) — popup.js decodes this at init, and an
// undecodable value would kill the popup before any handler is attached.
const cred = [...creds][0];
assert.match(
  cred,
  /^Basic (?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/,
  "credential must be 'Basic <base64>' — popup.js decodes it",
);
assert(
  Buffer.from(cred.slice(6), "base64").toString().includes(":"),
  "credential must decode to user:pass — popup.js splits on ':'",
);
// The scope rules must differ only in regexFilter, or toggling a scope
// switch in the popup would change more than its scope.
assert.deepStrictEqual(
  injects[0].condition.resourceTypes,
  injects[1].condition.resourceTypes,
  "injection rules must cover the same resourceTypes",
);
for (const r of excludes) {
  for (const inj of injects) {
    assert(
      r.priority > inj.priority,
      `exclusion rule ${r.id} must outrank injection rule ${inj.id}`,
    );
  }
}

// DNR applies regexFilter case-insensitively by default, hence the "i".
const reById = new Map(
  injects.map((r) => [r.id, new RegExp(r.condition.regexFilter, "i")]),
);
const localhostRe = reById.get(LOCALHOST_ID);
const stagingRe = reById.get(STAGING_ID);

const markets = "global hk mo jp sg tw my in ae au ph uk vn cn".split(" ");
const localhostUrls = [
  "http://localhost/",
  "http://localhost:3000/api/foo",
  "ws://localhost:3000/_nuxt/hmr",
];
const stagingUrls = [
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
// Each scope's rule must match only its own URLs — the popup's per-scope
// switches rely on the rules staying disjoint.
for (const url of localhostUrls) {
  assert(localhostRe.test(url), `localhost rule should match: ${url}`);
  assert(!stagingRe.test(url), `staging rule must NOT match: ${url}`);
}
for (const url of stagingUrls) {
  assert(stagingRe.test(url), `staging rule should match: ${url}`);
  assert(!localhostRe.test(url), `localhost rule must NOT match: ${url}`);
}
for (const url of mustNotMatch) {
  assert(
    !localhostRe.test(url) && !stagingRe.test(url),
    `must NOT match: ${url}`,
  );
}

// Basic Auth must never reach production. Since the manifest now grants
// host permissions on the production storefronts (for the other tools),
// Chrome no longer blocks a bad injection rule there — these regexes are
// the only guard. Derive the URLs from the manifest so every future
// host_permissions addition is checked automatically.
const permittedHosts = manifest.host_permissions
  .filter((p) => !p.includes("localhost"))
  .map((p) => p.replace("*://*.", "").replace("/*", ""));
for (const host of permittedHosts) {
  for (const url of [`https://${host}/`, `https://www.${host}/`]) {
    assert(
      !localhostRe.test(url) && !stagingRe.test(url),
      `production must never get the gate header: ${url}`,
    );
  }
}

// The Event Console scope (content_scripts.matches) and the A/B switcher
// scope (host_permissions) are defined per tool but currently identical —
// a domain added to only one fails asymmetrically and silently.
assert.deepStrictEqual(
  [...manifest.host_permissions].sort(),
  [...manifest.content_scripts[0].matches].sort(),
  "host_permissions and content_scripts.matches drifted — add new domains " +
    "to both (or update this assert if the divergence is intentional)",
);

// ua_rules.json: the Cloudflare bot-check bypass token rides on every
// in-scope request once switched on in the settings menu (off by default
// since 2026-11). It lives in its own ruleset so the Basic Auth master
// toggle (which disables the whole "rules" ruleset) can't switch it off.
const uaRules = require("./ua_rules.json");
assert.deepStrictEqual(manifest.declarative_net_request.rule_resources[1], {
  id: "ua",
  enabled: false,
  path: "ua_rules.json",
});
assert.strictEqual(uaRules.length, 1);
const ua = uaRules[0];
assert.deepStrictEqual(ua.action.requestHeaders, [
  // lowercase: Chrome documents the append allowlist as case sensitive
  { header: "user-agent", operation: "append", value: "P5B0EU" },
]);
assert.deepStrictEqual(
  [...ua.condition.requestDomains].sort(),
  [...permittedHosts, "localhost"].sort(),
  "ua_rules.json requestDomains drifted from host_permissions",
);
// an allow rule with priority >= ours would strip the token from its
// requests (e.g. the localhost proxy paths)
for (const r of excludes)
  assert(ua.priority > r.priority, `UA rule must outrank allow rule ${r.id}`);

console.log("rules.json OK");
