// Shared harness for popup-over-incognito e2e tests (used by
// test_*.e2e.js). It gets headless Chrome to a state no launch flag can:
// the extension loaded WITH incognito access, a real incognito window on
// an in-scope localhost site, and the REAL toolbar popup attached over it.
//
// runIncognitoTest(scenario) — scenario receives:
//   ext       Playwright page in the regular profile with full chrome.* API
//             access (seed cookies, create tabs, whatever the test needs)
//   sitePage  Playwright page for the site tab inside the incognito window
//   win       the incognito chrome.windows.Window (win.id for tab calls)
//   SITE      the site origin, e.g. "http://localhost:8123/"
//   openPopup(windowId?) opens the real toolbar popup over the incognito
//             window (or the given one) and resolves to
//             { evaluate(expression) } — call it AFTER staging any state
//             the popup should see on open. It closes one already open
//   popupOpened() resolves to the popup bg.js opened itself, the same way
//   worker()  resolves to the extension's live service worker (a Playwright
//             Worker), for scenarios that stub bg.js's globals — call it
//             right before use, Chrome restarts an idle worker
//   sleep(ms)
// and returns true (pass) or false (the bug under test is present).
//
// Exit codes: 0 pass, 1 fail, 2 harness error (scenario threw / plumbing
// broke). The plumbing leans on two unofficial surfaces — the
// chrome://extensions WebUI internals and raw CDP — so a Chrome upgrade
// may break it (exit 2) without meaning the extension is broken.
//
// The extension under test is this repo, or pass a dir: node <test> [dir]
const { chromium } = require("playwright");
const http = require("http");
const os = require("os");
const path = require("path");
const fs = require("fs");

const PORT = 8123;
const CDP_PORT = 9777;
const SITE = `http://localhost:${PORT}/`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targetList = async () =>
  (await fetch(`http://localhost:${CDP_PORT}/json/list`)).json();

// Raw CDP driver for a single target. Playwright's connectOverCDP doesn't
// adopt windowless targets like a real toolbar popup, so talk to its
// per-target websocket endpoint directly (global WebSocket, Node >= 22).
async function attachRaw(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error("CDP websocket failed"));
  });
  let seq = 0;
  const pending = new Map(); // id → { settle, fail }
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id).settle(msg);
      pending.delete(msg.id);
    }
  };
  // a dying target (popups close on any focus shift) must become exit 2,
  // not a silent hang: fail everything in flight when the socket drops
  const failAll = () => {
    for (const { fail } of pending.values())
      fail(new Error("CDP socket closed"));
    pending.clear();
  };
  ws.onerror = failAll;
  ws.onclose = failAll;
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++seq;
      pending.set(id, {
        settle: (msg) =>
          msg.error ? rej(new Error(msg.error.message)) : res(msg.result),
        fail: rej,
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return {
    evaluate: async (expression) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails)
        throw new Error(
          exceptionDetails.exception?.description ?? exceptionDetails.text,
        );
      return result.value;
    },
    close: () => ws.close(),
  };
}

// options.serve(req, res): a scenario's own pages on the site origin —
// return true once it has answered; anything else gets the default page.
// options.permissions: more of them for the copy under test, for what a
// scenario can only see with an API the extension itself has no use for.
function runIncognitoTest(scenario, { serve, permissions = [] } = {}) {
  const srcDir = path.resolve(process.argv[2] ?? __dirname);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "bns-e2e-"));

  (async () => {
    // load a clean copy: _metadata is a Chrome-reserved name unpacked loads
    // can reject, node_modules/.git are dead weight, and .env holds the
    // staging tests' passwords — an interrupted run leaves this copy behind
    const extDir = path.join(work, "ext");
    fs.cpSync(srcDir, extDir, {
      recursive: true,
      filter: (p) =>
        !/(^|\/)(_metadata|node_modules|\.git|\.env)(\/|$)/.test(p),
    });
    if (permissions.length) {
      const file = path.join(extDir, "manifest.json");
      const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
      manifest.permissions.push(...permissions);
      fs.writeFileSync(file, JSON.stringify(manifest));
    }

    // minimal in-scope site (localhost is in the manifest's host_permissions)
    const server = http.createServer((req, res) => {
      if (serve?.(req, res)) return;
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<title>bns dev site</title><h1>hi</h1>");
    });
    // EADDRINUSE must be a harness error (exit 2), not "bug present"
    await new Promise((res, rej) => {
      server.once("error", rej);
      server.listen(PORT, "localhost", res);
    });

    // extensions only work headless in Chrome's "new" headless (channel
    // chromium)
    const context = await chromium.launchPersistentContext(
      path.join(work, "profile"),
      {
        channel: "chromium",
        headless: true,
        args: [
          `--disable-extensions-except=${extDir}`,
          `--load-extension=${extDir}`,
          `--remote-debugging-port=${CDP_PORT}`,
        ],
      },
    );

    // the MV3 service worker is only needed for the extension id
    const sw =
      context.serviceWorkers().at(-1) ??
      (await context.waitForEvent("serviceworker", { timeout: 10000 }));
    const extId = new URL(sw.url()).host;
    console.log("extension loaded:", extId);

    // Grant "Allow in incognito" at runtime — no launch flag exists and the
    // Preferences entry is HMAC-protected (a seeded value is reset on
    // launch). Clicking the real chrome://extensions toggle supplies the
    // user gesture chrome.developerPrivate needs (Playwright pierces the
    // WebUI shadow DOM). The toggle disable-reloads the extension and — for
    // command-line-loaded extensions — never re-enables it, so finish the
    // job with the same call the WebUI's enable toggle uses.
    const setup = await context.newPage();
    await setup.goto(`chrome://extensions/?id=${extId}`);
    await setup.locator("#allow-incognito cr-toggle").click();
    await setup.waitForFunction(
      (id) =>
        new Promise((r) =>
          chrome.developerPrivate.getExtensionInfo(id, (i) =>
            r(i.incognitoAccess?.isActive === true),
          ),
        ),
      extId,
      { timeout: 10000 },
    );
    const swRestart = context
      .waitForEvent("serviceworker", { timeout: 10000 })
      .catch(() => null);
    await setup.evaluate(
      (id) => new Promise((r) => chrome.management.setEnabled(id, true, r)),
      extId,
    );
    await swRestart;
    console.log("incognito access granted, extension re-enabled");

    // an extension page = a stable chrome.* console. CDP Page.navigate to
    // chrome-extension:// is blocked (not web-accessible), so open it
    // browser-initiated via Target.createTarget on a second CDP connection
    const cdp = await chromium.connectOverCDP(`http://localhost:${CDP_PORT}`);
    const browserSession = await cdp.newBrowserCDPSession();
    const extUrl = `chrome-extension://${extId}/popup.html`;
    const findPage = (match) =>
      cdp
        .contexts()
        .flatMap((c) => c.pages())
        .find(match);
    let ext;
    for (let i = 0; i < 10 && !ext; i++) {
      await browserSession
        .send("Target.createTarget", { url: extUrl })
        .catch(() => null);
      await sleep(1000);
      ext = findPage((p) => p.url() === extUrl);
    }
    if (!ext) throw new Error("could not open an extension page");

    // real incognito window with the site tab, created by the extension
    // itself
    const win = await ext.evaluate(
      (SITE) =>
        new Promise((r) =>
          chrome.windows.create(
            { incognito: true, url: SITE, focused: true },
            r,
          ),
        ),
      SITE,
    );
    console.log(
      "incognito window:",
      win.id,
      win.incognito ? "(incognito)" : "",
    );

    // wait for the site tab to surface and finish loading — popup.js reads
    // tab.url, which is empty until the navigation commits
    let sitePage;
    for (let i = 0; i < 20 && !sitePage; i++) {
      await sleep(500);
      sitePage = findPage((p) => p.url().startsWith(SITE));
    }
    if (!sitePage) throw new Error("incognito site tab not found via CDP");
    await sitePage.waitForLoadState();

    // opens the REAL toolbar popup over the incognito window (Chrome 127+).
    // A popup.html loaded as a tab can't stand in for it: in spanning mode
    // an extension page in an incognito tab still belongs to the regular
    // profile's window set, so tabs.query({currentWindow:true}) resolves to
    // a regular window — only the real popup sees the incognito tab as
    // active.
    const popups = [];
    // popup.html targets already accounted for: the extension page above,
    // then every popup attached
    const known = new Set(
      (await targetList()).filter((t) => t.url === extUrl).map((t) => t.id),
    );
    // attaches to a real popup not attached yet: the one openPopup just
    // opened, or one bg.js brought back itself (showPopup there)
    async function popupOpened() {
      let target;
      for (let i = 0; i < 20 && !target; i++) {
        await sleep(500);
        target = (await targetList()).find(
          (t) => t.url === extUrl && !known.has(t.id),
        );
      }
      if (!target) throw new Error("real popup target not found");
      known.add(target.id);
      const popup = await attachRaw(target.webSocketDebuggerUrl);
      popups.push(popup);
      // a popup bg.js opened can be attached before its document is there:
      // a scenario's first look would find no <body> to read
      for (let i = 0; i < 40; i++) {
        if (await popup.evaluate("!!document.body").catch(() => false)) break;
        await sleep(50);
      }
      console.log("attached to the real toolbar popup");
      return popup;
    }
    async function openPopup(windowId = win.id) {
      // Chrome refuses a second popup, and bg.js may have opened one — or
      // be opening it now, so each try closes what is open then
      let openErr;
      for (let i = 0; i < 6; i++) {
        const closed = await ext.evaluate(() => {
          const open = chrome.extension.getViews({ type: "popup" });
          for (const view of open) view.close();
          return open.length;
        });
        if (closed) await sleep(500);
        openErr = await ext.evaluate(
          (winId) =>
            chrome.action.openPopup({ windowId: winId }).then(
              () => null,
              (e) => e.message,
            ),
          windowId,
        );
        if (!openErr) break;
        await sleep(500);
      }
      if (openErr) throw new Error("action.openPopup: " + openErr);
      return popupOpened();
    }

    // woken first: Chrome stops an idle worker, and a stopped one isn't
    // listed (bg.js ignores the message)
    async function worker() {
      await ext.evaluate(() =>
        chrome.runtime.sendMessage("wake").catch(() => {}),
      );
      for (let i = 0; i < 20; i++) {
        const sw = context
          .serviceWorkers()
          .filter((w) => w.url().includes(extId))
          .at(-1);
        if (sw) return sw;
        await sleep(250);
      }
      throw new Error("no live service worker");
    }

    const pass = await scenario({
      ext,
      sitePage,
      win,
      SITE,
      openPopup,
      popupOpened,
      worker,
      sleep,
    });

    for (const p of popups) p.close();
    await cdp.close();
    await context.close();
    server.close();
    fs.rmSync(work, { recursive: true, force: true });
    console.log(pass ? "PASS" : "FAIL — bug present");
    process.exit(pass ? 0 : 1);
  })().catch((e) => {
    console.error("HARNESS ERROR:", e.message);
    fs.rmSync(work, { recursive: true, force: true });
    process.exit(2);
  });
}

module.exports = { runIncognitoTest };
