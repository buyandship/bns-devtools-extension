importScripts("site-scope.js");

const RULESET = "rules";
const SCOPE = chrome.runtime.getManifest().host_permissions;

async function isEnabled() {
  const sets = await chrome.declarativeNetRequest.getEnabledRulesets();
  return sets.includes(RULESET);
}

// Toolbar icon: green dot on the mark = Basic Auth ON — and, since
// 2026-07, only on tabs whose host an inject rule covers (the global dot
// lied on BNS sites the rules skip). The toggle itself is global, so the
// dot lives on the default icon and refreshTabIcon masks it per tab;
// grey mark = tab out of scope (mirrors the popup hero's "not a BNS
// site — extension inactive" state). Toggling happens in the popup
// (popup.js) — this only keeps the default honest after installs/updates
// and browser restarts. Keep the paths + title template in sync with
// popup.js refreshIcon.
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

// Tab-scoped overrides: grey for out-of-scope tabs, plain mark for BNS
// hosts authRuleFor rejects (the default's dot would lie there). Covered
// tabs get no override at all: Chrome clears tab-scoped icon/title on
// navigation, so the default shows again — and stays live when the popup
// swaps it on toggle. pendingUrl matters in onCreated: a tab opened
// straight at a BNS page (ctrl-click, window.open) still has an empty
// url there, and greying it would race Chrome's clear-on-commit — a
// cold service worker can lose, sticking grey on a live BNS tab with no
// API to un-set it. Tabs closed mid-flight make both calls fail; setIcon
// must swallow that via a lastError-reading callback, not .catch() — its
// custom bindings run an internal callback that never reads lastError, so
// the promise form logs "Unchecked runtime.lastError: No tab with id" on
// chrome://extensions even when the rejection is caught.
function refreshTabIcon(tab) {
  const url = tab.pendingUrl ?? tab.url;
  let path = "icon-grey-128.png";
  let title = "BNS DevTools — not a BNS site";
  if (inScope(url)) {
    if (authRuleFor(new URL(url).hostname)) return;
    path = "icon-128.png";
    title = "BNS DevTools — Basic Auth not available on this site";
  }
  chrome.action.setIcon(
    { tabId: tab.id, path },
    () => void chrome.runtime.lastError,
  );
  chrome.action.setTitle({ tabId: tab.id, title }).catch(() => {});
}

chrome.tabs.onCreated.addListener(refreshTabIcon);
chrome.tabs.onUpdated.addListener((id, changeInfo, tab) => {
  if (changeInfo.status === "loading" || changeInfo.url) refreshTabIcon(tab);
});

// installs/updates/restarts: sync the default icon, then override the
// tabs that are already open (onUpdated won't fire for them)
async function refreshAll() {
  await refreshIcon();
  for (const tab of await chrome.tabs.query({})) refreshTabIcon(tab);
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
