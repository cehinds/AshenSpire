// Drops the records a project removed, kind by kind, as the registry's removals list them:
// the rows in each kind's files, the files named for a record, and the references to scrub.
import {
    existsSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { join } from 'node:path';
import {
    OverlayError,
    OverlayMessageKeys,
    OverlayWords,
} from './project-overlay-config.mjs';
import { FillTemplate } from '../src/model/textTemplate.js';
import { AssertWritable } from './lib/overlayRoots.mjs';
import {
    ClearCsvCells,
    CsvDocumentText,
    DropCsvRows,
    ParseCsvDocument,
    RenameCsvCells,
} from './project-overlay-csv.mjs';
import {
    ReadOverlayFile,
    SourceFilePath,
    WriteOverlayFile,
} from './project-overlay-files.mjs';

const {
    encoding,
    jsonIndent,
    lineEnd,
    pathSeparator,
    removal,
} = OverlayWords;

function readDocument(context, file)
{
    const text = ReadOverlayFile(context, file);
    if (text === null)
    {
        return null;
    }
    return file.endsWith(removal.csvExtension)
        ? ParseCsvDocument(text)
        : JSON.parse(text);
}

function isCsvDocument(document)
{
    return Array.isArray(document?.lines);
}

function documentText(document)
{
    return isCsvDocument(document)
        ? CsvDocumentText(document)
        : JSON.stringify(document, null, jsonIndent) + lineEnd;
}

function nodesAt(node, segments)
{
    if (!segments.length)
    {
        return [node];
    }
    const [head, ...rest] = segments;
    if (node === null || typeof node !== OverlayWords.types.object)
    {
        return [];
    }
    const children = head === removal.wildcard
        ? Object.values(node)
        : [node[head]];
    return children.flatMap((child) => nodesAt(child, rest));
}

function pathSegments(at)
{
    return at
        ? at.split(removal.pathJoiner)
        : [];
}

// Removes the matching items and returns them.
function filterInPlace(list, test)
{
    const kept = list.filter((item) => !test(item));
    const dropped = list.filter(test);
    list.splice(0, list.length, ...kept);
    return dropped;
}

// True when the value, or anything inside it, holds field set to one of the ids.
function mentionsDeep(value, field, ids)
{
    if (Array.isArray(value))
    {
        return value.some((item) => mentionsDeep(item, field, ids));
    }
    if (value === null || typeof value !== OverlayWords.types.object)
    {
        return false;
    }
    return Object.entries(value).some(([key, inner]) => key === field && ids.has(inner)
        || mentionsDeep(inner, field, ids));
}

// True when the value, or anything inside it, is a string that is one of the ids.
function holdsString(value, ids)
{
    if (Array.isArray(value))
    {
        return value.some((item) => holdsString(item, ids));
    }
    if (value !== null && typeof value === OverlayWords.types.object)
    {
        return Object.values(value).some((inner) => holdsString(inner, ids));
    }
    return ids.has(value);
}

const CsvScrubbers = Object.freeze({
    dropCsvRows: DropCsvRows,
    clearCsvCells: ClearCsvCells,
});

// Each action edits the node it is given in place; ids is a Set of removed ids.
export const RemovalScrubbers = Object.freeze({
    dropRows(node, ids, reference)
    {
        if (Array.isArray(node))
        {
            return filterInPlace(node, (row) => ids.has(row?.[reference.field]));
        }
    },
    dropRowsByPrefix(node, ids, reference)
    {
        if (Array.isArray(node))
        {
            const owner = (row) => String(row?.[reference.field]).split(reference.separator)[0];
            return filterInPlace(node, (row) => ids.has(owner(row)));
        }
    },
    dropRowsIncluding(node, ids, reference)
    {
        if (Array.isArray(node))
        {
            const mentions = (row) => (row?.[reference.field] ?? []).some((id) => ids.has(id));
            return filterInPlace(node, mentions);
        }
    },
    clearRowField(node, ids, reference)
    {
        const rows = Array.isArray(node)
            ? node
            : [];
        for (const row of rows.filter((candidate) => ids.has(candidate?.[reference.field])))
        {
            delete row[reference.field];
        }
    },
    dropKeysHolding(node, ids)
    {
        for (const key of Object.keys(node ?? {}))
        {
            if (ids.has(key) || holdsString(node[key], ids))
            {
                delete node[key];
            }
        }
    },
    reassignRows(node, ids, reference)
    {
        const rows = Array.isArray(node)
            ? node
            : [];
        for (const row of rows.filter((candidate) => ids.has(candidate?.[reference.field])))
        {
            row[reference.field] = reference.to;
        }
    },
    reassignField(node, ids, reference)
    {
        const named = node?.[reference.field];
        if (ids.has(named) && reference.survivor !== undefined)
        {
            node[reference.field] = reference.survivor;
        }
    },
    dropRowsDeep(node, ids, reference)
    {
        if (Array.isArray(node))
        {
            return filterInPlace(node, (row) => mentionsDeep(row, reference.field, ids));
        }
    },
    pruneIds(node, ids)
    {
        if (Array.isArray(node))
        {
            filterInPlace(node, (value) => ids.has(value));
        }
    },
    dropKeys(node, ids)
    {
        for (const key of Object.keys(node ?? {}))
        {
            if (ids.has(key))
            {
                delete node[key];
            }
        }
    },
    pruneTags(node, ids, reference)
    {
        if (Array.isArray(node))
        {
            const removedTags = [...ids].map((id) => `${reference.tagPrefix}${id}`);
            filterInPlace(node, (value) => removedTags.includes(value));
        }
    },
});

// The id of the first row left in a kind's file, the id a field naming a removed record takes over.
function firstSurvivor(context, source, documents)
{
    const rows = documents.get(source.file) ?? readDocument(context, source.file);
    return rows?.[0]?.[source.idKey];
}

function scrubFile(context, reference, ids, documents)
{
    const document = documents.get(reference.file) ?? readDocument(context, reference.file);
    if (document === null)
    {
        return [];
    }
    documents.set(reference.file, document);
    if (isCsvDocument(document))
    {
        return CsvScrubbers[reference.action](document, ids, reference) ?? [];
    }
    const scrub = RemovalScrubbers[reference.action];
    const survivor = reference.from
        ? firstSurvivor(context, reference.from, documents)
        : undefined;
    const dropped = nodesAt(document, pathSegments(reference.at))
        .flatMap((node) => scrub(node, ids, { ...reference, survivor }) ?? []);
    return dropped;
}

function dropListedFiles(context, kind, ids)
{
    for (const pattern of kind.removeFiles ?? [])
    {
        for (const id of ids)
        {
            const file = FillTemplate(pattern, { id });
            const target = AssertWritable(context.roots, SourceFilePath(context, file));
            if (existsSync(target))
            {
                rmSync(target);
            }
        }
    }
}

function minimumProblem(context, kindName, kind, documents)
{
    const { minimum } = kind;
    if (!minimum)
    {
        return null;
    }
    const document = documents.get(minimum.file) ?? readDocument(context, minimum.file);
    const wanted = minimum.valueFrom
        ? valueFromFile(context, minimum.valueFrom)
        : null;
    const hasWanted = (row) => wanted === null || row[minimum.listField]?.includes(wanted);
    const authored = (context.payload[minimum.alsoCountsFrom] ?? []).filter(hasWanted);
    return document.filter(hasWanted).length + authored.length < minimum.count
        ? OverlayError(OverlayMessageKeys.tooFewRemain, {
            count: minimum.count,
            kind: kindName,
        })
        : null;
}

function valueFromFile(context, source)
{
    const text = readFileSync(join(context.root, ...source.file.split(pathSeparator)), encoding);
    const step = (node, key) => node?.[key];
    return source.path.split(removal.pathJoiner).reduce(step, JSON.parse(text));
}

// The removed ids per kind: removedRecords, plus a kind's own snapshot field (removedCardIds).
function removedByKind(context)
{
    const fromFields = Object.entries(context.config.removals)
        .filter(([, kind]) => kind.idsField && context.payload[kind.idsField]?.length)
        .map(([kindName, kind]) => [kindName, context.payload[kind.idsField]]);
    return {
        ...Object.fromEntries(fromFields),
        ...(context.payload.removedRecords ?? {}),
    };
}

// The ids a drop hands on, per kind: a field of each dropped row, or every value of a key found
// anywhere inside it, less the ones another file still holds.
function collectEmitted(place, dropped)
{
    return (place.emits ?? []).map((spec) => ({
        spec,
        values: dropped.flatMap((row) => spec.deepField
            ? deepValues(row, spec)
            : [row?.[spec.field]]).filter(Boolean),
    }));
}

// Run once the whole kind is scrubbed, so what a removed record held no longer counts as held.
function settleEmitted(context, candidates, documents)
{
    const emitted = {};
    for (const { spec, values } of candidates)
    {
        const files = [spec.unlessHeldIn ?? []].flat();
        const stillHeld = (id) => files.some((file) => holdsString(
            documentIn(context, file, documents),
            new Set([id]),
        ));
        const kept = values.filter((id) => !stillHeld(id));
        emitted[spec.kind] = [...(emitted[spec.kind] ?? []), ...kept];
    }
    return emitted;
}

function documentIn(context, file, documents)
{
    return documents.get(file) ?? readDocument(context, file);
}

function deepValues(value, spec)
{
    if (Array.isArray(value))
    {
        return value.flatMap((item) => deepValues(item, spec));
    }
    if (value === null || typeof value !== OverlayWords.types.object)
    {
        return [];
    }
    const sibling = Object.entries(spec.where ?? {}).every(([key, held]) => value[key] === held);
    const own = sibling && spec.deepField in value
        ? [value[spec.deepField]]
        : [];
    return [...own, ...Object.values(value).flatMap((inner) => deepValues(inner, spec))];
}

// Drops one kind's rows and scrubs its references; returns the ids the scrub dropped that name
// another kind (an encounter that lost its enemy), by kind.
function removeKind(context, kindName, ids, documents)
{
    const kind = context.config.removals[kindName];
    if (!kind)
    {
        throw OverlayError(OverlayMessageKeys.unknownRemovalKind, { kind: kindName });
    }
    const candidates = [];
    const places = [
        ...kind.files.map((file) => ({
            ...file,
            file: file.path,
            at: removal.rootPath,
            action: removal.dropRowsAction,
            field: file.idKey,
        })),
        ...kind.references.filter((place) => !place.renameOnly),
    ];
    for (const place of places)
    {
        const dropped = scrubFile(context, place, ids, documents);
        candidates.push(...collectEmitted(place, dropped));
    }
    dropListedFiles(context, kind, ids);
    return settleEmitted(context, candidates, documents);
}

/**
 * Applies the project's removed records to the overlay copy.
 * @param {object} context The assembly context.
 * @returns {void}
 */
export function ApplyRemovals(context)
{
    const removed = removedByKind(context);
    const documents = new Map();
    const problems = [];
    const queue = Object.entries(removed);
    while (queue.length)
    {
        const [kindName, idList] = queue.shift();
        const emitted = removeKind(context, kindName, new Set(idList), documents);
        queue.push(...Object.entries(emitted).filter(([, found]) => found.length));
    }
    for (const [kindName, kind] of Object.entries(context.config.removals))
    {
        const problem = removed[kindName] && minimumProblem(context, kindName, kind, documents);
        if (problem)
        {
            problems.push(problem);
        }
    }
    if (problems.length)
    {
        throw problems[0];
    }
    for (const [file, document] of documents)
    {
        WriteOverlayFile(context, file, documentText(document));
    }
}

function renameRows(node, change, place)
{
    const rows = Array.isArray(node)
        ? node
        : [];
    for (const row of rows.filter((candidate) => candidate?.[place.field] === change.from))
    {
        row[place.field] = change.to;
    }
}

// Each action renames the id a removal action would drop; the same places hold a record's id.
const RenameActions = Object.freeze({
    dropCsvRows(document, change, place)
    {
        RenameCsvCells(document, change, place);
    },
    dropKeys(node, change)
    {
        if (node && change.from in node)
        {
            node[change.to] = node[change.from];
            delete node[change.from];
        }
    },
    pruneIds(node, change)
    {
        if (Array.isArray(node))
        {
            node.forEach((value, index) =>
            {
                node[index] = value === change.from
                    ? change.to
                    : value;
            });
        }
    },
    reassignField(node, change, place)
    {
        if (node?.[place.field] === change.from)
        {
            node[place.field] = change.to;
        }
    },
    dropRows(node, change, place)
    {
        renameRows(node, change, place);
    },
    reassignRows(node, change, place)
    {
        renameRows(node, change, place);
    },
});

/**
 * Renames a record id everywhere the registry's removals list it, so the copy's references follow.
 * @param {object} context The assembly context.
 * @param {string} kindName The record kind (a key of the registry's removals).
 * @param {{ from: string, to: string }} change The old and new id.
 * @returns {void}
 */
export function RenameRecordId(context, kindName, change)
{
    const kind = context.config.removals[kindName];
    const places = [
        ...kind.files.map((file) => ({
            file: file.path,
            at: removal.rootPath,
            action: removal.dropRowsAction,
            field: file.idKey,
        })),
        ...kind.references,
    ].filter((place) => RenameActions[place.action]);
    const documents = new Map();
    for (const place of places)
    {
        const document = documents.get(place.file) ?? readDocument(context, place.file);
        if (document === null)
        {
            continue;
        }
        documents.set(place.file, document);
        for (const node of nodesAt(document, pathSegments(place.at)))
        {
            RenameActions[place.action](node, change, place);
        }
    }
    for (const [file, document] of documents)
    {
        WriteOverlayFile(context, file, documentText(document));
    }
}
