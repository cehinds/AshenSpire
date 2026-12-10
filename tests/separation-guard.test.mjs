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
    RegisterBaseline,
    ResolveAllowRaise,
} from '../tools/separation-guard.mjs';

const TEMP_PREFIX = 'separation-guard-';
const FAKE_ID = 'zzFakeWidgetId';
const FAKE_PACKAGE_FILE = 'pkg/widgets.json';
const STUDIO_FILE = 'studio/panel.js';
const ADAPTER_FILE = 'studio/adapter.js';
const ENGINE_FILE = 'core/kernel.js';
const GENERATED_FILE = 'studio/generated/mirror.js';
const GENERATED_GLOB = 'studio/generated/**';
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
const HIGH_BASELINE = 5;
const CLEAN_SOURCE = 'export const name = \'plain\';\nimport { a } from \'./a.js\';\n';
const NAMED_ID = 'zzNamedClassId';
const NAMED_FILE = 'core/named.js';
const NAMED_SOURCE = `export const cls = '${NAMED_ID}';\n`;
const RULES_FILE = 'rules/turn.js';
const RULES_SOURCE = [
    'import { cards } from \'../game/cards.js\';',
    'import { rng } from \'../rules/rng.js\';',
    'import { power } from \'../data/power.js\';',
    '',
].join('\n');
const RULES_IMPORT_ROOTS = [
    'game/',
    'data/',
];
const RULES_IMPORT_HITS = 2;
const SRC_ENGINE_ROOT = 'src/engine';
const SRC_MODEL_ROOT = 'src/model';
const CLASS_ID_COUNT = 5;
const ALLOW_RAISE_FLAG = '--allow-raise';
const CI_ENV = { CI: 'true' };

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
            {
                id: 'rules',
                roots: ['rules'],
                extensions: ['.js'],
                skip: [],
                importRoots: RULES_IMPORT_ROOTS,
            },
        ],
        forbiddenKinds: { names: [KIND_NAME] },
        forbiddenIds: {
            minLength: real.forbiddenIds.minLength,
            ignore: [],
            names: [NAMED_ID],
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
        writeAt(root, NAMED_FILE, NAMED_SOURCE);
        writeAt(root, RULES_FILE, RULES_SOURCE);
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
        assert.deepEqual(own, { grown: [] });
    });
});

test('a baseline above the hits passes: a drop never fails', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        const high = { files: { [ENGINE_FILE]: { id: HIGH_BASELINE } } };
        const { grown } = CompareToBaseline({ [ENGINE_FILE]: measured[ENGINE_FILE] }, high);
        assert.deepEqual(grown, []);
    });
});

test('deleting an id from the game package, a content-only change, does not fail', () =>
{
    withPlantedTree((root) =>
    {
        const before = MeasureHits(plantedConfig(), root);
        writeAt(root, FAKE_PACKAGE_FILE, JSON.stringify([]));
        const after = MeasureHits(plantedConfig(), root);
        assert.equal(after[ENGINE_FILE], undefined);
        assert.deepEqual(CompareToBaseline(after, { files: before }), { grown: [] });
    });
});

test('register lowers hits and drops clean files but never raises or adds', () =>
{
    const baseline = {
        files: {
            [STUDIO_FILE]: {
                word: HIGH_BASELINE,
                id: 1,
            },
            [ENGINE_FILE]: { id: 1 },
        },
    };
    const measured = {
        [STUDIO_FILE]: {
            word: 1,
            id: HIGH_BASELINE,
        },
        [CLEAN_FILE]: { kind: 1 },
    };
    const refused = RegisterBaseline(baseline, measured, false);
    assert.deepEqual(refused.files, {
        [STUDIO_FILE]: {
            word: 1,
            id: 1,
        },
    });
    assert.equal(refused.refused.length, 2);
});

test('register raises and adds only with the allow-raise flag', () =>
{
    const measured = {
        [STUDIO_FILE]: { id: HIGH_BASELINE },
        [CLEAN_FILE]: { kind: 1 },
    };
    const raised = RegisterBaseline({ files: {} }, measured, true);
    assert.deepEqual(raised.files, measured);
    assert.deepEqual(raised.refused, []);
});

test('a generated file that names the game is ignored when its path is excluded', () =>
{
    withPlantedTree((root) =>
    {
        writeAt(root, GENERATED_FILE, PLANTED_STUDIO);
        const config = {
            ...plantedConfig(),
            exclude: { paths: [GENERATED_GLOB] },
        };
        const measured = MeasureHits(config, root);
        assert.equal(measured[GENERATED_FILE], undefined);
        assert.ok(measured[STUDIO_FILE]);
        assert.ok(MeasureHits(plantedConfig(), root)[GENERATED_FILE]);
    });
});

test('an id listed by name in the rules is counted like a game-package id', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        assert.deepEqual(measured[NAMED_FILE], { id: 1 });
        assert.ok(CollectIds(plantedConfig(), root).includes(NAMED_ID));
    });
});

test('a scope with its own import roots counts only imports into those roots', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        assert.deepEqual(measured[RULES_FILE], { import: RULES_IMPORT_HITS });
    });
});

test('the real rules name the five class ids and scan the src engine and model', () =>
{
    const config = LoadConfig();
    const scopeRoots = config.scopes.flatMap((scope) => scope.roots);
    assert.ok(scopeRoots.includes(SRC_ENGINE_ROOT));
    assert.ok(scopeRoots.includes(SRC_MODEL_ROOT));
    assert.equal(config.forbiddenIds.names.length, CLASS_ID_COUNT);
});

test('allow-raise is refused in CI and honoured on a desk', () =>
{
    const argv = [ALLOW_RAISE_FLAG];
    assert.deepEqual(ResolveAllowRaise(argv, CI_ENV), {
        allowRaise: false,
        refused: true,
    });
    assert.deepEqual(ResolveAllowRaise(argv, {}), {
        allowRaise: true,
        refused: false,
    });
    assert.deepEqual(ResolveAllowRaise([], CI_ENV), {
        allowRaise: false,
        refused: false,
    });
});
