// Builds the code index from tools/code-index.config.json: runs every source, gathers the places
// each lookup key sits in the code, and returns the sorted, repeatable document.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ResolveLine } from './resolveLine.js';
import { Tokenize } from './tokens.js';
import {
    CallsSource,
    ComparisonsSource,
    FeatureFilesSource,
    JsonRecordsSource,
    KindFilesSource,
    ListSource,
    SymbolSource,
    TableSource,
} from './sources.js';

const SOURCE_TYPES = Object.freeze({
    table: TableSource,
    list: ListSource,
    symbol: SymbolSource,
    calls: CallsSource,
    comparisons: ComparisonsSource,
    jsonRecords: JsonRecordsSource,
    featureFiles: FeatureFilesSource,
    kindFiles: KindFilesSource,
});

function compare(first, second)
{
    if (first === second)
    {
        return 0;
    }
    return first < second
        ? -1
        : 1;
}

function sorter(roles)
{
    return (first, second) => compare(roles.indexOf(first.role), roles.indexOf(second.role))
        || compare(first.file, second.file)
        || compare(JSON.stringify(first.anchor ?? ''), JSON.stringify(second.anchor ?? ''))
        || compare(first.symbol ?? '', second.symbol ?? '');
}

function withoutRepeats(locations)
{
    const seen = new Set();
    return locations.filter(location =>
    {
        const signature = JSON.stringify(location);
        if (seen.has(signature))
        {
            return false;
        }
        seen.add(signature);
        return true;
    });
}

function makeContext(root)
{
    const tokenCache = new Map();
    const keysByName = new Map();
    return {
        root,
        textOf(file)
        {
            return readFileSync(join(root, file), 'utf8');
        },
        tokensOf(file)
        {
            if (!tokenCache.has(file))
            {
                tokenCache.set(file, Tokenize(this.textOf(file)));
            }
            return tokenCache.get(file);
        },
        keysOf(names)
        {
            return [names].flat().flatMap((name) =>
            {
                if (!keysByName.has(name))
                {
                    throw new Error(`code-index: keysFrom names no earlier source: ${name}`);
                }
                return keysByName.get(name);
            });
        },
        remember(name, keys)
        {
            keysByName.set(name, keys);
        },
    };
}

function checkRoles(config, source)
{
    for (const role of [source.role, source.codeRole].filter(Boolean))
    {
        if (!config.roles.includes(role))
        {
            throw new Error(`code-index: unknown role ${role}`);
        }
    }
}

function placed(location, source, context)
{
    const { key, role, line, ...place } = location;
    const live = ResolveLine(context.textOf(place.file), place.anchor);
    if (live === null)
    {
        throw new Error(`code-index: the anchor of ${key} in ${place.file} does not resolve`);
    }
    return {
        index: source.index,
        key,
        place: {
            role: role ?? source.role,
            ...place,
        },
    };
}

function cleaned(place)
{
    return Object.fromEntries(Object.entries(place).filter(([, value]) => value !== undefined));
}

/** Runs the sources in order and returns the index document. */
export async function BuildIndex(config, root)
{
    const context = makeContext(root);
    const indexes = {};
    for (const source of config.sources)
    {
        checkRoles(config, source);
        const result = await SOURCE_TYPES[source.type](source, context, config);
        if (source.name)
        {
            context.remember(source.name, result.keys);
        }
        for (const entry of result.locations.map(location => placed(location, source, context)))
        {
            indexes[entry.index] ??= {};
            indexes[entry.index][entry.key] ??= [];
            indexes[entry.index][entry.key].push(cleaned(entry.place));
        }
    }
    return {
        $note: config.indexNote,
        indexes: finish(indexes, config.roles),
    };
}

function finish(indexes, roles)
{
    const sortedIndexes = {};
    for (const index of Object.keys(indexes).sort())
    {
        sortedIndexes[index] = {};
        for (const key of Object.keys(indexes[index]).sort())
        {
            sortedIndexes[index][key] = withoutRepeats(indexes[index][key].sort(sorter(roles)));
        }
    }
    return sortedIndexes;
}
