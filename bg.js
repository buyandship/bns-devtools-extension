importScripts("site-scope.js");

const RULESET = "rules";
const SCOPE = chrome.runtime.getManifest().host_permissions;
const dnr = chrome.declarativeNetRequest;

// Basic Auth as the icon sees it: the master toggle (ruleset enabled) and
// the per-scope switches (disabled static rule ids)
async function authState() {
  const [sets, disabled] = await Promise.all([
    dnr.getEnabledRulesets(),
    dnr.getDisabledRuleIds({ rulesetId: RULESET }),
  ]);
  return { on: sets.includes(RULESET), disabled };
}

// Toolbar icon: green dot on the mark = Basic Auth injecting on this tab
// (master ON and the scope rule covering its host ON — since 2026-07; the
// global dot lied on BNS sites the rules skip, and since 2026-10 it also
// honors the scope switches); plain mark = BNS site without injection;
// grey mark = tab out of scope (mirrors the popup hero's "not a BNS site —
// extension inactive" state). Every tab gets an explicit override, and
// refreshAll re-runs whenever popup.js records a toggle in storage. The
// default icon only covers the moment before a new tab's override lands.
async function refreshIcon({ on }) {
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

// Tab-scoped override, recomputed per navigation: Chrome clears tab-scoped
// icon/title on navigation. pendingUrl matters in onCreated: a tab opened
// straight at a BNS page (ctrl-click, window.open) still has an empty url
// there, and greying it would race Chrome's clear-on-commit — a cold
// service worker can lose, sticking grey on a live BNS tab until its next
// navigation. Tabs closed mid-flight make both calls fail; setIcon must
// swallow that via a lastError-reading callback, not .catch() — its custom
// bindings run an internal callback that never reads lastError, so the
// promise form logs "Unchecked runtime.lastError: No tab with id" on
// chrome://extensions even when the rejection is caught.
function refreshTabIcon(tab, { on, disabled }) {
  const url = tab.pendingUrl ?? tab.url;
  let path = "icon-grey-128.png";
  let title = "BNS DevTools — not a BNS site";
  if (inScope(url)) {
    const rule = authRuleFor(new URL(url).hostname);
    const active = on && rule && !disabled.includes(rule);
    path = active ? "icon-dot-128.png" : "icon-128.png";
    title = `BNS DevTools — Basic Auth ${
      !rule ? "not available on this site" : active ? "ON" : "OFF"
    }`;
  }
  chrome.action.setIcon(
    { tabId: tab.id, path },
    () => void chrome.runtime.lastError,
  );
  chrome.action.setTitle({ tabId: tab.id, title }).catch(() => {});
}

chrome.tabs.onCreated.addListener(async (tab) =>
  refreshTabIcon(tab, await authState()),
);
chrome.tabs.onUpdated.addListener(async (id, changeInfo, tab) => {
  if (changeInfo.status === "loading" || changeInfo.url)
    refreshTabIcon(tab, await authState());
});

// installs/updates/restarts/toggles: sync the default icon, then override
// every open tab (onUpdated won't fire for them)
async function refreshAll() {
  const state = await authState();
  await refreshIcon(state);
  for (const tab of await chrome.tabs.query({})) refreshTabIcon(tab, state);
}

// DNR resets the enabled ruleset and the disabled rule ids to the manifest
// default on every extension update — including ⟳ on chrome://extensions,
// which is how colleagues update — so a Basic Auth OFF would silently come
// back ON. popup.js mirrors the toggles into storage (authOn,
// authDisabledRules); put them back before anything reads the state.
async function restoreAuth() {
  const { authOn = true, authDisabledRules = [] } =
    await chrome.storage.local.get(["authOn", "authDisabledRules"]);
  if (authDisabledRules.length)
    await dnr.updateStaticRules({
      rulesetId: RULESET,
      disableRuleIds: authDisabledRules,
    });
  if (!authOn)
    await dnr.updateEnabledRulesets({ disableRulesetIds: [RULESET] });
}

chrome.runtime.onInstalled.addListener(() => restoreAuth().then(refreshAll));
chrome.runtime.onStartup.addListener(refreshAll);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.authOn || changes.authDisabledRules))
    refreshAll();
});

// Debug trace: logs every rule match (injections AND exclusions) in the
// service worker console — chrome://extensions → this card → "service worker".
// onRuleMatchedDebug only exists for unpacked extensions, hence the guard —
// which also keeps packed installs from re-fetching rules.json on every
// service-worker wake. The event only carries the rule id, so look the
// action up in rules.json — labels stay honest no matter which rules get
// added later.
if (dnr.onRuleMatchedDebug) {
  const ruleActionById = fetch(chrome.runtime.getURL("rules.json"))
    .then((res) => res.json())
    .then((rules) => new Map(rules.map((r) => [r.id, r.action.type])));

  dnr.onRuleMatchedDebug.addListener(async (info) => {
    const action = (await ruleActionById).get(info.rule.ruleId);
    const what = action === "modifyHeaders" ? "INJECTED" : "excluded";
    console.log(what, info.request.method, info.request.url);
  });
}
