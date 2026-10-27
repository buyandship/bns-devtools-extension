// Content script (isolated world): pins a small "repo: version" badge to
// the bottom of the page when the popup's Build Version toggle is on.
// Runs on *.buynship.com and the production storefronts — deliberately not
// localhost (this script's own content_scripts entry in manifest.json).
// Ported from the bns-build-version.user.js Tampermonkey script.
const BADGE_ID = "bns-appversion-badge";

// The 2024 repo (Nuxt) serializes its runtime config into an inline
// <script> — window.__NUXT__.config={…appVersion:"v166"…}. The isolated
// world can't read window.__NUXT__ itself, but script text is shared DOM,
// so a regex over it finds the same value (quoted or unquoted key).
function find2024Version() {
  for (const s of document.scripts) {
    const m = s.textContent.match(
      /["']?appVersion["']?\s*[:=]\s*["']([^"']+)["']/,
    );
    if (m) return { repo: "2024", version: m[1] };
  }
  return null;
}

// The 2023/2019/MCR repos expose their build number in asset URLs.
function findLinkBuild(pattern) {
  for (const link of document.querySelectorAll(
    'link[rel="stylesheet"][href]',
  )) {
    const m = link.href.match(pattern);
    if (m) return m[1];
  }
  return null;
}

function find2023Version() {
  const build = findLinkBuild(/buyandship-2023\/builds\/(\d+)\//);
  return build ? { repo: "2023", version: build } : null;
}

function find2019Version() {
  const build = findLinkBuild(/buyandship-2019\/builds\/(\d+)\//);
  return build ? { repo: "2019", version: build } : null;
}

function findMCRVersion() {
  if (!location.pathname.startsWith("/account/v2020")) return null;
  const build = findLinkBuild(/buyandship-member\/builds\/(\d+)\//);
  return build ? { repo: "MCR", version: build } : null;
}

function detectRepo() {
  return (
    findMCRVersion() ||
    find2024Version() ||
    find2023Version() ||
    find2019Version() ||
    null
  );
}

function render(result) {
  const badge = document.createElement("div");
  badge.id = BADGE_ID;
  badge.textContent =
    result === null ? "(not found)" : `${result.repo}: ${result.version}`;
  badge.title = "Click to hide";
  Object.assign(badge.style, {
    position: "fixed",
    left: "50%",
    bottom: "12px",
    transform: "translateX(-50%)",
    zIndex: "2147483647",
    padding: "6px 10px",
    borderRadius: "6px",
    background:
      result === null ? "rgba(160, 40, 40, 0.9)" : "rgba(20, 20, 20, 0.85)",
    color: "#fff",
    font: "12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace",
    boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
    cursor: "pointer",
    userSelect: "text",
  });
  badge.addEventListener("click", () => {
    // a drag-select copies the version; only a plain click dismisses
    if (getSelection().toString()) return;
    // stop(), not remove(): the retry timer would resurrect the badge
    stop();
  });
  document.body.appendChild(badge);
}

let timer;

function stop() {
  clearInterval(timer);
  document.getElementById(BADGE_ID)?.remove();
}

function run() {
  // XML pages (sitemap.xml, feeds): createElement yields style-less
  // XML-namespace elements there, so the badge can't render — skip
  if (document.contentType !== "text/html") return;
  stop(); // toggle off→on: drop any leftover badge/timer before re-detecting
  const result = detectRepo();
  render(result);

  // late-loading builds: swap the red "(not found)" badge once assets land
  if (result !== null) return;
  let tries = 0;
  timer = setInterval(() => {
    const r = detectRepo();
    if (r !== null) {
      document.getElementById(BADGE_ID)?.remove();
      render(r);
      clearInterval(timer);
    } else if (++tries >= 10) {
      clearInterval(timer);
    }
  }, 500);
}

chrome.storage.local
  .get({ buildBadge: true })
  .then(({ buildBadge }) => buildBadge && run());

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.buildBadge)
    changes.buildBadge.newValue ? run() : stop();
});
