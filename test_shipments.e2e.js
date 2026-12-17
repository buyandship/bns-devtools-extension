// E2E check for the Test Shipments card over an INCOGNITO tab. Its requests
// have to leave from the tab itself: sent from the popup or the service
// worker they would carry the regular profile's login, and the shipment
// would land on the wrong account without a word.
//
// A stub of the three endpoints records what arrives. Asserts that ＋ new,
// clicked with the card folded, declares a shipment and sets its status as
// the incognito tab's user, reloads the tab and remembers the tracking
// number; that Update then aims at it; that a refused update is reported,
// remembered as nothing and leaves the form as submitted; that a 200 which
// isn't the API's answer is a failure too; that a job naming another
// origin than the tab's sends nothing; that a tick saved with developer
// options off loads the warehouses once the 7-tap unlock shows the card;
// and that on a market where members can't declare, ＋ new says so and
// sends nothing.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_shipments.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const { isDeepStrictEqual } = require("util");
const { runIncognitoTest } = require("./e2e_harness");

const SETTINGS = {
  warehouses: {
    "warehouse-qs-osaka": { name: "Osaka", currency: "jpy" },
    "warehouse-4px-uspdx": { name: "Portland", currency: "usd" },
  },
  declaration_categories: [["Home", "Home", [["57019000", "Home", "home"]]]],
};

const seen = []; // every API request the stub got
// the settings answer is held until the scenario lets it go: the popup's
// first paint must not wait for it
let releaseSettings;
const settingsHeld = new Promise((r) => (releaseSettings = r));
function serve(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  if (!pathname.startsWith("/api/")) return false;
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : null;
    seen.push({
      call: `${req.method} ${pathname}`,
      cookie: req.headers.cookie ?? "",
      body,
    });
    const reply = (status, json) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(json));
    };
    // only the keys asked for, as the real endpoint answers: a key the
    // card stops asking for must go missing here too
    if (pathname === "/api/settings")
      return settingsHeld.then(() =>
        reply(200, {
          data: Object.fromEntries(
            searchParams.getAll("k[]").map((k) => [k, SETTINGS[k]]),
          ),
        }),
      );
    if (pathname === "/api/shipments")
      return reply(201, { data: { status: "publish", shipment_id: 1 } });
    // the real endpoint takes any status; the stub refuses one, to have a
    // failure to show
    if (body?.status === "bns_problem")
      return reply(422, { error: { code: "422", message: "refused" } });
    // ...and answers another as a server that isn't the API would: 200, HTML
    if (body?.status === "bns_unclaim") {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end("<title>log in</title>");
    }
    reply(200, { data: { message: "updated" } });
  });
  return true;
}

runIncognitoTest(
  async ({ ext, sitePage, win, SITE, openPopup, sleep }) => {
    const host = new URL(SITE).host;
    // the card is a developer option; and a DIFFERENT login in each jar, so a request
    // sent from the wrong place shows
    await ext.evaluate(
      (SITE) =>
        Promise.all([
          chrome.storage.local.set({ devMode: true, showShipments: true }),
          chrome.cookies.set({ url: SITE, name: "who", value: "regular" }),
        ]),
      SITE,
    );
    await sitePage.evaluate(() => {
      document.cookie = "who=incognito; path=/";
      window.__loaded = "before";
    });

    const popup = await openPopup();
    // every card's transitions stay muted until the last init settles
    // (body.preload), so this card's wait on the tab must not be part of it
    let painted = false;
    for (let i = 0; i < 20 && !painted; i++) {
      painted = await popup.evaluate(
        `!document.body.classList.contains('preload')`,
      );
      if (!painted) await sleep(250);
    }
    const offUntilLoaded = await popup.evaluate(
      `document.querySelector('#ship-go').disabled`,
    );
    console.log("painted before the warehouses:", painted, offUntilLoaded);
    releaseSettings();
    const until = async (what, expression) => {
      for (let i = 0; i < 40; i++) {
        if (await popup.evaluate(expression)) return;
        await sleep(250);
      }
      throw new Error(`never happened: ${what}`);
    };
    // ＋ new is off until the tab has answered with the market's warehouses
    await until(
      "warehouses loaded",
      `!document.querySelector('#ship-go').disabled`,
    );
    const onOpen = await popup.evaluate(`({
      hidden: document.querySelector('#ship').hidden,
      locked: document.querySelector('#ship').classList.contains('na'),
      folded: !document.querySelector('#ship').open,
      summary: document.querySelector('#ship-summary').textContent,
      warehouses: [...document.querySelector('#ship-warehouse').options].map(o => o.value),
    })`);
    console.log("on open:", JSON.stringify(onOpen));

    // create, from the row button of the folded card
    await popup.evaluate(`document.querySelector('#ship-go').click()`);
    await until(
      "create reported",
      `/^Created /.test(document.querySelector('#ship-msg').textContent)`,
    );
    const declare = seen.find((r) => r.call === "POST /api/shipments");
    const trackno = declare?.body.courier_trackno;
    const set = seen.find(
      (r) => r.call === `POST /api/tests/shipments/${trackno}`,
    );
    console.log("declared:", JSON.stringify(declare));
    console.log("status set:", JSON.stringify(set));
    await sitePage.waitForLoadState();
    const reloaded = await sitePage.evaluate(() => window.__loaded);
    const remembered = await ext.evaluate(
      async (host) => (await chrome.storage.local.get("shipMade")).shipMade,
      host,
    );
    const aimed = await popup.evaluate(`({
      trackno: document.querySelector('#ship-trackno').value,
      to: document.querySelector('#ship-to').value,
      weight: document.querySelector('#ship-to-weight').value,
    })`);
    console.log("tab reloaded:", reloaded === undefined);
    console.log("remembered:", JSON.stringify(remembered));
    console.log("update aimed at:", JSON.stringify(aimed));

    // update it: the Update tab's own status, one step on. The card is
    // unfolded first, as it has to be for anyone to reach that tab
    await popup.evaluate(`document.querySelector('#ship summary').click()`);
    await popup.evaluate(
      `document.querySelector('#ship-tabs [data-tab="update"]').click()`,
    );
    const tabbed = await popup.evaluate(
      `document.querySelector('#ship-update-go').offsetParent !== null && document.querySelector('#ship-create').hidden`,
    );
    await popup.evaluate(`document.querySelector('#ship-update-go').click()`);
    await until(
      "update reported",
      `/ is now bns_complete/.test(document.querySelector('#ship-msg').textContent)`,
    );
    const updates = seen.filter(
      (r) => r.call === `POST /api/tests/shipments/${trackno}`,
    );
    console.log("update:", JSON.stringify(updates[1]));

    // a refused update: said in red, and nothing remembered as changed
    await popup.evaluate(`
      document.querySelector('#ship-to').value = 'bns_problem';
      document.querySelector('#ship-to-weight').value = '2.5';
      document.querySelector('#ship-update-go').click()`);
    await until(
      "failure reported",
      `document.querySelector('#ship-msg').classList.contains('err')`,
    );
    const failure = await popup.evaluate(
      `document.querySelector('#ship-msg').textContent`,
    );
    // the form still holds what was submitted, for the retry
    const kept = await popup.evaluate(
      `document.querySelector('#ship-to').value + ' ' + document.querySelector('#ship-to-weight').value`,
    );
    console.log("failure:", failure, "· form kept:", kept);

    // a 200 that isn't the API's answer: a failure, not "updated"
    await popup.evaluate(`
      document.querySelector('#ship-to').value = 'bns_unclaim';
      document.querySelector('#ship-update-go').click()`);
    await until(
      "non-API answer reported",
      `/not the API/.test(document.querySelector('#ship-msg').textContent)`,
    );
    const notApi = await popup.evaluate(
      `document.querySelector('#ship-msg').classList.contains('err')`,
    );

    // a job for another origin than the tab is on — the tab moved after the
    // popup unlocked the card — sends nothing
    const before = seen.length;
    const moved = await ext.evaluate(
      (tabId) =>
        chrome.runtime.sendMessage({
          shipment: {
            tabId,
            origin: "https://www.buyandship.com.tw",
            create: { warehouse: "warehouse-qs-osaka", category: "57019000" },
            trackno: "AAA_000000001",
            status: "bns_warehouse",
            weight: "1",
          },
        }),
      win.tabs[0].id,
    );
    console.log("other origin:", JSON.stringify(moved));
    const movedSentNothing = seen.length === before;

    const after = await ext.evaluate(
      async () => (await chrome.storage.local.get("shipMade")).shipMade,
    );
    console.log("remembered after:", JSON.stringify(after));

    // a tick saved while developer options were off (the card used to be
    // an optional one): the 7-tap unlock shows the card, and its warehouses
    // load in that same popup — this time from a market like global, where
    // members can't declare
    SETTINGS.declaration_categories = [];
    SETTINGS.shipping = { user_create_shipment: "no" };
    await ext.evaluate(() =>
      chrome.storage.local.set({ devMode: false, showShipments: true }),
    );
    await popup.evaluate(`window.close()`).catch(() => {});
    await sleep(500);
    const again = await openPopup();
    let ready = false;
    for (let i = 0; i < 20 && !ready; i++) {
      ready = await again.evaluate(
        `!document.body.classList.contains('preload')`,
      );
      if (!ready) await sleep(250);
    }
    const hiddenLocked = await again.evaluate(
      `document.querySelector('#ship').hidden`,
    );
    await again.evaluate(
      `for (let i = 0; i < 7; i++) document.querySelector('#ver').click()`,
    );
    let unlocked = false;
    for (let i = 0; i < 40 && !unlocked; i++) {
      unlocked = await again.evaluate(
        `!document.querySelector('#ship').hidden && !document.querySelector('#ship-go').disabled`,
      );
      if (!unlocked) await sleep(250);
    }
    console.log("unlocked over a saved tick:", hiddenLocked, unlocked);
    // the number field opens at the remembered shipment, with no list
    const openedAt = await again.evaluate(`({
      trackno: document.querySelector('#ship-trackno').value,
      list: document.querySelector('#ship-trackno').list,
    })`);
    console.log("number field opened at:", JSON.stringify(openedAt));
    await again.evaluate(`document.querySelector('#ship-go').click()`);
    const cantDeclare = await again.evaluate(
      `document.querySelector('#ship-msg').textContent`,
    );
    console.log("no declaring here:", cantDeclare);

    const api = seen.filter((r) => r.call !== "GET /api/settings");
    return (
      painted &&
      offUntilLoaded && // ...and ＋ new waits for them
      !onOpen.hidden &&
      !onOpen.locked &&
      onOpen.folded && // ＋ new was clicked on a folded card
      onOpen.summary === "→ bns_warehouse · 1lb" &&
      onOpen.warehouses.join() === "warehouse-qs-osaka,warehouse-4px-uspdx" &&
      /^AAA_\d{9}$/.test(trackno) &&
      declare.body.warehouse_id === "warehouse-qs-osaka" &&
      declare.body.content[0].category2 === "57019000" &&
      set?.body.status === "bns_warehouse" &&
      set.body.weight === "1" &&
      // every request as the incognito tab's user, none as the profile's
      seen.length > 0 &&
      seen.every((r) => r.cookie.includes("who=incognito")) &&
      reloaded === undefined &&
      aimed.trackno === trackno &&
      aimed.to === "bns_complete" &&
      aimed.weight === "1" &&
      tabbed &&
      updates[1]?.body.status === "bns_complete" &&
      // (storage hands objects back with their keys sorted)
      isDeepStrictEqual(remembered, {
        [host]: [{ trackno, status: "bns_warehouse", weight: "1" }],
      }) &&
      failure === "refused" &&
      kept === "bns_problem 2.5" && // not the remembered 1
      notApi &&
      /now on localhost/.test(moved?.error ?? "") &&
      movedSentNothing &&
      // declare, set, update, the refused update, the one answered in HTML
      // — and nothing from the market that doesn't declare
      api.length === 5 &&
      cantDeclare === "This market doesn't let members declare shipments." &&
      isDeepStrictEqual(after, {
        [host]: [{ trackno, status: "bns_complete", weight: "1" }],
      }) &&
      hiddenLocked &&
      unlocked &&
      openedAt.trackno === trackno &&
      openedAt.list === null
    );
  },
  { serve },
);
