// Option lists named in config: fixed options, a file's ids or keys, or a section's ids.
// A source may also read keys of the entry being edited, name every section with a flag,
// or join several with `any`.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { GetFieldValue, IsPathSet } from '../fieldPaths.js';
import { IsCsvPath } from '../fileCodecs.js';
import { LinkedCatalog } from './featureLinkCheck.js';
import { IsModuleSource, ModuleSourceValue } from './moduleSource.js';
import { IsRecordSource, RecordSourceRows } from './recordSources.js';

const DEFAULT_KEY = 'id';
// Keys such as $note describe a file; they are never options.
const METADATA_PREFIX = '$';
const ANY_KEY = 'any';
const FIRST_NON_EMPTY_KEY = 'firstNonEmpty';
const PAIRS_KEY = 'pairs';
const DEFAULT_PAIR_SEPARATOR = '>';
const SECTIONS_WITH_KEY = 'sectionsWith';

function isPairs(source)
{
    return Boolean(source?.[PAIRS_KEY]?.from);
}

function pairOptions(source, context)
{
    const spec = source[PAIRS_KEY];
    const items = SourceOptions(spec.from, context);
    const separator = spec.separator ?? DEFAULT_PAIR_SEPARATOR;
    const pairs = [];
    for (const first of items)
    {
        for (const second of items)
        {
            if (first !== second)
            {
                pairs.push(`${first}${separator}${second}`);
            }
        }
    }
    return withAffixes(pairs, source);
}

// An `any` source joins its member sources' options, in order.
function isUnion(source)
{
    return Array.isArray(source?.[ANY_KEY]);
}

// A `firstNonEmpty` source returns the first member that yields at least one option.
function isFirstNonEmpty(source)
{
    return Array.isArray(source?.[FIRST_NON_EMPTY_KEY]);
}

// {"sectionsWith": key} stands for every section whose config sets `key`, so a new one counts.
function expandSections(source, sections)
{
    const flag = source?.[SECTIONS_WITH_KEY];
    if (!flag)
    {
        return source;
    }
    const flagged = (sections || []).filter((section) => section[flag]);
    const { [SECTIONS_WITH_KEY]: unusedFlag, ...shared } = source;
    return {
        [ANY_KEY]: flagged.map((section) => ({
            ...shared,
            section: section.id,
        })),
    };
}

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
            key: source.key ?? section.keyField ?? DEFAULT_KEY,
            prefix: source.prefix,
            suffix: source.suffix,
            whereSet: source.whereSet,
            whereIn: source.whereIn,
            filledFrom: source.filledFrom,
            labelField: source.labelField,
            dropPrefix: source.dropPrefix,
        };
    }
    if (!section?.file)
    {
        return null;
    }
    const group = (section.entries || []).find((candidate) => candidate.each !== undefined);
    // A group's own `whereIn`, such as the school rows of the tag tree, narrows the list too.
    return {
        file: section.file,
        path: group?.each || '',
        key: source.key ?? section.keyField ?? DEFAULT_KEY,
        prefix: source.prefix,
        suffix: source.suffix,
        whereSet: source.whereSet,
        whereIn: source.whereIn ?? group?.whereIn,
        filledFrom: source.filledFrom,
        labelField: source.labelField,
        dropPrefix: source.dropPrefix,
    };
}

// With {"filledFrom": flag} an item is read as the feature catalog fills it, templates merged.
function filledItem(item, source, context)
{
    if (!source.filledFrom)
    {
        return item;
    }
    const catalog = LinkedCatalog({
        store: context.store,
        sections: context.sections,
        section: { featureLinks: source.filledFrom },
    });
    const key = item?.[source.key || DEFAULT_KEY];
    return catalog?.features[key] ?? item;
}

// {"whereSet": "parts.{part}"} keeps only items with that path set; {tokens} come from the
// entry being edited, so a status row is offered only features that define its own part.
function keptItems(container, source, context)
{
    if (!source.whereSet || !Array.isArray(container))
    {
        return container;
    }
    const path = FillTemplate(source.whereSet, context.entryValue || {});
    return container.filter((item) => IsPathSet(filledItem(item, source, context), path));
}

// {"whereIn": {"parentId": ["camp", "range"]}} keeps items whose every named key holds a listed
// value; the keys and values come from config, so one source can pick rows of a CSV tree.
function matchedItems(container, source)
{
    const wanted = Object.entries(source.whereIn || {});
    if (wanted.length === 0 || !Array.isArray(container))
    {
        return container;
    }
    return container.filter((item) =>
    {
        return wanted.every(([key, values]) => values.includes(item?.[key] ?? ''));
    });
}

// A CSV file opens as { columns, rows }; its rows become objects keyed by the header.
function tableItems(table)
{
    return table.rows.map((cells) =>
    {
        return Object.fromEntries(table.columns.map((column, index) =>
        {
            return [
                column,
                cells[index] ?? '',
            ];
        }));
    });
}

function fileContainer(source, context)
{
    const root = context.store.Root(source.file);
    const container = IsCsvPath(source.file)
        ? tableItems(root)
        : root;
    return GetFieldValue(container, source.path || '');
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

// `dropPrefix` takes a leading text off each option, as "damage:" leaves "slashing".
function withoutLeading(option, source)
{
    const text = String(option);
    return source.dropPrefix && text.startsWith(source.dropPrefix)
        ? text.slice(source.dropPrefix.length)
        : text;
}

// `prefix` and `suffix` wrap each option, as "{values." and "}" make a {values.x} token.
function withAffixes(options, source)
{
    const start = source.prefix || '';
    const end = source.suffix || '';
    return options
        .filter((option) => option !== undefined && option !== null)
        .map((option) => `${start}${withoutLeading(option, source)}${end}`);
}

// The items a file source lists, after its `whereSet` and `whereIn` filters.
function fileItems(source, context)
{
    const kept = keptItems(fileContainer(source, context), source, context);
    return matchedItems(kept, source);
}

function fileOptions(source, context)
{
    return withAffixes(listOptions(fileItems(source, context), source.key || DEFAULT_KEY), source);
}

// A folder section's ids come from its files the store already has open.
function folderOptions(source, context)
{
    const opened = context.store.FolderValues?.(source.folder) || [];
    const values = matchedItems(keptItems(opened, source, context), source);
    return withAffixes(listOptions(values, source.key || DEFAULT_KEY), source);
}

function entryOptions(source, entryValue)
{
    const container = GetFieldValue(entryValue || {}, source.entry);
    return withAffixes(listOptions(container, source.key || DEFAULT_KEY), source);
}

// A `section` source reads that section's file the way its entry list does.
export function ResolveSource(named, sections)
{
    const source = expandSections(named, sections);
    if (isUnion(source))
    {
        const members = source[ANY_KEY].map((member) => ResolveSource(member, sections));
        return { [ANY_KEY]: members };
    }
    if (isFirstNonEmpty(source))
    {
        const members = source[FIRST_NON_EMPTY_KEY].map((member) => ResolveSource(member, sections));
        return { [FIRST_NON_EMPTY_KEY]: members };
    }
    if (!source?.section)
    {
        return source;
    }
    return sectionFileSource(source, sections) || { options: [] };
}

// The files a source needs loaded before its options can be read.
export function SourceFiles(named, sections)
{
    const source = expandSections(named, sections);
    if (isPairs(source))
    {
        return SourceFiles(source[PAIRS_KEY].from, sections);
    }
    if (isUnion(source))
    {
        return source[ANY_KEY].flatMap((member) => SourceFiles(member, sections));
    }
    if (isFirstNonEmpty(source))
    {
        return source[FIRST_NON_EMPTY_KEY].flatMap((member) => SourceFiles(member, sections));
    }
    const resolved = ResolveSource(source, sections);
    return resolved?.file
        ? [resolved.file]
        : [];
}

// The `{ module, export }` sources whose modules must be imported before their options are read.
export function SourceModules(source)
{
    if (isPairs(source))
    {
        return SourceModules(source[PAIRS_KEY].from);
    }
    if (isUnion(source))
    {
        return source[ANY_KEY].flatMap(SourceModules);
    }
    if (isFirstNonEmpty(source))
    {
        return source[FIRST_NON_EMPTY_KEY].flatMap(SourceModules);
    }
    return IsModuleSource(source)
        ? [source]
        : [];
}

// The folders a source reads, such as a folder section's; their files load before use.
export function SourceFolders(named, sections)
{
    const source = expandSections(named, sections);
    if (isPairs(source))
    {
        return SourceFolders(source[PAIRS_KEY].from, sections);
    }
    if (isUnion(source))
    {
        return source[ANY_KEY].flatMap((member) => SourceFolders(member, sections));
    }
    if (isFirstNonEmpty(source))
    {
        return source[FIRST_NON_EMPTY_KEY].flatMap((member) => SourceFolders(member, sections));
    }
    const resolved = ResolveSource(source, sections);
    return resolved?.folder
        ? [resolved.folder]
        : [];
}

// True when the options depend on the entry being edited, so they cannot be cached:
// an entry source, or a source filtered by a path the entry fills.
export function IsEntrySource(source)
{
    if (isPairs(source))
    {
        return IsEntrySource(source[PAIRS_KEY].from);
    }
    if (isUnion(source))
    {
        return source[ANY_KEY].some(IsEntrySource);
    }
    if (isFirstNonEmpty(source))
    {
        return source[FIRST_NON_EMPTY_KEY].some(IsEntrySource);
    }
    return source?.entry !== undefined || Boolean(source?.whereSet) || IsRecordSource(source);
}

// The option strings for a source; `entryValue` is the entry being edited.
export function SourceOptions(named, context)
{
    const source = expandSections(named, context.sections);
    if (isPairs(source))
    {
        return pairOptions(source, context);
    }
    if (isUnion(source))
    {
        const options = source[ANY_KEY].flatMap((member) => SourceOptions(member, context));
        return [...new Set(options)];
    }
    if (isFirstNonEmpty(source))
    {
        for (const member of source[FIRST_NON_EMPTY_KEY])
        {
            const options = SourceOptions(member, context);
            if (options.length > 0)
            {
                return options;
            }
        }
        return [];
    }
    const {
        sections,
        entryValue,
    } = context;
    const resolved = ResolveSource(source, sections);
    if (!resolved)
    {
        return [];
    }
    // A whereSet source also depends on the entry, but it still reads its file or folder.
    if (resolved.entry !== undefined)
    {
        return entryOptions(resolved, entryValue);
    }
    if (resolved.file)
    {
        return fileOptions(resolved, context);
    }
    if (resolved.folder)
    {
        return folderOptions(resolved, context);
    }
    if (IsRecordSource(resolved))
    {
        const rows = RecordSourceRows(resolved);
        return withAffixes(listOptions(rows, resolved.key || DEFAULT_KEY), resolved);
    }
    if (IsModuleSource(resolved))
    {
        const values = ModuleSourceValue(resolved) || [];
        return withAffixes(listOptions(values, resolved.key || DEFAULT_KEY), resolved);
    }
    return withAffixes(resolved.options || [], resolved);
}

// A union lists each value once, the first member's item winning.
function uniqueItems(items)
{
    const seen = new Set();
    return items.filter(({ value }) => !seen.has(value) && seen.add(value));
}

// Keep the source record when a control shows the display name beside its stored ID.
export function SourceItems(named, context)
{
    const resolved = ResolveSource(named, context.sections);
    if (isFirstNonEmpty(resolved))
    {
        for (const member of resolved[FIRST_NON_EMPTY_KEY])
        {
            const items = SourceItems(member, context);
            if (items.length > 0)
            {
                return items;
            }
        }
        return [];
    }
    if (isUnion(resolved))
    {
        return uniqueItems(resolved[ANY_KEY].flatMap((member) => SourceItems(member, context)));
    }
    const isFile = Boolean(resolved?.file);
    const recordRows = IsRecordSource(resolved)
        ? RecordSourceRows(resolved)
        : null;
    const hasRecordRows = Array.isArray(recordRows) && recordRows.every((item) =>
    {
        return item !== null && typeof item === 'object';
    });
    const moduleRows = IsModuleSource(resolved)
        ? ModuleSourceValue(resolved)
        : null;
    const hasModuleRows = Array.isArray(moduleRows) && moduleRows.every((item) =>
    {
        return item !== null && typeof item === 'object';
    });
    if (!isFile && !hasModuleRows && !hasRecordRows)
    {
        return SourceOptions(named, context).map((value) => ({
            value,
            item: null,
        }));
    }
    const key = resolved.key || DEFAULT_KEY;
    const items = hasRecordRows
        ? recordRows
        : (hasModuleRows
            ? moduleRows
            : fileItems(resolved, context));
    const listed = Array.isArray(items)
        ? items
        : [];
    return listed
        .filter((item) => item?.[key] !== undefined && item?.[key] !== null)
        .map((item) => ({
            value: withAffixes([item[key]], resolved)[0],
            item,
        }));
}
