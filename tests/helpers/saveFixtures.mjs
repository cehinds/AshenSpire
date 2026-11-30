// tests/helpers/saveFixtures.mjs — the one reader of the run-save migration corpus.
// Every test gets a captured save's exact bytes here, never by opening the corpus itself.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES_DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));
const INDEX_PATH = join(FIXTURES_DIR, 'run-save-schema-versions.json');
const TEXT_ENCODING = 'utf8';
const COMPACT_BYTES = 'compact';

export const SAVE_FIXTURE_KINDS = Object.freeze({
    fresh: 'versions',
    midRun: 'midRun',
});

let indexCache = null;
const bytesCache = new Map();

function corpusIndex()
{
    indexCache ??= JSON.parse(readFileSync(INDEX_PATH, TEXT_ENCODING));
    return indexCache;
}

function kindEntries(kind)
{
    const entries = corpusIndex()[kind];
    if (!entries)
    {
        throw new Error(`the save corpus has no "${kind}" captures`);
    }
    return entries;
}

function fixtureEntry(version, kind)
{
    const entry = kindEntries(kind)[String(version)];
    if (!entry)
    {
        throw new Error(`the save corpus has no "${kind}" capture of schema ${version}`);
    }
    return entry;
}

// The files are formatted for reading; saveRun wrote them compact, so compact rebuilds the bytes.
function rebuiltBytes(file)
{
    const format = corpusIndex().bytesFormat;
    if (format !== COMPACT_BYTES)
    {
        throw new Error(`this reader cannot rebuild save bytes of format "${format}"`);
    }
    const saveText = readFileSync(SaveFixturePath(file), TEXT_ENCODING);
    return JSON.stringify(JSON.parse(saveText));
}

/** The absolute path of a fixture file the index names. */
export function SaveFixturePath(file)
{
    return join(FIXTURES_DIR, file);
}

/** The schema versions captured for `kind`, in corpus order, as strings. */
export function SaveFixtureVersions(kind = SAVE_FIXTURE_KINDS.fresh)
{
    return Object.keys(kindEntries(kind));
}

/** The exact bytes the named schema's own saveRun wrote. */
export function SaveFixtureBytes(version, kind = SAVE_FIXTURE_KINDS.fresh)
{
    const { file } = fixtureEntry(version, kind);
    if (!bytesCache.has(file))
    {
        bytesCache.set(file, rebuiltBytes(file));
    }
    return bytesCache.get(file);
}

/** Every capture of `kind` as { version, ref, file, sha256, bytes }, in corpus order. */
export function SaveFixtureEntries(kind = SAVE_FIXTURE_KINDS.fresh)
{
    return SaveFixtureVersions(kind).map((version) =>
    {
        const {
            ref,
            file,
            sha256,
        } = fixtureEntry(version, kind);
        return {
            version,
            ref,
            file,
            sha256,
            bytes: SaveFixtureBytes(version, kind),
        };
    });
}
