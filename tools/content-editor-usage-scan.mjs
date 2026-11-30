// Splits one parsed game file into named entries and lists every id each entry names.
// Which entries a file holds comes from a `usageSources` row in whereUsed.json.

const PATH_SEPARATOR = '.';
const ROOT_PATH = '';

function isObject(value)
{
    return Boolean(value) && typeof value === 'object';
}

function valueAt(root, path)
{
    if (!path)
    {
        return root;
    }
    return path.split(PATH_SEPARATOR).reduce((value, key) => value?.[key], root);
}

function joinPath(parentPath, key)
{
    return parentPath
        ? `${parentPath}${PATH_SEPARATOR}${key}`
        : key;
}

function addToList(
    map,
    key,
    item,
)
{
    if (!map.has(key))
    {
        map.set(key, []);
    }
    map.get(key).push(item);
}

// A prefixed reference such as `card:x` names both itself and the bare id after the prefix.
function namedIds(text, prefixes)
{
    const prefix = prefixes.find((candidate) => text.startsWith(candidate));
    return prefix
        ? [
            text,
            text.slice(prefix.length),
        ]
        : [text];
}

function collectChildren(value, scan)
{
    const isList = Array.isArray(value);
    const parentPath = scan.fieldPath;
    for (const [key, child] of Object.entries(value))
    {
        if (scan.ignoreKeys.has(key))
        {
            continue;
        }
        const fieldPath = isList
            ? parentPath
            : joinPath(parentPath, key);
        if (!isList)
        {
            addToList(
                scan.mentions,
                key,
                fieldPath,
            );
        }
        collectMentions(child, { ...scan, fieldPath });
    }
}

function collectMentions(value, scan)
{
    if (typeof value === 'string')
    {
        for (const id of namedIds(value, scan.prefixes))
        {
            addToList(
                scan.mentions,
                id,
                scan.fieldPath,
            );
        }
        return;
    }
    if (isObject(value))
    {
        collectChildren(value, scan);
    }
}

// An entry's own id field is its name, not a use of itself; a dot path names a nested id.
function withoutOwnId(value, keyField)
{
    if (!keyField || !isObject(value) || Array.isArray(value))
    {
        return value;
    }
    const [key, ...deeper] = keyField.split(PATH_SEPARATOR);
    if (!(key in value))
    {
        return value;
    }
    const { [key]: inner, ...rest } = value;
    if (deeper.length === 0)
    {
        return rest;
    }
    return {
        ...rest,
        [key]: withoutOwnId(inner, deeper.join(PATH_SEPARATOR)),
    };
}

// A key or name field may be a dot path, such as a base card's `definition.name`.
function fieldOf(value, field)
{
    return isObject(value) && field
        ? valueAt(value, field)
        : undefined;
}

function entryName(value, nameField)
{
    return fieldOf(value, nameField);
}

function eachEntries(source, root)
{
    const container = valueAt(root, source.each) || {};
    return Object.entries(container).map(([position, value]) =>
    {
        const ownId = fieldOf(value, source.keyField);
        const key = Array.isArray(container)
            ? String(ownId ?? position)
            : position;
        return {
            key,
            name: entryName(value, source.nameField) ?? key,
            value,
        };
    });
}

function singleEntry(source, parsedFile)
{
    const value = valueAt(parsedFile.root, source.path);
    const key = parsedFile.folderFileName ?? source.path ?? ROOT_PATH;
    const fallback = parsedFile.folderFileName ?? source.name ?? source.label;
    const entry = {
        key,
        name: entryName(value, source.nameField) ?? fallback,
        value,
    };
    return [entry];
}

function sourceEntries(source, parsedFile)
{
    return source.each === undefined
        ? singleEntry(source, parsedFile)
        : eachEntries(source, parsedFile.root);
}

// Each id the entry names, mapped to the distinct field paths that name it.
function entryMentions(
    entry,
    keyField,
    settings,
)
{
    const scan = {
        mentions: new Map(),
        ignoreKeys: new Set(settings.ignoreKeys),
        prefixes: settings.referencePrefixes,
        fieldPath: ROOT_PATH,
    };
    collectMentions(withoutOwnId(entry.value, keyField), scan);
    return [...scan.mentions].map(([id, fieldPaths]) =>
    {
        return {
            id,
            fields: [...new Set(fieldPaths)].filter(Boolean),
        };
    });
}

function sourceUses(
    source,
    parsedFile,
    settings,
)
{
    return sourceEntries(source, parsedFile).flatMap((entry) =>
    {
        const mentions = entryMentions(
            entry,
            source.keyField,
            settings,
        );
        return mentions.map(({ id, fields }) =>
        {
            const use = {
                kind: source.label,
                name: String(entry.name),
                file: parsedFile.file,
                key: entry.key,
                fields,
            };
            return {
                id,
                use,
            };
        });
    });
}

// `parsedFile` holds the file's path, parsed JSON, folder file name and usageSources.
// Returns each id its entries name, mapped to the uses that name it.
export function IndexUsageFile(parsedFile, settings)
{
    const uses = new Map();
    for (const source of parsedFile.sources)
    {
        const sourceIds = sourceUses(
            source,
            parsedFile,
            settings,
        );
        for (const { id, use } of sourceIds)
        {
            addToList(
                uses,
                id,
                use,
            );
        }
    }
    return uses;
}
