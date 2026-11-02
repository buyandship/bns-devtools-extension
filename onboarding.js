// Content script (isolated world, which shares the page's localStorage):
// sets localStorage show_onboarding_page = "true" on every page load while
// the popup's Onboarding Page toggle is on. The 2023/2024 onboarding page
// redirects home without that flag (normally set only at signup) and
// clears it once used, so this keeps /onboarding revisitable.
const KEY = "show_onboarding_page";

// ponytail: async read vs the page's own read — the onboarding page checks
// the flag in component setup, long after this resolves. A sync inline
// script reading it during HTML parse could miss it on the first load
chrome.storage.local
  .get({ onboarding: false })
  .then(({ onboarding }) => onboarding && localStorage.setItem(KEY, "true"));

// live on open tabs: on sets it now, off drops it so the page is back to
// its real behavior (other origins keep theirs until the page clears it)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.onboarding) return;
  if (changes.onboarding.newValue) localStorage.setItem(KEY, "true");
  else localStorage.removeItem(KEY);
});
