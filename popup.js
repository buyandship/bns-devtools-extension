const RULESET = "rules";
const $ = (sel) => document.querySelector(sel);

function renderPill() {
  // one input per tool card lives in its <summary>; future cards are
  // counted automatically
  const toggles = document.querySelectorAll("summary .switch input");
  const n = [...toggles].filter((i) => i.checked).length;
  $("#pill").textContent = n ? `${n} ON` : "OFF";
  $("#pill").classList.toggle("off", !n);
}

// --- Basic Auth: inject credentials on staging hosts via DNR ruleset ---
async function initAuth() {
  const scopeInputs = () => [...document.querySelectorAll("[data-rule]")];

  const [rules, enabledRulesets, disabled] = await Promise.all([
    fetch(chrome.runtime.getURL("rules.json")).then((r) => r.json()),
    chrome.declarativeNetRequest.getEnabledRulesets(),
    chrome.declarativeNetRequest.getDisabledRuleIds({ rulesetId: RULESET }),
  ]);
  const initialOn = enabledRulesets.includes(RULESET);

  const inject = rules.find((r) => r.action.type === "modifyHeaders");
  const user = atob(inject.action.requestHeaders[0].value.split(" ")[1]).split(
    ":",
  )[0];

  async function refreshIcon(on) {
    await chrome.action.setIcon({
      path: on ? "icon-128.png" : "icon-off-128.png",
    });
    await chrome.action.setTitle({
      title: `BNS Basic Auth: ${on ? "ON" : "OFF"}`,
    });
  }

  function renderAuth(on) {
    renderPill();
    $("#auth").classList.toggle("off", !on);
    const scopes = scopeInputs()
      .filter((i) => i.checked)
      .map((i) => i.dataset.label);
    $("#summary").textContent =
      `${on ? "" : "off — "}${user}:•••• on ${scopes.join(", ") || "nothing"}`;
  }

  for (const r of rules.filter((r) => r.action.type === "allow")) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = r.condition.urlFilter;
    $("#chips").append(chip);
  }

  $("#master").checked = initialOn;
  for (const input of scopeInputs()) {
    input.checked = !disabled.includes(Number(input.dataset.rule));
    input.onchange = async () => {
      await chrome.declarativeNetRequest.updateStaticRules({
        rulesetId: RULESET,
        [input.checked ? "enableRuleIds" : "disableRuleIds"]: [
          Number(input.dataset.rule),
        ],
      });
      renderAuth($("#master").checked);
    };
  }

  $("#master").onchange = async (e) => {
    const on = e.target.checked;
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      on ? { enableRulesetIds: [RULESET] } : { disableRulesetIds: [RULESET] },
    );
    renderAuth(on);
    await refreshIcon(on);
  };

  renderAuth(initialOn);
}

// --- Event Console: log event_tracking to the page console ---
async function initEvents() {
  function renderEvents(on) {
    renderPill();
    $("#events").classList.toggle("off", !on);
    $("#ec-summary").textContent = on
      ? "logging event_tracking"
      : "off — event_tracking";
  }

  const { eventConsole } = await chrome.storage.local.get({
    eventConsole: false,
  });
  $("#ec").checked = eventConsole;
  $("#ec").onchange = async (e) => {
    await chrome.storage.local.set({ eventConsole: e.target.checked });
    renderEvents(e.target.checked);
  };

  renderEvents(eventConsole);
}

// --- A/B Experiments: local_rand_0to9 cookie on the active BNS tab ---
async function initAb() {
  const COOKIE = "local_rand_0to9";
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // in scope = any host in manifest.json host_permissions (single source
  // of truth). chrome:// etc. aren't valid origin patterns, hence the guard.
  const origin = /^https?:/.test(tab?.url ?? "")
    ? new URL(tab.url).origin
    : null;
  const abOrigin =
    origin && (await chrome.permissions.contains({ origins: [origin + "/*"] }))
      ? origin
      : null;

  const seg = $("#ab-seg");
  for (let n = 0; n < 10; n++) {
    const b = document.createElement("button");
    b.textContent = n;
    b.onclick = () => setBucket(String(n));
    seg.append(b);
  }

  async function setBucket(value) {
    if (!abOrigin) return;
    await chrome.cookies.set({ url: abOrigin, name: COOKIE, value, path: "/" });
    await chrome.tabs.reload(tab.id);
    renderAb(value);
  }

  // value: cookie string, or null when unset / no BNS tab
  function renderAb(value) {
    $("#ab").classList.toggle("off", value === null);
    $("#ab-toggle").checked = value !== null;
    [...seg.children].forEach((b) =>
      b.classList.toggle("on", b.textContent === value),
    );
    // renderPill last: it counts the summary toggles from the live DOM, so
    // the #ab-toggle update above must land first
    renderPill();
  }

  $("#ab-toggle").onchange = async (e) => {
    if (!abOrigin) {
      e.target.checked = false;
      return;
    }
    if (e.target.checked) {
      await setBucket("0");
    } else {
      await chrome.cookies.remove({ url: abOrigin, name: COOKIE });
      await chrome.tabs.reload(tab.id);
      renderAb(null);
    }
  };

  const cookie =
    abOrigin && (await chrome.cookies.get({ url: abOrigin, name: COOKIE }));
  renderAb(cookie ? cookie.value : null);
}

// --- Cards: shared expand/collapse behavior for every tool card ---
async function initCards() {
  // remember each card's expand/collapse choice across popup opens
  // (the HTML `open` attribute is only the first-run default)
  const { openCards = {} } = await chrome.storage.local.get("openCards");
  // the restore below queues toggle events too — those shouldn't scroll
  let restoring = true;
  setTimeout(() => (restoring = false));
  for (const d of document.querySelectorAll("details.module")) {
    d.open = openCards[d.id] ?? d.open;
    d.addEventListener("toggle", () => {
      openCards[d.id] = d.open;
      chrome.storage.local.set({ openCards });
      // a card expanded near the bottom can overflow the popup viewport;
      // scroll just enough to fully reveal it
      if (d.open && !restoring)
        d.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }

  // keep switch clicks inside <summary> from collapsing the card
  for (const sw of document.querySelectorAll("summary .switch")) {
    sw.onclick = (e) => e.stopPropagation();
  }
}

// each tool card = one init function; they share no state (renderPill reads
// the live DOM), so they run concurrently
initAuth();
initEvents();
initAb();
initCards();
