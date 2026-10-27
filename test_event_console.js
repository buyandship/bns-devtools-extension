// E2E self-check for the Event Console — run `node test_event_console.js`.
// Loads the unpacked extension in headless Chromium and replays the exact
// dispatch pattern the web repos use (document.dispatchEvent with
// bubbles:false — see bns-web-revamp2024 app/shared/customEvent.ts).
// Covers both toggle paths: the initial storage read (off at page load →
// silent) and the storage.onChanged live toggle (on → logged, off again →
// silent) without reloading the page.
// Uses the repo's playwright dev dependency (package.json; setup once with
// `npm install && npx playwright install chromium`).
const http = require("http");
const os = require("os");
const path = require("path");
const fs = require("fs");

const { chromium } = require("playwright");

const EXT = __dirname;

// replica of bns-web-revamp2024 app/shared/customEvent.ts
const PAGE = `<!doctype html><title>fixture</title><script>
  function createCustomEvent(eventName, obj) {
    const event = new CustomEvent(eventName, { detail: obj });
    document.dispatchEvent(event);
  }
  function createGAEvent(eventNameGA, objOther = {}) {
    const params = { name: eventNameGA };
    createCustomEvent("event_tracking", { ...params, ...objOther });
  }
</script>fixture`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const server = http
    .createServer((req, res) => {
      res.setHeader("content-type", "text/html");
      res.end(PAGE);
    })
    .listen(0);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bns-ext-test-"));
  let ctx;
  const failures = [];
  const logs = [];
  try {
    ctx = await chromium.launchPersistentContext(userDataDir, {
      // extensions only work headless in Chrome's "new" headless — plain
      // headless:true would launch the extension-less headless shell
      channel: "chromium",
      headless: true,
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });

    let [sw] = ctx.serviceWorkers();
    if (!sw) sw = await ctx.waitForEvent("serviceworker", { timeout: 10000 });
    const setFlag = (v) =>
      sw.evaluate((v) => chrome.storage.local.set({ eventConsole: v }), v);

    await setFlag(false);
    const page = await ctx.newPage();
    page.on("console", (m) => logs.push(m.text()));
    await page.goto(`http://localhost:${server.address().port}/`);
    await wait(300); // let the content script's initial storage read settle

    const fire = (name) => page.evaluate((n) => createGAEvent(n), name);
    const logged = (name) =>
      logs.some((l) => l.includes("[BNS event_tracking]") && l.includes(name));

    await fire("while_off");
    await wait(200);
    await setFlag(true); // live toggle ON — storage.onChanged, no reload
    await wait(200);
    await fire("while_on");
    await wait(200);
    // full payload must land in the console as a JSON *string* (kept by
    // value → complete and survives navigation, unlike live object refs)
    await page.evaluate(() =>
      createGAEvent("with_payload", { user: { id: 42, tags: ["a", "b"] } }),
    );
    await wait(200);
    await setFlag(false); // live toggle back OFF
    await wait(200);
    await fire("off_again");
    await wait(200);

    if (logged("while_off")) failures.push("logged while toggled off at load");
    if (!logged("while_on")) failures.push("did not log after live-toggle on");
    const expectedJson = JSON.stringify(
      { name: "with_payload", user: { id: 42, tags: ["a", "b"] } },
      null,
      2,
    );
    if (!logs.some((l) => l.includes(expectedJson)))
      failures.push("complete payload not logged as a full JSON string");
    if (logged("off_again")) failures.push("logged after live-toggle off");
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }

  if (failures.length) {
    console.log(
      `FAIL: ${failures.join("; ")}; console was ${JSON.stringify(logs)}`,
    );
    process.exit(1);
  }
  console.log("event console OK");
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
