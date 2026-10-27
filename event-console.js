// Content script (isolated world): logs event_tracking CustomEvents to the
// page console when the popup's Event Console toggle is on. Chrome
// structured-clones CustomEvent.detail across worlds, so the page's payload
// is readable here.
const EVENT = "event_tracking";
let on = false;
let seq = 0;

// Capture phase is load-bearing: the web repos dispatch on document with
// bubbles:false (see bns-web-revamp2024 app/shared/customEvent.ts), which
// never reaches a window bubble listener. Capture (window → document) does.
window.addEventListener(
  EVENT,
  (e) => {
    if (!on) return;
    // Collapsed header = glanceable: seq, name, route, detail preview
    // (the preview is expandable in place). Expanding the group shows the
    // dispatch call stack (dispatch is synchronous, so the page's
    // dispatch site is on this stack).
    console.groupCollapsed(
      `%c[BNS ${EVENT}]%c #${++seq} ${e.detail?.name ?? ""} · ${location.pathname}`,
      "color:#f97316;font-weight:bold",
      "color:inherit",
      e.detail,
    );
    console.trace("dispatched from");
    console.groupEnd();
  },
  true,
);

// ponytail: events dispatched by sync inline scripts during initial HTML
// parse race this async read and get dropped. No repo dispatches that early
// (all fire post-hydration); buffer events + their stacks here if one ever
// does.
chrome.storage.local
  .get({ eventConsole: false })
  .then(({ eventConsole }) => (on = eventConsole));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.eventConsole)
    on = changes.eventConsole.newValue;
});
