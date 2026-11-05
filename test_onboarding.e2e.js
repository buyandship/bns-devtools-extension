// E2E check for the ⚙️ Onboarding page switch on an INCOGNITO tab. The
// fixture models WordPress /onboarding2/, the strictest consumer: an inline
// <head> script reads show_onboarding_page during HTML parse, and the page
// removes it on leaving. With the switch on, every load must already see
// the flag (bg.js registers onboarding.js at document_start — an async
// storage read loses this race); with it off, nothing sets it.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_onboarding.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = bug present, 2 = harness error.
const http = require("http");
const { runIncognitoTest } = require("./e2e_harness");

const PAGE = `<!doctype html><html><head><script>
  window.__seen = localStorage.getItem("show_onboarding_page");
  addEventListener("beforeunload", () =>
    localStorage.removeItem("show_onboarding_page"));
</script></head><body>onboarding2</body></html>`;

runIncognitoTest(async ({ sitePage, openPopup, sleep }) => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(PAGE);
  });
  await new Promise((res, rej) => {
    server.once("error", rej);
    server.listen(0, "localhost", res);
  });
  const url = `http://localhost:${server.address().port}/onboarding2/`;
  // flag as the page's inline script saw it, over n fresh loads
  const loads = async (n) => {
    const seen = [];
    for (let i = 0; i < n; i++) {
      await sitePage.goto(`${url}?${i}`);
      seen.push(await sitePage.evaluate(() => window.__seen));
    }
    return seen;
  };

  const before = await loads(1);
  const popup = await openPopup();
  await sleep(500); // initSettings' storage read
  await popup.evaluate(`document.querySelector('#set-ob').click()`);
  await sleep(500); // storage write → bg.js registers the script
  const on = await loads(5);
  await popup.evaluate(`document.querySelector('#set-ob').click()`);
  await sleep(500); // → bg.js unregisters it
  const off = await loads(2);
  server.close();

  console.log({ before, on, off });
  return (
    before[0] === null &&
    on.every((v) => v === "true") &&
    off.every((v) => v === null)
  );
});
