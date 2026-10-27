const RULESET = "rules";

async function isEnabled() {
  const sets = await chrome.declarativeNetRequest.getEnabledRulesets();
  return sets.includes(RULESET);
}

async function refreshIcon() {
  const on = await isEnabled();
  await chrome.action.setIcon({
    path: on ? "icon-128.png" : "icon-off-128.png",
  });
  await chrome.action.setTitle({
    title: `BNS Basic Auth: ${on ? "ON" : "OFF"} — click to toggle`,
  });
}

chrome.action.onClicked.addListener(async () => {
  const on = await isEnabled();
  await chrome.declarativeNetRequest.updateEnabledRulesets(
    on ? { disableRulesetIds: [RULESET] } : { enableRulesetIds: [RULESET] },
  );
  await refreshIcon();
});

chrome.runtime.onInstalled.addListener(refreshIcon);
chrome.runtime.onStartup.addListener(refreshIcon);

// Debug trace: logs every rule match (injections AND exclusions) in the
// service worker console — chrome://extensions → this card → "service worker".
// onRuleMatchedDebug only exists for unpacked extensions, hence the ?.
// The event only carries the rule id, so look the action up in rules.json —
// labels stay honest no matter which rules get added later.
const ruleActionById = fetch(chrome.runtime.getURL("rules.json"))
  .then((res) => res.json())
  .then((rules) => new Map(rules.map((r) => [r.id, r.action.type])));

chrome.declarativeNetRequest.onRuleMatchedDebug?.addListener(async (info) => {
  const action = (await ruleActionById).get(info.rule.ruleId);
  const what = action === "modifyHeaders" ? "INJECTED" : "excluded";
  console.log(what, info.request.method, info.request.url);
});
