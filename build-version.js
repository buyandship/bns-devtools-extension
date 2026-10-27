// Content script (isolated world): pins a small "repo: version" badge to
// the bottom of the page when the popup's Build Version toggle is on.
// Shows on test-*.buynship.com staging and the production storefronts
// (incl. *.buynship.vn and the regional mo/au/uk/ae/global.buynship.com)
// — deliberately not localhost (this script's own content_scripts entry
// in manifest.json) and not other buynship.com hosts (match patterns
// can't express "test-*.", so the manifest injects on all of
// *.buynship.com and badgeCovers in site-scope.js — loaded before this
// file — draws the line at runtime).
// Ported from the bns-build-version.user.js Tampermonkey script.
const BADGE_ID = "bns-appversion-badge";
// click-to-hide scope: set in the tab's sessionStorage, so it survives
// reloads and SPA navigations but dies with the tab; flipping the popup
// toggle off→on clears it (the deliberate "bring it back" path)
const HIDDEN_KEY = "bns-appversion-hidden";

// The 2024 repo (Nuxt) serializes its runtime config into an inline
// <script> — window.__NUXT__.config={…appVersion:"v166"…}. The isolated
// world can't read window.__NUXT__ itself, but script text is shared DOM,
// so a regex over it finds the same value (quoted or unquoted key).
// Preview deploys (deployEnv:"preview") ship an empty appVersion, so
// they're identified by the Nuxt buildId instead, labelled "Preview - ".
function configValue(text, key) {
  return text.match(
    new RegExp(`["']?${key}["']?\\s*[:=]\\s*["']([^"']*)["']`),
  )?.[1];
}

function find2024Version() {
  for (const s of document.scripts) {
    const t = s.textContent;
    if (configValue(t, "deployEnv") === "preview") {
      const id = configValue(t, "buildId");
      if (id)
        return { repo: "2024", version: `Preview - ${id}`, preview: true };
    }
    const version = configValue(t, "appVersion");
    if (version) return { repo: "2024", version };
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

// Two user-selectable layouts (popup "Layout" pill): the userscript's
// original centered pill, and a corner tab that stays clear of cookie
// banners / sticky CTAs and dims until hovered.
const LAYOUTS = {
  center: {
    left: "50%",
    bottom: "12px",
    transform: "translateX(-50%)",
    padding: "6px 10px",
    borderRadius: "6px",
    font: "12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace",
    boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
    opacity: "1",
  },
  corner: {
    left: "0",
    bottom: "0",
    padding: "4px 10px",
    borderRadius: "0 8px 0 0",
    font: "11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace",
    opacity: "0.65",
  },
};
let layout = "center";
let lastResult = null;

function applyLayout(badge) {
  badge.style.cssText = "";
  Object.assign(
    badge.style,
    {
      position: "fixed",
      zIndex: "2147483647",
      // red = nothing detected, amber = preview deploy, dark = a real build
      background:
        lastResult === null
          ? "rgba(160, 40, 40, 0.9)"
          : lastResult.preview
            ? "rgba(180, 83, 9, 0.9)"
            : "rgba(20, 20, 20, 0.85)",
      color: "#fff",
      cursor: "pointer",
      userSelect: "text",
    },
    LAYOUTS[layout],
  );
}

function render(result) {
  lastResult = result;
  const badge = document.createElement("div");
  badge.id = BADGE_ID;
  badge.textContent =
    result === null ? "(not found)" : `${result.repo}: ${result.version}`;
  badge.title = "Click to hide in this tab · select text to copy";
  applyLayout(badge);
  badge.addEventListener("mouseenter", () => (badge.style.opacity = "1"));
  badge.addEventListener(
    "mouseleave",
    () => (badge.style.opacity = LAYOUTS[layout].opacity),
  );
  badge.addEventListener("click", () => {
    // a drag-select copies the version; only a plain click dismisses
    if (getSelection().toString()) return;
    sessionStorage.setItem(HIDDEN_KEY, "1");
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
  // out-of-scope buynship.com host (neither test-* nor a regional
  // storefront): loaded but never renders; one guard covers both the
  // initial load and the storage-toggle path
  if (!badgeCovers(location.hostname)) return;
  // XML pages (sitemap.xml, feeds): createElement yields style-less
  // XML-namespace elements there, so the badge can't render — skip
  if (document.contentType !== "text/html") return;
  if (sessionStorage.getItem(HIDDEN_KEY)) return; // hidden in this tab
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
  .get({ buildBadge: true, badgeLayout: "center" })
  .then(({ buildBadge, badgeLayout }) => {
    layout = badgeLayout;
    if (buildBadge) run();
  });

// the popup asks for this tab's version to show in the card's status line;
// detect on demand so it answers even while the badge is off or click-hidden
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg === "bv-version") sendResponse(detectRepo());
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.badgeLayout) {
    layout = changes.badgeLayout.newValue;
    const el = document.getElementById(BADGE_ID);
    if (el) applyLayout(el);
  }
  if (changes.buildBadge) {
    if (changes.buildBadge.newValue) {
      sessionStorage.removeItem(HIDDEN_KEY);
      run();
    } else {
      stop();
    }
  }
});
