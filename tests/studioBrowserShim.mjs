// The browser globals the Studio modules read when they load, for tests that import them in node.
const store = new Map();

globalThis.localStorage ??= {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};
globalThis.location ??= {
    pathname: String(),
    search: String(),
    href: String(),
};
