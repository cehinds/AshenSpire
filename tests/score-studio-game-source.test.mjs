// Score Studio finds the game's content only through the game seam (gameSource.js). These tests
// drive it with a fake fetch and a fake importer, so no real game file is read.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    GameContent,
    LoadGameContent,
    RegisterGameContent,
} from '../tools/score-studio/studio/gameSource.js';
import cases from './fixtures/game-source-cases.json' with { type: 'json' };

const PATHS = cases.paths;
const KINDS = cases.kinds;
const SETTINGS = { [cases.settingsKey]: PATHS.descriptor };

function buildFiles(kinds)
{
    return {
        [PATHS.descriptor]: { [cases.contentMapField]: PATHS.map },
        [PATHS.map]: { [cases.kindsField]: kinds },
        [PATHS.data]: cases.rows,
    };
}

function buildReaders(kinds)
{
    const files = buildFiles(kinds);
    const importedPaths = [];

    return {
        importedPaths,
        fetchJson: async (path) =>
        {
            if (!(path in files))
            {
                throw new Error(cases.errors.missingFile);
            }

            return files[path];
        },
        importModule: async (path) =>
        {
            importedPaths.push(path);

            return { [cases.exportName]: cases.rules };
        },
    };
}

async function loadQuietly(options)
{
    const originalWarn = console.warn;
    const warnings = [];
    console.warn = (message) => warnings.push(message);

    try
    {
        await LoadGameContent(options);
    }
    finally
    {
        console.warn = originalWarn;
    }

    return warnings;
}

test(cases.name.loadsKinds, async () =>
{
    const readers = buildReaders({
        [KINDS.rows]: PATHS.data,
        [KINDS.rules]: cases.moduleSpec,
    });

    await LoadGameContent({
        ...readers,
        settings: SETTINGS,
    });

    assert.deepEqual(
        GameContent(KINDS.rows),
        cases.rows,
    );
    assert.equal(
        GameContent(KINDS.rules),
        cases.rules,
    );
    assert.deepEqual(
        readers.importedPaths,
        [PATHS.module],
    );
});

test(cases.name.skipsBroken, async () =>
{
    const readers = buildReaders({
        [KINDS.broken]: PATHS.broken,
        [KINDS.good]: PATHS.data,
    });

    const warnings = await loadQuietly({
        ...readers,
        settings: SETTINGS,
    });

    assert.equal(
        GameContent(KINDS.broken),
        undefined,
    );
    assert.deepEqual(
        GameContent(KINDS.good),
        cases.rows,
    );
    assert.equal(
        warnings.length,
        1,
    );
});

test(cases.name.survivesNoDescriptor, async () =>
{
    await loadQuietly({
        fetchJson: async () =>
        {
            throw new Error(cases.errors.offline);
        },
        importModule: async () => ({}),
        settings: SETTINGS,
    });

    assert.equal(
        GameContent(KINDS.neverLoaded),
        undefined,
    );
});

test(cases.name.registers, () =>
{
    RegisterGameContent(
        KINDS.registered,
        cases.registered,
    );

    assert.equal(
        GameContent(KINDS.registered),
        cases.registered,
    );
});
