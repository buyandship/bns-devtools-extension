// Self-check for the pure part of langkey-routes.js (which pages a key is
// on): the file bns-web-member's build writes, joined to the router's
// records — run `node test_langkey_routes.js`. Whether the build writes
// that file right is tested where it is written (bns-web-member's
// src/tests/unit/langkeyRoutes.spec.ts); the panel on a real vue-router is
// test_langkey_routes.e2e.js's job.
const assert = require("assert");
const { join, VERSION } = require("./langkey-routes");

// what scripts/langkey-routes.ts emits, cut down
const file = {
  version: VERSION,
  routes: [
    { path: "/account", children: true }, // 0: the layout
    { path: "/account", children: false }, // 1: its index page, same path
    { path: "/shipments/new", children: false }, // 2
    { path: "/shipments/status/:status", children: false }, // 3
    { path: "/demo", children: false }, // 4: a production router drops it
  ],
  keys: {
    account_nav: [0],
    account_title: [1],
    address_title: [1, 2],
    demo_title: [4],
    demo_and_new: [4, 2],
  },
  likely: { reason_lost: [3], demo_guess: [4] },
  shared: ["nav_account"],
  sharedLikely: ["alert_error"],
};
// vue-router's records, as far as join() looks at them
const record = (path, children = [], aliasOf) => ({ path, children, aliasOf });
const index = record("/account");
const layout = record("/account", [index]);
const fresh = record("/shipments/new");
const status = record("/shipments/status/:status");
const alias = record("/ship/new", [], fresh);
const added = record("/added-at-runtime"); // the file has never heard of it
const records = [index, layout, fresh, status, alias, added];

const data = join(file, records);
const labels = (parts) => (parts ?? []).map((p) => p.label);

// --- a record's part: by path, and by sub-pages where two share one --------
assert.strictEqual(data.partOf.get(layout).label, "/account/*");
assert.strictEqual(data.partOf.get(index).label, "/account");
assert.notStrictEqual(data.partOf.get(layout), data.partOf.get(index));
assert.deepStrictEqual([...data.partOf.get(layout).keys], ["account_nav"]);
assert.deepStrictEqual(
  [...data.partOf.get(index).keys],
  ["account_title", "address_title"],
);
// an alias is its route: the same part, so its tag comes once
assert.strictEqual(data.partOf.get(alias), data.partOf.get(fresh));
// a route only the router has gets no part, and breaks nothing
assert.strictEqual(data.partOf.get(added), undefined);

// --- a key's pages ----------------------------------------------------------
assert.deepStrictEqual(labels(data.byKey.get("address_title")), [
  "/account",
  "/shipments/new",
]);
// a route only the file has isn't a page of this build
assert.strictEqual(data.byKey.get("demo_title"), undefined);
assert.deepStrictEqual(labels(data.byKey.get("demo_and_new")), [
  "/shipments/new",
]);
// the same parts on both sides: the panel compares them by identity
assert.strictEqual(data.byKey.get("account_title")[0], data.partOf.get(index));

// --- keys built at runtime: a guess, kept apart ----------------------------
assert.deepStrictEqual(labels(data.likely.get("reason_lost")), [
  "/shipments/status/:status",
]);
assert.deepStrictEqual([...data.partOf.get(status).likely], ["reason_lost"]);
assert.strictEqual(data.partOf.get(status).keys.size, 0);
assert.strictEqual(data.likely.get("demo_guess"), undefined);

// --- the code every page loads ---------------------------------------------
assert(data.shared.has("nav_account") && !data.shared.has("account_title"));
assert(data.sharedLikely.has("alert_error"));

// a path one record has needs no telling apart: `children` may disagree
// (a route whose sub-pages are added or dropped at runtime)
const lone = join({ ...file, routes: [{ path: "/a", children: true }] }, [
  record("/a"),
]);
assert.strictEqual(lone.partOf.size, 1);

console.log("ok");
