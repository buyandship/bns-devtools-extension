importScripts("site-scope.js");

const RULESET = "rules";
const SCOPE = chrome.runtime.getManifest().host_permissions;

async function isEnabled() {
  const sets = await chrome.declarativeNetRequest.getEnabledRulesets();
  return sets.includes(RULESET);
}

// Toolbar icon: green dot on the mark = Basic Auth ON (the only global,
// invisible tool — chosen over a text badge / grey swap / underline in a
// 2026-07 prototype round), grey mark = tab out of scope (mirrors the
// popup hero's "not a BNS site — extension inactive" state, dot omitted
// there like the popup's locked auth card). Auth is global, so it lives
// on the default icon; toggling happens in the popup (popup.js) — this
// only keeps it honest after installs/updates and browser restarts.
// Keep the paths + title template in sync with popup.js refreshIcon.
async function refreshIcon() {
  const on = await isEnabled();
  await chrome.action.setIcon({
    path: on ? "icon-dot-128.png" : "icon-128.png",
  });
  await chrome.action.setTitle({
    title: `BNS DevTools — Basic Auth ${on ? "ON" : "OFF"}`,
  });
}

// tab.url is only readable on host_permissions hosts (no "tabs"
// permission), so an unreadable url already means out of scope
// (chrome://, web store, non-BNS sites).
function inScope(url) {
  return (
    /^https?:/.test(url ?? "") && hostInScope(new URL(url).hostname, SCOPE)
  );
}

// In-scope tabs need nothing: Chrome clears tab-scoped icon/title on
// navigation, so the defaults show again — and stay live when the popup
// swaps them on toggle. pendingUrl matters in onCreated: a tab opened
// straight at a BNS page (ctrl-click, window.open) still has an empty
// url there, and greying it would race Chrome's clear-on-commit — a
// cold service worker can lose, sticking grey on a live BNS tab with no
// API to un-set it. The catches swallow tabs closed mid-flight.
function greyIfOutOfScope(tab) {
  if (inScope(tab.pendingUrl ?? tab.url)) return;
  chrome.action
    .setIcon({ tabId: tab.id, path: "icon-grey-128.png" })
    .catch(() => {});
  chrome.action
    .setTitle({ tabId: tab.id, title: "BNS DevTools — not a BNS site" })
    .catch(() => {});
}

chrome.tabs.onCreated.addListener(greyIfOutOfScope);
chrome.tabs.onUpdated.addListener((id, changeInfo, tab) => {
  if (changeInfo.status === "loading" || changeInfo.url) greyIfOutOfScope(tab);
});

// installs/updates/restarts: sync the default icon, then grey the tabs
// that are already open (onUpdated won't fire for them)
async function refreshAll() {
  await refreshIcon();
  for (const tab of await chrome.tabs.query({})) greyIfOutOfScope(tab);
}

chrome.runtime.onInstalled.addListener(refreshAll);
chrome.runtime.onStartup.addListener(refreshAll);

// Debug trace: logs every rule match (injections AND exclusions) in the
// service worker console — chrome://extensions → this card → "service worker".
// onRuleMatchedDebug only exists for unpacked extensions, hence the guard —
// which also keeps packed installs from re-fetching rules.json on every
// service-worker wake. The event only carries the rule id, so look the
// action up in rules.json — labels stay honest no matter which rules get
// added later.
if (chrome.declarativeNetRequest.onRuleMatchedDebug) {
  const ruleActionById = fetch(chrome.runtime.getURL("rules.json"))
    .then((res) => res.json())
    .then((rules) => new Map(rules.map((r) => [r.id, r.action.type])));

  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(async (info) => {
    const action = (await ruleActionById).get(info.rule.ruleId);
    const what = action === "modifyHeaders" ? "INJECTED" : "excluded";
    console.log(what, info.request.method, info.request.url);
  });
}
