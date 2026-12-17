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
  editLink,
  adminBar,
  editPath,
  EDIT_ORDER,
  editTargets,
  wpUsername,
  isMcrPath,
  SHIPMENT_STATUSES,
  nextShipmentStatus,
  shipmentTrackno,
  shipmentOptions,
  shipmentRequests,
  VERSION_SETTINGS,
  buildVersion,
  customizeForm,
  customizeSave,
  customizeSaved,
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

// the switcher carries path, query and hash onto the other host, minus
// hk's /en unless the destination is hk (and drops a dev server's port)
const page = new URL(
  "https://test-hk.buynship.com/en/account/v2020/orders?tab=tracking&x=1#status",
);
assert.strictEqual(
  marketUrl("staging", "tw", page),
  // hk's /en has no twin on other markets
  "https://test-tw.buynship.com/account/v2020/orders?tab=tracking&x=1#status",
);
assert.strictEqual(
  marketUrl("production", "hk", page),
  "https://www.buyandship.today/en/account/v2020/orders?tab=tracking&x=1#status",
);
assert.strictEqual(
  marketUrl("staging", "hk", new URL("http://localhost:3000/mercari?q=a%20b")),
  "https://test-hk.buynship.com/mercari?q=a%20b",
);

// WP Editor: the edit link comes from the logged-in admin bar — inside the
// ?format=json body's footer on 2024 pages, anywhere in the HTML on
// WordPress-rendered old-template pages — resolved against the market host
const STAGING_TW = "https://test-tw.buynship.com";
assert.strictEqual(
  editLink(
    JSON.stringify({
      content: { body: "<a href='/wp-admin/post.php?post=1&action=edit'>" },
      footer: {
        scripts: "",
        admin_bar:
          '<li id="wp-admin-bar-edit"><a class="ab-item" href="https://test-tw.buynship.com/wp-admin/post.php?post=4821&#038;action=edit">Edit Page</a></li>',
      },
    }),
    STAGING_TW,
  ),
  "https://test-tw.buynship.com/wp-admin/post.php?post=4821&action=edit",
);
assert.strictEqual(
  editLink(
    "<html><body><div id=\"wpadminbar\"><ul><li role='group' id='wp-admin-bar-edit'><a class='ab-item' href='/wp-admin/post.php?post=77&amp;action=edit'>Edit Page</a></li></ul></div></body></html>",
    STAGING_TW,
  ),
  "https://test-tw.buynship.com/wp-admin/post.php?post=77&action=edit",
);
// only the admin bar's own Edit item counts: a content edit link belongs to
// another post, and a page whose admin bar has no edit item has no editable
// page
assert.strictEqual(
  editLink(
    '<article><a class="post-edit-link" href="/wp-admin/post.php?post=55&amp;action=edit">Edit</a></article><div id="wpadminbar"><li id="wp-admin-bar-edit"><a href="/wp-admin/post.php?post=77&#038;action=edit">Edit Page</a></li></div>',
    STAGING_TW,
  ),
  "https://test-tw.buynship.com/wp-admin/post.php?post=77&action=edit",
);
assert.strictEqual(
  editLink(
    '<article><a class="post-edit-link" href="/wp-admin/post.php?post=55&amp;action=edit">Edit</a></article><div id="wpadminbar"><li id="wp-admin-bar-site-name"></li></div>',
    STAGING_TW,
  ),
  null,
);
// since WordPress 5.4 the admin bar is printed at the top of <body>
// (wp_body_open) — on a category archive its edit item is a term.php link,
// and the content's post edit links come after it
assert.strictEqual(
  editLink(
    "<body><div id=\"wpadminbar\"><ul><li role='group' id='wp-admin-bar-edit'><a class='ab-item' href='https://test-tw.buynship.com/wp-admin/term.php?taxonomy=category&#038;tag_ID=3'>Edit Category</a></li></ul></div><article><a class=\"post-edit-link\" href=\"/wp-admin/post.php?post=55&amp;action=edit\">Edit</a></article>",
    STAGING_TW,
  ),
  null,
);
// PHP's json_encode escapes slashes
assert.strictEqual(
  editLink(
    String.raw`{"footer":{"admin_bar":"<li role='group' id='wp-admin-bar-edit'><a href=\"https:\/\/test-tw.buynship.com\/wp-admin\/post.php?post=9&#038;action=edit\">Edit Page<\/a>"}}`,
    STAGING_TW,
  ),
  "https://test-tw.buynship.com/wp-admin/post.php?post=9&action=edit",
);
// anonymous / 404 / not-an-editor: no admin bar, no link
assert.strictEqual(
  editLink(
    JSON.stringify({ content: {}, footer: { scripts: "", script_files: [] } }),
    STAGING_TW,
  ),
  null,
);
assert.strictEqual(
  editLink("<!DOCTYPE html><h1>Not found</h1>", STAGING_TW),
  null,
);

// "not logged in" vs "no page": a page fetched by someone WordPress
// doesn't know has no admin bar at all (JSON footer without admin_bar, as
// probed on staging; HTML without #wpadminbar), while an editor on a path
// with no post gets a bar without an Edit item
assert.strictEqual(
  adminBar(JSON.stringify({ footer: { scripts: "", script_files: [] } })),
  null,
);
assert.strictEqual(adminBar("<!DOCTYPE html><h1>About us</h1>"), null);
assert.strictEqual(
  adminBar(JSON.stringify({ footer: { admin_bar: '<div id="wpadminbar">' } })),
  '<div id="wpadminbar">',
);
assert(
  adminBar('<body><div id="wpadminbar" class="nojq nojs"><ul></ul></div>'),
);

// the batch's path: hk's /en locale prefix dropped (no other market has
// one), the trailing slash kept for the page fetch
assert.strictEqual(editPath("/en/shipping/pricing/"), "/shipping/pricing/");
assert.strictEqual(editPath("/shipping/pricing/"), "/shipping/pricing/");
assert.strictEqual(editPath("/terms"), "/terms");
assert.strictEqual(editPath("/en/"), "/");
assert.strictEqual(editPath("/en"), "/");
assert.strictEqual(editPath("/"), "/");
assert.strictEqual(editPath("/english-day/"), "/english-day/"); // not a prefix

// EDIT_ORDER covers every market once, plus hk's English page
assert.deepStrictEqual([...EDIT_ORDER].sort(), [...codes, "hk/en"].sort());

// fan-out in EDIT_ORDER (language groups), not MARKETS order: hk twice
// (zh-HK post, then English post after mo), deselected markets absent
assert.deepStrictEqual(
  editTargets("staging", ["vn", "sg", "hk", "tw", "mo"], "/terms/"),
  [
    { market: "hk", url: "https://test-hk.buynship.com/terms/" },
    { market: "tw", url: "https://test-tw.buynship.com/terms/" },
    { market: "mo", url: "https://test-mo.buynship.com/terms/" },
    { market: "hk", url: "https://test-hk.buynship.com/en/terms/" },
    { market: "sg", url: "https://test-sg.buynship.com/terms/" },
    { market: "vn", url: "https://test-vn.buynship.com/terms/" },
  ],
);
assert.deepStrictEqual(editTargets("production", ["hk", "mo"], "/"), [
  { market: "hk", url: "https://www.buyandship.today/" },
  { market: "mo", url: "https://mo.buynship.com/" },
  { market: "hk", url: "https://www.buyandship.today/en/" },
]);
assert.deepStrictEqual(editTargets("staging", [], "/terms/"), []);

// the WP Editor's "logged in as the editor?" check: a wordpress_logged_in_*
// cookie value is username|expiry|token|hmac, URL-encoded in the jar
const NOW = 1762900000; // before the cookies' 1762934400 expiry
assert.strictEqual(
  wpUsername("bns.editor%7C1762934400%7Cabc123%7Cdef456", NOW),
  "bns.editor",
);
assert.strictEqual(
  wpUsername("editor%40buyandship.com%7C1762934400%7Cabc%7Cdef", NOW),
  "editor@buyandship.com",
);
assert.strictEqual(wpUsername("plain|1762934400|abc|def", NOW), "plain");
assert.strictEqual(wpUsername("%E0%A4%A", NOW), null); // malformed: not anyone
// WordPress lets the jar keep a cookie past the token's expiry (a 12 h
// grace with "remember me", a session cookie without): no longer anyone
assert.strictEqual(
  wpUsername("bns.editor%7C1762934400%7Cabc123%7Cdef456", 1762934400),
  null,
);

// isMcrPath: where the member centre (bns-web-member) is served — its
// router base, with or without a market's language prefix
for (const path of [
  "/account/v2020/account",
  "/account/v2020", // the base itself
  "/en/account/v2020/shipments/status/all", // hk English
  "/account/v2020/1234/abc123/account/", // a staging preview build
])
  assert(isMcrPath(path), path);
assert(!isMcrPath("/")); // a storefront page
assert(!isMcrPath("/account/")); // WordPress's own /account
assert(!isMcrPath("/account/v20200/x")); // "/" boundary after the base
assert(!isMcrPath("/a/b/account/v2020/x")); // one prefix segment at most
assert(!isMcrPath("/wp-admin/post.php"));

// Test Shipments. nextShipmentStatus: one step along the lifecycle, and the
// usual target for a status that has no next step
assert.strictEqual(nextShipmentStatus("publish"), "bns_in");
assert.strictEqual(nextShipmentStatus("bns_warehouse_in"), "bns_warehouse");
assert.strictEqual(nextShipmentStatus("bns_warehouse"), "bns_complete");
assert.strictEqual(nextShipmentStatus("bns_complete"), "bns_complete");
for (const side of ["bns_unclaim", "bns_problem", "?", undefined])
  assert.strictEqual(nextShipmentStatus(side), "bns_warehouse");
assert.strictEqual(SHIPMENT_STATUSES.length, 8);

// shipmentTrackno: AAA_ and nine digits, something the declaration form
// would take
assert.strictEqual(shipmentTrackno(0), "AAA_000000000");
assert.strictEqual(shipmentTrackno(0.308856557), "AAA_308856557");
assert.match(shipmentTrackno(), /^AAA_\d{9}$/);

// shipmentOptions: /api/settings as test-tw answers it
const TW_SETTINGS = {
  warehouses: {
    "warehouse-4px-uspdx": { name: "美國波特蘭 (免稅)", currency: "usd" },
    "warehouse-qs-osaka": { name: "日本茨城/千葉", currency: "jpy" },
  },
  declaration_categories: [
    [
      "Home, Garden & Tools",
      "家庭及寵物",
      [
        ["57019000", "家居", "home"],
        ["39241000", "廚房", "recipe"],
      ],
    ],
  ],
};
assert.deepStrictEqual(shipmentOptions(TW_SETTINGS), {
  warehouses: [
    ["warehouse-4px-uspdx", "美國波特蘭 (免稅) · 4px-uspdx"],
    ["warehouse-qs-osaka", "日本茨城/千葉 · qs-osaka"],
  ],
  category: "57019000",
  canDeclare: true,
});
// a market that answers without them: nothing to offer, not a throw
const NO_OPTIONS = { warehouses: [], category: null, canDeclare: true };
assert.deepStrictEqual(shipmentOptions({}), NO_OPTIONS);
assert.deepStrictEqual(shipmentOptions(null), NO_OPTIONS);
// test-global: declaring is switched off for members
assert.strictEqual(
  shipmentOptions({
    declaration_categories: [],
    shipping: { user_create_shipment: "no" },
  }).canDeclare,
  false,
);

// shipmentRequests: Create declares, then sets the status; at publish the
// declaration is all there is; Update only sets
const CREATE = { warehouse: "warehouse-qs-osaka", category: "57019000" };
const made = shipmentRequests({
  create: CREATE,
  trackno: "AAA_1",
  status: "bns_warehouse",
  weight: "15.2",
});
assert.deepStrictEqual(
  made.map((r) => `${r.method} ${r.path}`),
  ["POST /api/shipments", "POST /api/tests/shipments/AAA_1"],
);
assert.deepStrictEqual(made[0].body, {
  shipment_type: "shipment-type-consolidate",
  warehouse_id: "warehouse-qs-osaka",
  courier_trackno: "AAA_1",
  content: [
    { name: "Test item", price: 100, quantity: 1, category2: "57019000" },
  ],
  insurance: "no",
  share: "no",
});
assert.deepStrictEqual(made[1].body, {
  weight: "15.2",
  status: "bns_warehouse",
});
assert.strictEqual(
  shipmentRequests({
    create: CREATE,
    trackno: "AAA_1",
    status: "publish",
    weight: "1",
  }).length,
  1,
);
assert.deepStrictEqual(
  shipmentRequests({ trackno: "AAA_2", status: "bns_in", weight: "3" }),
  [
    {
      method: "POST",
      path: "/api/tests/shipments/AAA_2",
      body: { weight: "3", status: "bns_in" },
    },
  ],
);

// --- Staging Version (docs/design/staging-version.md) ---
const SHA = "273d3307ff3dd8102c99de77105e836ae83fc950";
// the two repos whose build a market's Customizer names (the theme's
// registerThemeSettings in bns-coupons)
assert.deepStrictEqual(VERSION_SETTINGS, {
  member: "storetype_theme_2019_member_version",
  2019: "storetype_theme_2019_version",
});
const MEMBER_VERSION = VERSION_SETTINGS.member;
// the value itself, a release note's line, a preview URL
assert.strictEqual(buildVersion(`3360/${SHA}`), `3360/${SHA}`);
assert.strictEqual(buildVersion(` \`3360/${SHA}\`\n`), `3360/${SHA}`);
assert.strictEqual(
  buildVersion(
    `https://test-hk.buynship.com/account/v2020/3360/${SHA}/account/`,
  ),
  `3360/${SHA}`,
);
assert.strictEqual(buildVersion("3360"), null);
assert.strictEqual(buildVersion(`3360/${SHA.slice(1)}`), null); // short sha
assert.strictEqual(buildVersion(`3360/${SHA}0`), null); // long sha
assert.strictEqual(buildVersion(`/${SHA}`), null);
// two versions in one paste (a release note's "old -> new"): which one is
// meant is a guess, and the first is the old one
const SHA_B = SHA.replace(/^2/, "3");
assert.strictEqual(buildVersion(`3359/${SHA} -> 3360/${SHA_B}`), null);
assert.strictEqual(buildVersion(`3359/${SHA}\n3360/${SHA}`), null);
// the same one twice is still one: a preview URL beside its own value
assert.strictEqual(
  buildVersion(`3360/${SHA} https://x/account/v2020/3360/${SHA}/account/`),
  `3360/${SHA}`,
);
// a path with no build in it: the digits that end the word before the sha
// aren't one (…/v2020/<sha>/ read as build 2020)
assert.strictEqual(
  buildVersion(`https://test-hk.buynship.com/account/v2020/${SHA}/account/`),
  null,
);
assert.strictEqual(buildVersion(`bns-web-revamp2019/${SHA}`), null);
// nor is a sha that runs on into something else
assert.strictEqual(buildVersion(`3360/${SHA}xyz`), null);
assert.strictEqual(buildVersion(`3360/${SHA}_1`), null);
assert.strictEqual(buildVersion(""), null);

// customize.php as WordPress prints it (wp_json_encode: "/" as "\/")
const customizer = (settings) => `<script type="text/javascript">
		var _wpCustomizeSettings = {"changeset":{"uuid":"81f84bcb-3cd9-4337-886d-6ff703ec8be6","branching":false},"theme":{"stylesheet":"buyandship-hk-2019","active":true},"url":{"home":"https:\\/\\/test-hk.buynship.com\\/"},"nonce":{"save":"afc3bf62a8","preview":"b31272ee99","switch_themes":"0123456789"}};
		_wpCustomizeSettings.initialClientTimestamp = _.now();
		_wpCustomizeSettings.controls = {};
		_wpCustomizeSettings.settings = {};
		(function ( s ){
s["blogname"] = {"value":"Buyandship","transport":"postMessage","dirty":false,"type":"option"};
${settings}})( _wpCustomizeSettings.settings );
</script>`;
const FORM = {
  nonce: "afc3bf62a8",
  preview: "b31272ee99",
  theme: "buyandship-hk-2019",
};
assert.deepStrictEqual(
  customizeForm(
    customizer(
      `s["${MEMBER_VERSION}"] = {"value":"3359\\/${SHA}","transport":"refresh","dirty":false,"type":"option"};\n`,
    ),
    MEMBER_VERSION,
  ),
  { ...FORM, was: `3359/${SHA}` },
);
// each repo's own setting: the 2019 one isn't read as the member centre's
const BOTH = customizer(
  `s["${VERSION_SETTINGS[2019]}"] = {"value":"812\\/${SHA}","type":"option"};\ns["${MEMBER_VERSION}"] = {"value":"3359\\/${SHA}","type":"option"};\n`,
);
assert.strictEqual(customizeForm(BOTH, MEMBER_VERSION).was, `3359/${SHA}`);
assert.strictEqual(
  customizeForm(BOTH, VERSION_SETTINGS[2019]).was,
  `812/${SHA}`,
);
// a market whose theme has no such setting: the form, and no version
assert.deepStrictEqual(customizeForm(customizer(""), MEMBER_VERSION), {
  ...FORM,
  was: null,
});
// a setting never saved is an empty string, not a missing one
assert.strictEqual(
  customizeForm(
    customizer(
      `s["${MEMBER_VERSION}"] = {"value":"","transport":"refresh","dirty":false,"type":"option"};\n`,
    ),
    MEMBER_VERSION,
  ).was,
  "",
);
// not the Customizer: the login page, or "not allowed to customize"
for (const body of [
  "<!DOCTYPE html><form id=loginform>",
  "var _wpCustomizeSettings = {oops};",
  'var _wpCustomizeSettings = {"theme":{}};',
])
  assert.strictEqual(customizeForm(body, MEMBER_VERSION), null);

// what the Customizer's own save posts (the curl it was copied from), with
// a changeset of this save's own
const UUID = "0f0e0d0c-1111-4222-8333-444455556666";
assert.deepStrictEqual(
  Object.fromEntries(
    new URLSearchParams(
      customizeSave(FORM, VERSION_SETTINGS[2019], `3360/${SHA}`, UUID),
    ),
  ),
  {
    pll_ajax_backend: "1",
    wp_customize: "on",
    customize_theme: "buyandship-hk-2019",
    nonce: "afc3bf62a8",
    customize_changeset_uuid: UUID,
    customized: JSON.stringify({ [VERSION_SETTINGS[2019]]: `3360/${SHA}` }),
    customize_changeset_status: "publish",
    action: "customize_save",
    customize_preview_nonce: "b31272ee99",
  },
);

// WordPress's answer: null = saved, else why not
assert.strictEqual(
  customizeSaved(
    {
      success: true,
      data: {
        setting_validities: { [MEMBER_VERSION]: true },
        changeset_status: "publish",
      },
    },
    MEMBER_VERSION,
  ),
  null,
);
assert.strictEqual(
  customizeSaved({ success: false, data: "invalid_nonce" }, MEMBER_VERSION),
  "invalid_nonce",
);
assert.strictEqual(
  customizeSaved(
    {
      success: false,
      data: { code: "changeset_locked", message: "Locked" },
    },
    MEMBER_VERSION,
  ),
  "changeset_locked",
);
// taken, but not as a publish (an account that may not publish)
assert.strictEqual(
  customizeSaved(
    {
      success: true,
      data: {
        setting_validities: { [MEMBER_VERSION]: true },
        changeset_status: "draft",
      },
    },
    MEMBER_VERSION,
  ),
  "not published (draft)",
);
// published without the setting: WordPress drops one it doesn't know
assert.strictEqual(
  customizeSaved(
    {
      success: true,
      data: { setting_validities: {}, changeset_status: "publish" },
    },
    MEMBER_VERSION,
  ),
  "setting not taken",
);
assert.strictEqual(
  customizeSaved(
    {
      success: true,
      data: {
        setting_validities: {
          [MEMBER_VERSION]: { bad: { message: "Invalid value." } },
        },
        changeset_status: "publish",
      },
    },
    MEMBER_VERSION,
  ),
  "Invalid value.",
);
// another setting's validity isn't this one's
assert.strictEqual(
  customizeSaved(
    {
      success: true,
      data: {
        setting_validities: { [MEMBER_VERSION]: true },
        changeset_status: "publish",
      },
    },
    VERSION_SETTINGS[2019],
  ),
  "setting not taken",
);
assert.strictEqual(customizeSaved(null, MEMBER_VERSION), "no answer");
assert.strictEqual(customizeSaved("0", MEMBER_VERSION), "no answer"); // admin-ajax's "0"

console.log("site scope OK");
