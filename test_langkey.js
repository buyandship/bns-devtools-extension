// Self-check for the pure parts of langkey.js (the Langkey Finder's page
// script) — run `node test_langkey.js`. The rest of it needs a real Vue +
// vue-i18n page: test_langkey.e2e.js.
const assert = require("assert");
const { tagFor, tagsIn, untag, textMatches, flatten } = require("./langkey");

// --- tags: a key's index, appended to its translation while picking -------
// invisible: zero-width characters only
assert(/^[\uFEFF\u200B\u200C\u200D\u2060]+$/.test(tagFor(0)));
for (const i of [0, 1, 1811, 4095])
  assert.deepStrictEqual(tagsIn(`Cancel${tagFor(i)}`), [i]);
// two keys rendered into one text node, in order
const two = `Blog${tagFor(7)} · News${tagFor(300)}`;
assert.deepStrictEqual(tagsIn(two), [7, 300]);
assert.deepStrictEqual(tagsIn("no tag here"), []);
// the app sliced the string through the tag: half a tag is no tag
assert.deepStrictEqual(tagsIn(`Hi${tagFor(5)}`.slice(0, 5)), []);
assert.strictEqual(untag(two), "Blog · News");

// --- textMatches(message, typed): could the typed text be this message? ---
assert(textMatches("Cancel order", "cancel")); // part of it, any case
assert(!textMatches("Cancel", "cancel order")); // more than the message says
assert(textMatches("Cancel order", "  Cancel ")); // stray spaces around it
// a placeholder is a wildcard: what's on screen is the rendered text
assert(textMatches("Hi {firstName}!", "Hi Angus!"));
assert(textMatches("Hi {firstName}!", "hi angus")); // typed only part of it
assert(textMatches("{count} items in {place}", "3 items in Hong Kong"));
assert(textMatches("{count} items in {place}", "3 items"));
assert(textMatches("{count} items in {place}", "items in Hong"));
assert(textMatches("Hi {firstName}!", "hi {first")); // the raw message too
assert(!textMatches("Hi {firstName}!", "Bye Angus!"));
// the wildcard alone proves nothing: some of the message's own words must
// be in what was typed
assert(!textMatches("Hi {firstName}!", "Angus"));
assert(!textMatches("{name}", "anything at all"));
assert(!textMatches("Hi {firstName}!", "ship it")); // "hi " inside a word
assert(textMatches("Price (USD): {amount}", "price (usd): 12")); // literal ( )
// markup in a message isn't on screen
assert(textMatches("Ships in <b>7 - 14 days</b> to HK", "7 - 14 days to hk"));

// --- flatten: vue-i18n messages → [key, text], nested ones by dot path ----
assert.deepStrictEqual(
  flatten({ a: "A", gender: { male: "M", female: "F" }, n: 1 }),
  [
    ["a", "A"],
    ["gender.male", "M"],
    ["gender.female", "F"],
  ],
);

console.log("langkey OK");
