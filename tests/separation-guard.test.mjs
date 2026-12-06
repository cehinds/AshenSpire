// Separation guard: Studio code and engine core may not name the game package or import it.
// Planted violations live in a temp tree with a made-up game package; no real ids appear here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
    CollectIds,
    CompareToBaseline,
    LoadBaseline,
    LoadConfig,
    MeasureHits,
} from '../tools/separation-guard.mjs';

const REFRESH_COMMAND = 'npm run separation:register';
const TEMP_PREFIX = 'separation-guard-';
const FAKE_ID = 'zzFakeWidgetId';
const FAKE_PACKAGE_FILE = 'pkg/widgets.json';
const STUDIO_FILE = 'studio/panel.js';
const ADAPTER_FILE = 'studio/adapter.js';
const ENGINE_FILE = 'core/kernel.js';
const CLEAN_FILE = 'studio/clean.js';
const GAME_WORD = ['ashen', 'spire'].join('');
const KIND_NAME = 'zzFakeKind';
const PLANTED_STUDIO = [
    `const key = '${GAME_WORD}-panel';`,
    `const kind = data.${KIND_NAME};`,
    `const card = '${FAKE_ID}';`,
    'import { power } from \'../game/power.js\';',
    '',
].join('\n');
const PLANTED_ENGINE = `export const id = "${FAKE_ID}";\n`;
const CLEAN_SOURCE = 'export const name = \'plain\';\nimport { a } from \'./a.js\';\n';

function plantedConfig()
{
    const real = LoadConfig();
    return {
        ...real,
        scopes: [
            {
                id: 'studio',
                roots: ['studio'],
                extensions: ['.js'],
                skip: [],
            },
            {
                id: 'engine',
                roots: ['core'],
                extensions: ['.js'],
                skip: [],
            },
        ],
        forbiddenKinds: { names: [KIND_NAME] },
        forbiddenIds: {
            minLength: real.forbiddenIds.minLength,
            ignore: [],
            sources: [
                {
                    file: FAKE_PACKAGE_FILE,
                    idKey: 'id',
                },
            ],
        },
        forbiddenImports: {
            roots: ['game/'],
            allowedAdapters: [ADAPTER_FILE],
        },
    };
}

function writeAt(root, path, text)
{
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
}

function withPlantedTree(run)
{
    const root = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    try
    {
        writeAt(root, FAKE_PACKAGE_FILE, JSON.stringify([{ id: FAKE_ID }]));
        writeAt(root, STUDIO_FILE, PLANTED_STUDIO);
        writeAt(root, ADAPTER_FILE, PLANTED_STUDIO);
        writeAt(root, ENGINE_FILE, PLANTED_ENGINE);
        writeAt(root, CLEAN_FILE, CLEAN_SOURCE);
        run(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

test('today\'s tree has no hit beyond the baseline', () =>
{
    const config = LoadConfig();
    const { grown } = CompareToBaseline(MeasureHits(config), LoadBaseline(config));
    assert.deepEqual(grown, [], 'a new reference to the game package: read it from data instead');
});

test('the baseline only shrinks: no entry above today\'s hits', () =>
{
    const config = LoadConfig();
    const { shrunk } = CompareToBaseline(MeasureHits(config), LoadBaseline(config));
    assert.deepEqual(shrunk, [], `lower these entries, or run: ${REFRESH_COMMAND}`);
});

test('the game ids come from the game package and are not empty', () =>
{
    assert.ok(CollectIds(LoadConfig()).length > 0);
});

test('a word, a kind, an id and an import in Studio code are each counted', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        assert.deepEqual(measured[STUDIO_FILE], {
            word: 1,
            kind: 1,
            id: 1,
            import: 1,
        });
    });
});

test('an id in engine core is counted', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        assert.deepEqual(measured[ENGINE_FILE], { id: 1 });
    });
});

test('an allowed adapter may import the game, a clean file has no hit', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        assert.equal(measured[ADAPTER_FILE].import, undefined);
        assert.equal(measured[CLEAN_FILE], undefined);
    });
});

test('planted hits fail against an empty baseline and pass against their own', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        const empty = CompareToBaseline(measured, { files: {} });
        assert.ok(empty.grown.length > 0);
        const own = CompareToBaseline(measured, { files: measured });
        assert.deepEqual(own, {
            grown: [],
            shrunk: [],
        });
    });
});

test('a baseline above the hits asks to shrink', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        const high = { files: { [ENGINE_FILE]: { id: 5 } } };
        const { shrunk } = CompareToBaseline({ [ENGINE_FILE]: measured[ENGINE_FILE] }, high);
        assert.equal(shrunk.length, 1);
    });
});
