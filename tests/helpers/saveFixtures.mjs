// tests/helpers/saveFixtures.mjs — the one reader of the run-save migration corpus.
// Every test gets a captured save's exact bytes here, never by opening the corpus itself.

import { readFileSync } from 'node:fs';

const CORPUS_URL = new URL('../fixtures/run-save-schema-versions.json', import.meta.url);
const TEXT_ENCODING = 'utf8';

export const SAVE_FIXTURE_KINDS = Object.freeze({
    fresh: 'versions',
    midRun: 'midRun',
});

let corpusCache = null;

function corpus()
{
    corpusCache ??= JSON.parse(readFileSync(CORPUS_URL, TEXT_ENCODING));
    return corpusCache;
}

function kindEntries(kind)
{
    const entries = corpus()[kind];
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

/** The schema versions captured for `kind`, in corpus order, as strings. */
export function SaveFixtureVersions(kind = SAVE_FIXTURE_KINDS.fresh)
{
    return Object.keys(kindEntries(kind));
}

/** The exact bytes the named schema's own saveRun wrote. */
export function SaveFixtureBytes(version, kind = SAVE_FIXTURE_KINDS.fresh)
{
    return fixtureEntry(version, kind).bytes;
}

/** The ref that wrote the named capture. */
export function SaveFixtureRef(version, kind = SAVE_FIXTURE_KINDS.fresh)
{
    return fixtureEntry(version, kind).ref;
}

/** Every capture of `kind` as { version, ref, bytes }, in corpus order. */
export function SaveFixtureEntries(kind = SAVE_FIXTURE_KINDS.fresh)
{
    return SaveFixtureVersions(kind).map((version) => ({
        version,
        ref: SaveFixtureRef(version, kind),
        bytes: SaveFixtureBytes(version, kind),
    }));
}
