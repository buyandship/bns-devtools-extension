// E2E check for ua_rules.json: in-scope requests (page loads and fetches)
// reach the server with the Cloudflare bypass token appended to the real
// User-Agent. Runs in the harness's incognito window, so it also covers
// the ruleset applying there.
//
// Setup once: npm install && npx playwright install chromium
// Usage: node test_ua.e2e.js [extension-dir]   (default: this repo)
// Exit 0 = pass, 1 = token missing, 2 = harness error.
const http = require("http");
const { runIncognitoTest } = require("./e2e_harness");

const TOKEN = "P5B0EU";

runIncognitoTest(async ({ ext, sitePage }) => {
  // the bypass ships off; switch it on the way the settings menu does
  await ext.evaluate(() =>
    chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: ["ua"],
    }),
  );
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(`${req.url} ${req.headers["user-agent"]}`);
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<title>ua echo</title>");
  });
  await new Promise((res, rej) => {
    server.once("error", rej);
    server.listen(0, "localhost", res);
  });
  const PORT = server.address().port;

  await sitePage.goto(`http://localhost:${PORT}/page`);
  await sitePage.evaluate((p) => fetch(`http://localhost:${p}/xhr`), PORT);
  server.close();

  for (const line of seen) console.log("server saw:", line);
  const ok = ["/page", "/xhr"].every((path) =>
    seen.some((l) => l.startsWith(path + " ") && l.includes(TOKEN)),
  );
  // the token is appended, not a replacement for the browser's own UA
  return ok && seen.every((l) => l.includes("Mozilla/5.0"));
});
