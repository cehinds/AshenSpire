// Score Studio finds the game's content only through the game seam (gameSource.js). These tests
// drive it with a fake fetch and a fake importer, so no real game file is read.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    GameContent,
    LoadGameContent,
    RegisterGameContent,
} from '../tools/score-studio/studio/gameSource.js';

const DESCRIPTOR_PATH = 'fixture/active.json';
const MAP_PATH = 'fixture/contentMap.json';
const DATA_PATH = 'fixture/rows.json';
const MODULE_PATH = 'fixture/rules.js';
const BROKEN_PATH = 'fixture/missing.json';
const SETTINGS = { gameDescriptor: DESCRIPTOR_PATH };
const ROWS = [{ id: 'row-one' }];
const RULES = { limit: 3 };

function buildReaders(kinds)
{
    const files = {
        [DESCRIPTOR_PATH]: { studioContent: MAP_PATH },
        [MAP_PATH]: { kinds },
        [DATA_PATH]: ROWS,
    };
    const importedPaths = [];

    return {
        importedPaths,
        fetchJson: async (path) =>
        {
            if (!(path in files))
            {
                throw new Error(`no file ${path}`);
            }

            return files[path];
        },
        importModule: async (path) =>
        {
            importedPaths.push(path);

            return { namedRules: RULES };
        },
    };
}

test('LoadGameContent fetches JSON kinds and takes the named export of module kinds', async () =>
{
    const readers = buildReaders({
        fixtureRows: DATA_PATH,
        fixtureRules: `${MODULE_PATH}#namedRules`,
    });

    await LoadGameContent({
        ...readers,
        settings: SETTINGS,
    });

    assert.deepEqual(
        GameContent('fixtureRows'),
        ROWS,
    );
    assert.equal(
        GameContent('fixtureRules'),
        RULES,
    );
    assert.deepEqual(
        readers.importedPaths,
        [MODULE_PATH],
    );
});

test('LoadGameContent skips a kind that fails and still loads the others', async () =>
{
    const readers = buildReaders({
        fixtureBroken: BROKEN_PATH,
        fixtureGood: DATA_PATH,
    });
    const originalWarn = console.warn;
    const warnings = [];
    console.warn = (message) => warnings.push(message);

    try
    {
        await LoadGameContent({
            ...readers,
            settings: SETTINGS,
        });
    }
    finally
    {
        console.warn = originalWarn;
    }

    assert.equal(
        GameContent('fixtureBroken'),
        undefined,
    );
    assert.deepEqual(
        GameContent('fixtureGood'),
        ROWS,
    );
    assert.equal(
        warnings.length,
        1,
    );
});

test('LoadGameContent does not throw when the game descriptor cannot be read', async () =>
{
    const originalWarn = console.warn;
    console.warn = () => undefined;

    try
    {
        await LoadGameContent({
            fetchJson: async () =>
            {
                throw new Error('offline');
            },
            importModule: async () => ({}),
            settings: SETTINGS,
        });
    }
    finally
    {
        console.warn = originalWarn;
    }

    assert.equal(
        GameContent('neverLoaded'),
        undefined,
    );
});

test('GameContent returns what RegisterGameContent was given', () =>
{
    const registered = { id: 'registered-value' };

    RegisterGameContent('fixtureRegistered', registered);

    assert.equal(
        GameContent('fixtureRegistered'),
        registered,
    );
});
