// Content script (isolated world): remembers where the last right-click
// landed, for the Langkey Finder's "Find langkey of this text" menu item.
// Chrome's contextMenus click names the tab, not the spot, and the listener
// has to be there before the click — so this is the one part of the finder
// that isn't injected on demand. bg.js langkeyMenu asks for the spot.
{
  let at = null;
  addEventListener("contextmenu", (e) => (at = [e.clientX, e.clientY]), true);
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg === "langkey-at") reply(at);
  });
}
