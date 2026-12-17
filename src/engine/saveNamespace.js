// Keeps a project overlay's saves apart from the stock game's: a run saved under one set of rules
// is never resumed under another. The words and the id pattern live in saveNamespace.json.
import namespaceConfig from './saveNamespace.json' with { type: 'json' };

const idPattern = new RegExp(namespaceConfig.idPattern);

/** The query parameter the Studio sets on the game's address. */
export const SaveNamespaceParam = namespaceConfig.queryParam;

/** The namespace a query string names, or null when it names none or a bad id. */
export function SaveNamespaceFrom(search)
{
    const id = new URLSearchParams(search).get(namespaceConfig.queryParam);
    return id && idPattern.test(id)
        ? id
        : null;
}

function keyPrefix(namespace)
{
    return [
        namespaceConfig.prefix,
        namespaceConfig.separator,
        namespace,
        namespaceConfig.separator,
    ].join('');
}

/**
 * A storage that reads and writes only the keys of one namespace in `backing`.
 * `Backing` is the storage underneath, for callers that need to know it is the browser's.
 */
export function CreateNamespacedStorage(backing, namespace)
{
    const prefix = keyPrefix(namespace);
    const ownKeys = () => Array.from({ length: backing.length }, (_, index) => backing.key(index))
        .filter(key => key?.startsWith(prefix));
    return {
        Backing: backing,
        getItem: key => backing.getItem(prefix + key),
        setItem: (key, value) => backing.setItem(prefix + key, value),
        removeItem: key => backing.removeItem(prefix + key),
        key: index => ownKeys()[index]?.slice(prefix.length) ?? null,
        get length()
        {
            return ownKeys().length;
        },
    };
}

/** True when `storage` is `backing` itself or a namespaced view of it. */
export function IsStorageBackedBy(storage, backing)
{
    return storage === backing || storage?.Backing === backing;
}

/** The storage a page boots with: namespaced when its address names a namespace. */
export function StorageForSearch(backing, search)
{
    const namespace = SaveNamespaceFrom(search);
    return namespace === null
        ? backing
        : CreateNamespacedStorage(backing, namespace);
}

