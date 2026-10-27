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
    // (the preview is expandable in place, but only while the page is
    // alive — DevTools keeps object args as lazy live refs, so big payloads
    // preview truncated and expanding after a navigation shows "no
    // properties"). Expanding the group shows a JSON copy (kept by value as
    // a string, so it survives navigation; structured-clone-only types like
    // Map/Set flatten to {}) and the dispatch call stack (dispatch is
    // synchronous, so the page's dispatch site is on this stack).
    console.groupCollapsed(
      `%c[BNS ${EVENT}]%c #${++seq} ${e.detail?.name ?? ""} · ${location.pathname}`,
      "color:#f97316;font-weight:bold",
      "color:inherit",
      e.detail,
    );
    try {
      console.log(JSON.stringify(e.detail, null, 2));
    } catch {
      // non-JSON-serializable detail (circular, BigInt) — the header's
      // live object still shows it pre-nav
    }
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
