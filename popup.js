const RULESET = "rules";
const $ = (sel) => document.querySelector(sel);
const scopeInputs = () => [...document.querySelectorAll("[data-rule]")];

async function refreshIcon(on) {
  await chrome.action.setIcon({ path: on ? "icon-128.png" : "icon-off-128.png" });
  await chrome.action.setTitle({ title: `BNS Basic Auth: ${on ? "ON" : "OFF"}` });
}

function renderPill() {
  // one input per tool card lives in its <summary>; future cards are
  // counted automatically
  const toggles = document.querySelectorAll("summary .switch input");
  const n = [...toggles].filter((i) => i.checked).length;
  $("#pill").textContent = n ? `${n} ON` : "OFF";
  $("#pill").classList.toggle("off", !n);
}

function render(on, user) {
  renderPill();
  $("#auth").classList.toggle("off", !on);
  const scopes = scopeInputs()
    .filter((i) => i.checked)
    .map((i) => i.dataset.label);
  $("#summary").textContent =
    `${on ? "" : "off — "}${user}:•••• on ${scopes.join(", ") || "nothing"}`;
}

function renderEvents(on) {
  renderPill();
  $("#events").classList.toggle("off", !on);
  $("#ec-summary").textContent = on ? "logging event_tracking" : "off — event_tracking";
}

(async () => {
  const rules = await (await fetch(chrome.runtime.getURL("rules.json"))).json();
  const on = (await chrome.declarativeNetRequest.getEnabledRulesets()).includes(RULESET);
  const disabled = await chrome.declarativeNetRequest.getDisabledRuleIds({ rulesetId: RULESET });

  const inject = rules.find((r) => r.action.type === "modifyHeaders");
  const user = atob(inject.action.requestHeaders[0].value.split(" ")[1]).split(":")[0];

  for (const r of rules.filter((r) => r.action.type === "allow")) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = r.condition.urlFilter;
    $("#chips").append(chip);
  }

  $("#master").checked = on;
  for (const input of scopeInputs()) {
    input.checked = !disabled.includes(Number(input.dataset.rule));
    input.onchange = async () => {
      await chrome.declarativeNetRequest.updateStaticRules({
        rulesetId: RULESET,
        [input.checked ? "enableRuleIds" : "disableRuleIds"]: [Number(input.dataset.rule)],
      });
      render($("#master").checked, user);
    };
  }

  $("#master").onchange = async (e) => {
    const on = e.target.checked;
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      on ? { enableRulesetIds: [RULESET] } : { disableRulesetIds: [RULESET] },
    );
    render(on, user);
    await refreshIcon(on);
  };

  const { eventConsole } = await chrome.storage.local.get({ eventConsole: false });
  $("#ec").checked = eventConsole;
  $("#ec").onchange = async (e) => {
    await chrome.storage.local.set({ eventConsole: e.target.checked });
    renderEvents(e.target.checked);
  };

  // keep switch clicks inside <summary> from collapsing the card
  for (const sw of document.querySelectorAll("summary .switch")) {
    sw.onclick = (e) => e.stopPropagation();
  }

  render(on, user);
  renderEvents(eventConsole);
})();
