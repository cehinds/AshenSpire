// Option lists named in config: fixed options, ids or keys from a file, another section's ids,
// or keys inside the entry being edited. Every dropdown and token list in the kit reads these.
import { GetFieldValue } from '../fieldPaths.js';

const DEFAULT_KEY = 'id';
// Keys such as $note describe a file; they are never options.
const METADATA_PREFIX = '$';

function namedSection(source, sections)
{
    return sections.find((section) => section.id === source.section) || null;
}

function sectionFileSource(source, sections)
{
    const section = namedSection(source, sections);
    if (section?.folder)
    {
        return {
            folder: section.folder,
            key: section.keyField || DEFAULT_KEY,
            prefix: source.prefix,
            suffix: source.suffix,
        };
    }
    if (!section?.file)
    {
        return null;
    }
    const group = (section.entries || []).find((candidate) => candidate.each !== undefined);
    return {
        file: section.file,
        path: group?.each || '',
        key: section.keyField || DEFAULT_KEY,
        prefix: source.prefix,
        suffix: source.suffix,
    };
}

function listOptions(container, key)
{
    if (Array.isArray(container))
    {
        return container.map((item) =>
        {
            const isObject = item !== null && typeof item === 'object';
            return isObject
                ? item[key]
                : item;
        });
    }
    const isObject = container !== null && typeof container === 'object';
    return isObject
        ? Object.keys(container).filter((name) => !name.startsWith(METADATA_PREFIX))
        : [];
}

// `prefix` and `suffix` wrap each option, as "{values." and "}" make a {values.x} token.
function withAffixes(options, source)
{
    const start = source.prefix || '';
    const end = source.suffix || '';
    return options
        .filter((option) => option !== undefined && option !== null)
        .map((option) => `${start}${option}${end}`);
}

function fileOptions(source, store)
{
    const root = store.Root(source.file);
    const container = GetFieldValue(root, source.path || '');
    return withAffixes(listOptions(container, source.key || DEFAULT_KEY), source);
}

// A folder section's ids come from its files the store already has open.
function folderOptions(source, store)
{
    const values = store.FolderValues?.(source.folder) || [];
    return withAffixes(listOptions(values, source.key || DEFAULT_KEY), source);
}

function entryOptions(source, entryValue)
{
    const container = GetFieldValue(entryValue || {}, source.entry);
    return withAffixes(listOptions(container, source.key || DEFAULT_KEY), source);
}

// A `section` source reads that section's file the way its entry list does.
export function ResolveSource(source, sections)
{
    if (!source?.section)
    {
        return source;
    }
    return sectionFileSource(source, sections) || { options: [] };
}

// The files a source needs loaded before its options can be read.
export function SourceFiles(source, sections)
{
    const resolved = ResolveSource(source, sections);
    return resolved?.file
        ? [resolved.file]
        : [];
}

// True when the options depend on the entry being edited, so they cannot be cached.
export function IsEntrySource(source)
{
    return source?.entry !== undefined;
}

// The option strings for a source; `entryValue` is the entry being edited.
export function SourceOptions(source, { store, sections, entryValue })
{
    const resolved = ResolveSource(source, sections);
    if (!resolved)
    {
        return [];
    }
    if (IsEntrySource(resolved))
    {
        return entryOptions(resolved, entryValue);
    }
    if (resolved.file)
    {
        return fileOptions(resolved, store);
    }
    if (resolved.folder)
    {
        return folderOptions(resolved, store);
    }
    return withAffixes(resolved.options || [], resolved);
}
