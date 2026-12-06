// One function per kind of source in tools/code-index.config.json. Each takes the source row and a
// context { root, tokensOf, keysOf } and gives { keys, locations }: the lookup keys it knows and
// where each sits ({ key, file, line, symbol, anchor }). The line is for the build's own check;
// the index keeps the anchor, which resolveLine.js turns back into a line from the live text.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
    CallStrings,
    ComparedStrings,
    EnclosingSymbol,
    FindDeclaration,
    ListStrings,
    RecordIds,
    PropertyLine,
    TableKeys,
} from './scanSource.js';
import { AnchorModes } from './resolveLine.js';

const NOT_FOUND = -1;
const FIRST_LINE = 1;
const SOURCE_EXTENSION = '.js';
const KIND_INDEX_FILE = 'index.json';
const JSON_EXTENSION = '.json';
const POSIX_SEPARATOR = '/';

function fail(message)
{
    throw new Error(`code-index: ${message}`);
}

function locationFor(key, file, line, symbol, anchor)
{
    return {
        key,
        file,
        line,
        symbol,
        anchor,
    };
}

function symbolAnchor(name)
{
    return {
        mode: AnchorModes.symbol,
        name,
    };
}

function declarationOf(context, file, name)
{
    const tokens = context.tokensOf(file);
    const at = FindDeclaration(tokens, name);
    if (at === NOT_FOUND)
    {
        fail(`${file} does not declare ${name}`);
    }
    return {
        tokens,
        at,
    };
}

async function exportedValue(context, file, name)
{
    const module = await import(pathToFileURL(join(context.root, file)).href);
    if (!(name in module))
    {
        fail(`${file} does not export ${name}`);
    }
    return module[name];
}

function sameSet(first, second)
{
    return first.length === second.length && first.every(item => second.includes(item));
}

/** A table export: its keys come from the real module, their lines from the source. */
export async function TableSource(source, context)
{
    const real = Object.keys(await exportedValue(context, source.file, source.export));
    const { tokens, at } = declarationOf(context, source.file, source.export);
    const scanned = TableKeys(tokens, at);
    if (!sameSet(real, scanned.map(entry => entry.name)))
    {
        fail(`${source.file} ${source.export}: the scan and the module disagree on the keys`);
    }
    return {
        keys: real,
        locations: scanned.map(entry => locationFor(
            entry.name,
            source.file,
            entry.line,
            `${source.export}.${entry.name}`,
            {
                mode: AnchorModes.tableKey,
                name: source.export,
                key: entry.name,
            },
        )),
    };
}

/** A list export: its values come from the real module, the lines of its written strings. */
export async function ListSource(source, context)
{
    const real = await exportedValue(context, source.file, source.export);
    const { tokens, at } = declarationOf(context, source.file, source.export);
    const written = ListStrings(tokens, at);
    const unknown = written.find(entry => !real.includes(entry.name));
    if (unknown)
    {
        fail(`${source.file} ${source.export}: the scan found ${unknown.name}, the module did not`);
    }
    return {
        keys: [...real],
        locations: written.map(entry => locationFor(
            entry.name,
            source.file,
            entry.line,
            source.export,
            {
                mode: AnchorModes.listString,
                name: source.export,
                key: entry.name,
            },
        )),
    };
}

/** One function applied to every key of another source (or to the keys listed). */
export function SymbolSource(source, context)
{
    const { tokens, at } = declarationOf(context, source.file, source.symbol);
    const line = tokens[at].line;
    const keys = source.keys ?? context.keysOf(source.keysFrom);
    return {
        keys: [],
        locations: keys.map(key => locationFor(
            key,
            source.file,
            line,
            source.symbol,
            symbolAnchor(source.symbol),
        )),
    };
}

function sourceFilesUnder(root, folder)
{
    const found = [];
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true }))
    {
        const path = `${folder}${POSIX_SEPARATOR}${entry.name}`;
        if (entry.isDirectory())
        {
            found.push(...sourceFilesUnder(root, path));
        }
        else if (entry.name.endsWith(SOURCE_EXTENSION))
        {
            found.push(path);
        }
    }
    return found.sort();
}

function sitesIn(source, context, scan, anchorFor)
{
    const wanted = new Set(context.keysOf(source.keysFrom));
    const locations = [];
    for (const folder of source.folders)
    {
        for (const file of sourceFilesUnder(context.root, folder))
        {
            const tokens = context.tokensOf(file);
            scan(tokens)
                .filter(site => wanted.has(site.name))
                .forEach((site) =>
                {
                    const symbol = EnclosingSymbol(tokens, site.at);
                    locations.push(locationFor(
                        site.name,
                        file,
                        site.line,
                        symbol,
                        anchorFor(symbol, site.name),
                    ));
                });
        }
    }
    return {
        keys: [],
        locations,
    };
}

/** Where a function in the list is called with an event name as its first string argument. */
export function CallsSource(source, context)
{
    return sitesIn(
        source,
        context,
        tokens => CallStrings(tokens, source.functions),
        (symbol, key) => (
            {
                mode: AnchorModes.call,
                name: symbol,
                key,
                via: source.functions,
            }
        ),
    );
}

/** Where a value in the subjects list is compared to an event name, or a case names one. */
export function ComparisonsSource(source, context)
{
    return sitesIn(
        source,
        context,
        tokens => ComparedStrings(tokens, source.subjects),
        (symbol, key) => (
            {
                mode: AnchorModes.compare,
                name: symbol,
                key,
                via: source.subjects,
            }
        ),
    );
}

/** The records of a JSON file: the line each record's id is written on. */
export function JsonRecordsSource(source, context)
{
    const records = RecordIds(context.tokensOf(source.file), source.listKey, source.idField);
    return {
        keys: records.map(record => record.name),
        locations: records.map(record => locationFor(
            record.name,
            source.file,
            record.line,
            undefined,
            {
                mode: AnchorModes.record,
                name: source.listKey,
                key: record.name,
                idField: source.idField,
            },
        )),
    };
}

/** Each kind file of the game's registry: its first line. */
export function KindFilesSource(source, context, config)
{
    const folder = config.kindsFolder;
    const listed = JSON.parse(readFileSync(join(context.root, folder, KIND_INDEX_FILE), 'utf8'));
    return {
        keys: listed.kinds,
        locations: listed.kinds.map(id => locationFor(
            id,
            relative(context.root, join(context.root, folder, `${id}.json`))
                .split('\\')
                .join(POSIX_SEPARATOR),
            FIRST_LINE,
            undefined,
        )),
    };
}

function jsonFilesUnder(root, folder)
{
    const found = [];
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true }))
    {
        const path = `${folder}${POSIX_SEPARATOR}${entry.name}`;
        if (entry.isDirectory())
        {
            found.push(...jsonFilesUnder(root, path));
        }
        else if (entry.name.endsWith(JSON_EXTENSION))
        {
            found.push(path);
        }
    }
    return found.sort();
}

// A named function or constant; a symbol that is a key or a local shows at its first use.
function symbolLine(context, code)
{
    const tokens = context.tokensOf(code.file);
    const at = FindDeclaration(tokens, code.symbol);
    const found = at === NOT_FOUND
        ? tokens.find(token => token.value === code.symbol)
        : tokens[at];
    if (!found)
    {
        fail(`${code.file} does not name ${code.symbol}`);
    }
    return found.line;
}

function featureLocations(source, context, file, feature)
{
    const key = feature[source.keyField];
    const tokens = context.tokensOf(file);
    const locations = [
        locationFor(
            key,
            file,
            PropertyLine(tokens, source.idField) ?? FIRST_LINE,
            undefined,
            {
                mode: AnchorModes.property,
                name: source.idField,
            },
        ),
    ];
    const code = feature[source.codeField];
    if (code)
    {
        locations.push({
            ...locationFor(
                key,
                code.file,
                symbolLine(context, code),
                code.symbol,
                symbolAnchor(code.symbol),
            ),
            role: source.codeRole,
        });
    }
    return locations;
}

/**
 * The feature files of a folder that name a key (a status id): where the feature is defined, and
 * the code its codeField names. Files that are not one feature are skipped.
 */
export function FeatureFilesSource(source, context)
{
    const keys = [];
    const locations = [];
    for (const file of jsonFilesUnder(context.root, source.folder))
    {
        const feature = JSON.parse(readFileSync(join(context.root, file), 'utf8'));
        if (!feature?.[source.keyField])
        {
            continue;
        }
        keys.push(feature[source.keyField]);
        locations.push(...featureLocations(source, context, file, feature));
    }
    return {
        keys,
        locations,
    };
}
