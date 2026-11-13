// Langkey Finder, the page-data half: which pages can show a key. Runs in
// the page's MAIN world, injected by bg.js toggleLangkey just before
// langkey.js, whose panel is its only user. Also required by
// test_langkey_routes.js for the pure part at the top.
//
// The answer is a file bns-web-member's build writes beside its entry
// script, langkey-routes.json (its scripts/langkey-routes.ts): key → the
// routes whose code names it, worked out from the build's own module
// graph. This only fetches it and joins it to the live vue-router, which
// knows the route in front. The file says "can show", not "does show" — a
// branch the page never takes counts.
//
// Until 2026-11-13 this read the answer out of the running bundle instead:
// Vite's preload table, minified imports and route table, a Vue internal,
// and a fetch of every chunk (141 of them, some of which stalled). It
// needed nothing from bns-web-member and was patched three times in its
// first day; the build knows all of it for certain. Don't go back to it.
//
// The format is the contract between the two repos: VERSION here is the
// plugin's VERSION there, and an unknown one is refused rather than
// misread. A page with no file (a dev server, a build from before the
// plugin) has no page tags and no Page code tab; the rest of the panel
// works without them.
(() => {
  const VERSION = 1;
  const FILE = "langkey-routes.json";

  // --- pure: no DOM, no fetch ----------------------------------------------
  // The file joined to the router's records (router.getRoutes()): a part
  // per record the file knows, and each key's parts. A route only one side
  // has — /demo, which a production router drops — gets none.
  function join(file, records) {
    const parts = new Map(); // index in file.routes → part
    const partOf = new Map(); // route record → part
    for (const record of records) {
      // an alias is its route under another path
      const { path, children } = record.aliasOf ?? record;
      const same = file.routes.flatMap((r, i) => (r.path === path ? [i] : []));
      // a layout and its index page share a path: told apart by sub-pages
      const i =
        same.length > 1
          ? same.find((i) => file.routes[i].children === children.length > 0)
          : same[0];
      if (i == null) continue;
      if (!parts.has(i))
        parts.set(i, {
          path,
          // a layout, or a page with sub-pages: its keys are on all of them
          label: file.routes[i].children ? `${path}/*` : path,
          keys: new Set(), // named in its code
          likely: new Set(), // not named, but its code builds names like it
        });
      partOf.set(record, parts.get(i));
    }
    const index = (byKey, field) => {
      const out = new Map(); // key → its parts
      for (const [key, routes] of Object.entries(byKey)) {
        const on = routes.flatMap((i) => parts.get(i) ?? []);
        for (const part of on) part[field].add(key);
        if (on.length) out.set(key, on);
      }
      return out;
    };
    return {
      partOf,
      byKey: index(file.keys, "keys"),
      likely: index(file.likely, "likely"),
      // in the code every page loads: no page can be named for these
      shared: new Set(file.shared),
      sharedLikely: new Set(file.sharedLikely),
    };
  }

  if (typeof module !== "undefined") {
    module.exports = { join, VERSION };
    return;
  }
  // injected again on every toggle; the first copy stays, and the file with it
  if (window.__bnsLangkeyRoutes) return;

  // --- the page half --------------------------------------------------------
  // The file sits beside the build's entry script: the page's module
  // script, or failing that anything it loaded that looks like one. A build
  // never changes under its URL, so the browser's cache keeps it.
  let file; // Promise, forgotten when it fails so the next opening asks again
  const read = () =>
    (file ??= (async () => {
      const scripts = [
        ...[...document.scripts]
          .filter((s) => s.type === "module" && s.src)
          .map((s) => s.src),
        ...performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((u) => /\/app[^/]*\.js(\?|$)/.test(u)),
      ];
      for (const url of new Set(scripts.map((s) => new URL(FILE, s).href))) {
        // a dev server answers any path with its page: not JSON, not ours
        const found = await fetch(url, { signal: AbortSignal.timeout(8000) })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        if (!found?.routes) continue;
        if (found.version !== VERSION)
          throw new Error(
            `this build's ${FILE} is version ${found.version}, this finder reads ${VERSION} — update the extension`,
          );
        return found;
      }
      throw new Error(
        `this build has no ${FILE} (a dev server, or a build from before MCR wrote one)`,
      );
    })().catch((e) => {
      file = undefined;
      throw e;
    }));

  // The pages of the build behind `app`. Rejects when it has no file.
  async function load(app) {
    const router = app.config.globalProperties.$router;
    if (!router) throw new Error("this page has no vue-router");
    const data = join(await read(), router.getRoutes());
    return {
      ...data,
      // what the page in front can show: every matched record, layout → page
      page() {
        const matched = router.currentRoute.value.matched;
        const parts = matched.flatMap((r) => data.partOf.get(r) ?? []);
        return {
          path: matched.at(-1)?.path ?? "",
          parts,
          keys: new Set(parts.flatMap((p) => [...p.keys, ...p.likely])),
        };
      },
      onRouteChange: (fn) => router.afterEach(() => fn()),
      // a route's page, under the app's base path
      href: (path) => router.resolve(path).href,
    };
  }

  window.__bnsLangkeyRoutes = { load };
})();
