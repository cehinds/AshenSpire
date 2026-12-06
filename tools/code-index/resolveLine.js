// Finds the line an index anchor names in the current text of a file, so the index can store
// anchors (a symbol, a table key, a call in a function) that survive edits instead of line numbers.
import {
    CallStrings,
    ComparedStrings,
    EnclosingSymbol,
    FindDeclaration,
    ListStrings,
    PropertyLine,
    RecordIds,
    TableKeys,
} from './scanSource.js';
import { Tokenize } from './tokens.js';

const NOT_FOUND = -1;
const TOP_LINE = 1;

/** The anchor modes an index place may carry. */
export const AnchorModes = Object.freeze({
    symbol: 'symbol',
    tableKey: 'tableKey',
    listString: 'listString',
    call: 'call',
    compare: 'compare',
    record: 'record',
    property: 'property',
});

function symbolLine(tokens, anchor)
{
    const at = FindDeclaration(tokens, anchor.name);
    const found = at === NOT_FOUND
        ? tokens.find(token => token.value === anchor.name)
        : tokens[at];
    return found?.line ?? null;
}

function declaredEntries(tokens, anchor, read)
{
    const at = FindDeclaration(tokens, anchor.name);
    return at === NOT_FOUND
        ? []
        : read(tokens, at);
}

function entryLine(entries, key)
{
    return entries.find(entry => entry.name === key)?.line ?? null;
}

function siteLine(sites, tokens, anchor)
{
    const site = sites.find(candidate => candidate.name === anchor.key
        && EnclosingSymbol(tokens, candidate.at) === anchor.name);
    return site?.line ?? null;
}

const Resolvers = Object.freeze({
    [AnchorModes.symbol]: symbolLine,
    [AnchorModes.tableKey]: (tokens, anchor) => entryLine(
        declaredEntries(tokens, anchor, TableKeys),
        anchor.key,
    ),
    [AnchorModes.listString]: (tokens, anchor) => entryLine(
        declaredEntries(tokens, anchor, ListStrings),
        anchor.key,
    ),
    [AnchorModes.call]: (tokens, anchor) => siteLine(
        CallStrings(tokens, anchor.via),
        tokens,
        anchor,
    ),
    [AnchorModes.compare]: (tokens, anchor) => siteLine(
        ComparedStrings(tokens, anchor.via),
        tokens,
        anchor,
    ),
    [AnchorModes.record]: (tokens, anchor) => entryLine(
        RecordIds(tokens, anchor.name, anchor.idField),
        anchor.key,
    ),
    [AnchorModes.property]: (tokens, anchor) => PropertyLine(tokens, anchor.name) ?? null,
});

/**
 * The line (from 1) the anchor names in the text, or null when the text no longer holds it. A
 * place with no anchor is the top of its file.
 */
export function ResolveLine(text, anchor)
{
    if (!anchor)
    {
        return TOP_LINE;
    }
    return Resolvers[anchor.mode](Tokenize(text), anchor);
}
