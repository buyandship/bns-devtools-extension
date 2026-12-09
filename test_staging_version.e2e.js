// E2E check for the Staging Version card (popup.js initStagingVersion,
// bg.js setStagingVersion). No account and no staging: bg.js's fetch is
// stubbed as every staging market's /wp-admin — its Customizer page and
// the save — and the jar holds a login cookie for the saved account's
// username on each, so no login runs. The run is the real card's button in
// the real popup, opened over an incognito window: the card works from any
// tab.
//   1. a version that isn't one leaves the button off; a pasted preview URL
//      turns it on. The button names the repo and how many markets.
//   2. a market unticked is left out: never asked, not in the report.
//   3. the run, member centre: a market already on the version is left
//      alone, one whose account may not customize, one whose theme has no
//      such setting and one whose save WordPress refuses are reported, and
//      the rest are saved — each with the member centre's setting, the
//      version, its own theme and nonce, and a changeset of its own, never
//      the one the page offered. A market whose Customizer answers from
//      another host — production's — is reported and never saved to, and no
//      save follows a redirect. A market that answers 404 gets the VPN
//      hint. The report lists what each market it set was on before, in
//      full: the way back from a wrong click.
//   4. a popup opened afterwards shows the same report, and the market is
//      still unticked.
//   5. the same with 2019 picked: the saves are of the 2019 setting.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_staging_version.e2e.js [extension-dir]  (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { runIncognitoTest } = require("./e2e_harness");
const { MARKETS, marketHost, VERSION_SETTINGS } = require("./site-scope");

const SHA = "273d3307ff3dd8102c99de77105e836ae83fc950";
const VERSION = `3360/${SHA}`;
const OLD = `3359/${SHA}`;
const PAGE_UUID = "81f84bcb-3cd9-4337-886d-6ff703ec8be6";
const HOSTS = MARKETS.map(([code]) => marketHost("staging", code));
const host = (code) => marketHost("staging", code);
// what each odd market does; the rest hold OLD and take the save
const ODD = {
  [host("tw")]: "same",
  [host("sg")]: "forbidden",
  [host("in")]: "nosetting",
  [host("my")]: "refused",
  // its /wp-admin answers from production: a redirect off the staging host
  [host("vn")]: "elsewhere",
  // off the VPN: WordPress answers /wp-admin with an empty 404
  [host("ph")]: "offvpn",
};
const LEFT_OUT = "jp";

runIncognitoTest(async ({ ext, openPopup, worker, sleep }) => {
  await ext.evaluate(
    async ({ HOSTS }) => {
      await chrome.storage.local.set({
        devMode: true,
        showMv: true,
        openCards: { mv: true },
        wpeAccount: {
          email: "e@x",
          usernames: Object.fromEntries(HOSTS.map((h) => [h, "ed"])),
        },
      });
      for (const h of HOSTS)
        await chrome.cookies.set({
          url: `https://${h}/`,
          name: "wordpress_logged_in_e2e",
          value: encodeURIComponent("ed|9999999999|token|hmac"),
          secure: true,
        });
    },
    { HOSTS },
  );

  // right before each run: Chrome restarts an idle worker, stub and all, so
  // what it saw lives in storage.session — t_reads: the hosts whose
  // Customizer was read; t_saves: the saves
  const stub = async () =>
    (await worker()).evaluate(
      ({ ODD, VERSION, OLD, PAGE_UUID, KEYS }) => {
        let noting = Promise.resolve();
        const note = (key, item) =>
          (noting = noting.then(async () =>
            chrome.storage.session.set({
              [key]: [
                ...((await chrome.storage.session.get(key))[key] ?? []),
                item,
              ],
            }),
          ));
        const answer = (url, body, status = 200) => {
          const res = new Response(body, { status });
          Object.defineProperty(res, "url", { value: String(url) });
          return res;
        };
        const PROD = "https://www.buynship.vn/wp-admin/customize.php";
        globalThis.realFetch ??= fetch;
        globalThis.fetch = async (url, opts = {}) => {
          const { hostname, pathname } = new URL(url);
          if (!pathname.startsWith("/wp-admin/")) return realFetch(url, opts);
          const odd = ODD[hostname];
          if (pathname === "/wp-admin/customize.php") {
            // the changeset the page was asked for. Asked for none, WordPress
            // loads the newest saved draft and prints its values — here one
            // that already holds the version, which nothing has published
            const asked = new URL(url).searchParams.get("changeset_uuid");
            await note("t_reads", { hostname, asked });
            if (odd === "forbidden")
              return answer(url, "Sorry, you are not allowed", 403);
            if (odd === "offvpn") return answer(url, "", 404);
            const value = (odd === "same" || !asked ? VERSION : OLD).replace(
              "/",
              "\\/",
            );
            return answer(
              odd === "elsewhere" ? PROD : url,
              `<script>\nvar _wpCustomizeSettings = ${JSON.stringify({
                changeset: { uuid: PAGE_UUID },
                theme: { stylesheet: `theme-${hostname}` },
                nonce: { save: `save-${hostname}`, preview: "pre" },
              })};\n(function ( s ){\n${
                odd === "nosetting"
                  ? ""
                  : KEYS.map(
                      (k) =>
                        `s["${k}"] = {"value":"${value}","type":"option"};\n`,
                    ).join("")
              }})( _wpCustomizeSettings.settings );\n</script>`,
            );
          }
          // admin-ajax.php: the save
          const sent = Object.fromEntries(new URLSearchParams(opts.body));
          await note("t_saves", {
            hostname,
            method: opts.method,
            redirect: opts.redirect,
            ...sent,
          });
          return answer(
            url,
            JSON.stringify(
              odd === "refused"
                ? { success: false, data: "invalid_nonce" }
                : {
                    success: true,
                    data: {
                      setting_validities: Object.fromEntries(
                        Object.keys(JSON.parse(sent.customized)).map((k) => [
                          k,
                          true,
                        ]),
                      ),
                      changeset_status: "publish",
                    },
                  },
            ),
          );
        };
      },
      { ODD, VERSION, OLD, PAGE_UUID, KEYS: Object.values(VERSION_SETTINGS) },
    );
  const seen = (key) =>
    ext.evaluate(
      async (key) => (await chrome.storage.session.get(key))[key] ?? [],
      key,
    );

  const slot = `({
    hidden: document.querySelector('#mv').hidden,
    locked: document.querySelector('#mv').classList.contains('na'),
    go: document.querySelector('#mv-go').textContent,
    off: document.querySelector('#mv-go').disabled,
    summary: document.querySelector('#mv-summary').textContent,
    report: document.querySelector('#mv-msg').classList.contains('report'),
    msg: document.querySelector('#mv-msg').textContent,
    boxes: document.querySelectorAll('#mv-grid input').length,
  })`;
  const ready = async (popup) => {
    let seen;
    for (let i = 0; i < 20; i++) {
      seen = await popup.evaluate(slot);
      if (seen.go) break;
      await sleep(250);
    }
    return seen;
  };
  const type = (popup, text) =>
    popup.evaluate(`(() => {
      const el = document.querySelector('#mv-in');
      el.value = ${JSON.stringify(text)};
      el.dispatchEvent(new Event('input'));
    })()`);
  // the card's button pressed, and the report it ends with
  const run = async (popup) => {
    await stub();
    await popup.evaluate("document.querySelector('#mv-go').click()");
    let ran;
    for (let i = 0; i < 80; i++) {
      await sleep(250);
      ran = await popup.evaluate(slot);
      if (ran.report) break;
    }
    return ran;
  };
  // every save is that market's own, of `key`, with the version
  const own = (saves, key) =>
    saves.every(
      (s) =>
        s.method === "POST" &&
        s.redirect === "error" &&
        s.action === "customize_save" &&
        s.customize_changeset_status === "publish" &&
        s.customize_theme === `theme-${s.hostname}` &&
        s.nonce === `save-${s.hostname}` &&
        s.customize_preview_nonce === "pre" &&
        s.customized === JSON.stringify({ [key]: VERSION }),
    );

  // 1. over the incognito window
  let popup = await openPopup();
  const atRest = await ready(popup);
  await type(popup, "3360");
  const garbage = await popup.evaluate(slot);
  await type(
    popup,
    `https://test-hk.buynship.com/account/v2020/${VERSION}/account/`,
  );
  const pasted = await popup.evaluate(slot);
  console.log("at rest:", JSON.stringify(atRest));

  // 2.
  await popup.evaluate(
    `document.querySelector('#mv-grid input[data-code="${LEFT_OUT}"]').click()`,
  );
  const unticked = await popup.evaluate(slot);

  // 3.
  const ran = await run(popup);
  console.log("member:", JSON.stringify(ran));
  await popup.evaluate("window.close()").catch(() => {});
  await sleep(500);
  const reads = await seen("t_reads");
  const saves = await seen("t_saves");
  const unsaved = ["tw", "sg", "in", "vn", "ph", LEFT_OUT].map(host);
  const uuids = new Set(saves.map((s) => s.customize_changeset_uuid));
  const wasLine = ran.msg.split("\n").find((l) => l.startsWith("was ")) ?? "";
  console.log(`saves: ${saves.length}, changesets: ${uuids.size}`);

  // 4.
  popup = await openPopup();
  const reopened = await ready(popup);
  console.log("reopened:", JSON.stringify(reopened));

  // 4b. a popup opened while a batch runs can't start another
  const runningLeft = await ext.evaluate(
    async () => (await chrome.storage.session.get("mvRunning")).mvRunning,
  );
  await popup.evaluate("window.close()").catch(() => {});
  await ext.evaluate(() => chrome.storage.session.set({ mvRunning: true }));
  popup = await openPopup();
  await type(popup, VERSION);
  const midRun = await ready(popup);
  await ext.evaluate(() => chrome.storage.session.remove("mvRunning"));
  await sleep(300);
  const afterRun = await popup.evaluate(slot);

  // 4c. bg.js takes no version the card wouldn't send
  await stub();
  await ext.evaluate(() => chrome.storage.session.remove("t_saves"));
  const bad = await ext.evaluate(
    async ({ HOSTS }) => {
      const { wpeAccount: account } =
        await chrome.storage.local.get("wpeAccount");
      return chrome.runtime.sendMessage({
        setStagingVersion: {
          repo: "member",
          version: "3360/../evil",
          markets: ["hk"],
          account,
          basic: "",
        },
      });
    },
    { HOSTS },
  );
  const badSaves = await seen("t_saves");

  // 5.
  await ext.evaluate(() => chrome.storage.session.remove("t_saves"));
  await popup.evaluate(
    "document.querySelector('#mv-repo [data-repo=\"2019\"]').click()",
  );
  await type(popup, VERSION);
  const picked = await popup.evaluate(slot);
  const ran2019 = await run(popup);
  console.log("2019:", JSON.stringify(ran2019));
  await popup.evaluate("window.close()").catch(() => {});
  const saves2019 = await seen("t_saves");

  const all = MARKETS.length;
  const n = all - 1; // LEFT_OUT unticked
  const checks = {
    "the card is shown and not locked over an incognito tab":
      !atRest.hidden && !atRest.locked,
    "a checkbox per market": atRest.boxes === all,
    "names the repo and how many markets it sets":
      atRest.go === `Set member on ${all} staging markets`,
    "off without a version": atRest.off && garbage.off,
    "on with a pasted preview URL": !pasted.off,
    "an unticked market leaves the count":
      unticked.go === `Set member on ${n} staging markets`,
    "an unticked market is never asked":
      reads.length === n && !reads.some((r) => r.hostname === host(LEFT_OUT)),
    "each market's published version is read, not a saved draft's":
      reads.every((r) => r.asked && r.asked !== PAGE_UUID) &&
      saves.every(
        (s) =>
          reads.find((r) => r.hostname === s.hostname).asked ===
          s.customize_changeset_uuid,
      ),
    "saved on every ticked market but the five it couldn't or needn't":
      saves.length === n - 5 &&
      !saves.some((s) => unsaved.includes(s.hostname)),
    "each save is that market's own, of the member centre's setting": own(
      saves,
      VERSION_SETTINGS.member,
    ),
    "each save has a changeset of its own, never the page's":
      uuids.size === saves.length && !uuids.has(PAGE_UUID),
    "reports the repo, the version and each failure by market":
      ran.report &&
      ran.msg.includes("member · 3360/273d330") &&
      ran.msg.includes("⚠ no Customizer access: SG") &&
      ran.msg.includes("⚠ no such setting: IN") &&
      ran.msg.includes("⚠ save failed: invalid_nonce: MY"),
    "a market answering from another host is reported, not saved to":
      ran.msg.includes("⚠ redirected to www.buynship.vn: VN"),
    "a 404 says to check the VPN": ran.msg.includes(
      "⚠ fetch failed: HTTP 404 — on the VPN?: PH",
    ),
    "lists what the markets it set were on before, in full":
      wasLine.startsWith(`was ${OLD}: `) &&
      wasLine.includes("HK") &&
      wasLine.split(", ").length === n - 6,
    "not the ones it left alone or couldn't set":
      !/\b(TW|SG|IN|MY|VN|PH|JP)\b/.test(wasLine),
    "counts the set and the one already on it": ran.msg.includes(
      `✓ ${n - 6} set, 1 already on it`,
    ),
    "the folded card's line says how it ended":
      ran.summary === `⚠ member · ${n - 5}/${n} on 3360/273d330`,
    "a popup opened afterwards shows the report":
      reopened.report && reopened.msg === ran.msg,
    "and still has the market unticked":
      reopened.go === `Set member on ${n} staging markets`,
    "no run is left marked as running": !runningLeft,
    "a popup opened during a run can't start another":
      midRun.off && midRun.go === "Setting…",
    "and can once it ends":
      !afterRun.off && afterRun.go === `Set member on ${n} staging markets`,
    "bg.js refuses a version that isn't one":
      !bad?.ok && /version/.test(bad?.error ?? "") && !badSaves.length,
    "2019 picked names it": picked.go === `Set 2019 on ${n} staging markets`,
    "2019's saves are of the 2019 setting":
      saves2019.length === n - 5 && own(saves2019, VERSION_SETTINGS[2019]),
    "2019's report says so": ran2019.msg.includes("2019 · 3360/273d330"),
  };
  for (const [name, ok] of Object.entries(checks))
    console.log(`${ok ? "✓" : "✗"} ${name}`);
  return Object.values(checks).every(Boolean);
});
