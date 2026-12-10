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
import plants from './fixtures/separation-guard-plants.json' with { type: 'json' };
import split from './fixtures/split-from-plants.json' with { type: 'json' };
import { WithPlantedFiles } from './helpers/planted-files.mjs';

const LINE_BREAK = '\n';
const TOKEN = /\{(\w+)\}/g;
const FILES = plants.files;
const GAME_WORD = plants.gameWordParts.join('');
const TOKENS = {
    word: GAME_WORD,
    kind: plants.kindName,
    id: plants.fakeId,
    named: plants.namedId,
};
const ENGINE_FILE = FILES.engine;
const STUDIO_FILE = FILES.studio;
const CLEAN_FILE = FILES.clean;
const HIGH_BASELINE = plants.highBaseline;

function fillTokens(text)
{
    return text.replace(TOKEN, (match, key) => TOKENS[key]);
}

function sourceOf(sourceKey)
{
    return fillTokens(plants.sources[sourceKey].join(LINE_BREAK));
}

function packageText()
{
    return JSON.stringify([{ [plants.idKey]: plants.fakeId }]);
}

function plantedConfig()
{
    const real = LoadConfig();
    return {
        ...real,
        scopes: plants.scopes,
        forbiddenKinds: { names: [plants.kindName] },
        forbiddenIds: {
            minLength: real.forbiddenIds.minLength,
            ignore: [],
            names: [plants.namedId],
            sources: [
                {
                    file: FILES.package,
                    idKey: plants.idKey,
                },
            ],
        },
        forbiddenImports: {
            roots: plants.importRoots,
            allowedAdapters: [FILES.adapter],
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
    const root = mkdtempSync(join(tmpdir(), plants.tempPrefix));
    try
    {
        writeAt(root, FILES.package, packageText());
        for (const [fileKey, sourceKey] of Object.entries(plants.plant))
        {
            writeAt(root, FILES[fileKey], sourceOf(sourceKey));
        }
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
        assert.equal(measured[FILES.adapter].import, undefined);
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
        writeAt(root, FILES.package, JSON.stringify([]));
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
        writeAt(root, FILES.generated, sourceOf(plants.plant.studio));
        const config = {
            ...plantedConfig(),
            exclude: { paths: [plants.generatedGlob] },
        };
        const measured = MeasureHits(config, root);
        assert.equal(measured[FILES.generated], undefined);
        assert.ok(measured[STUDIO_FILE]);
        assert.ok(MeasureHits(plantedConfig(), root)[FILES.generated]);
    });
});

test('an id listed by name in the rules is counted like a game-package id', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        assert.deepEqual(measured[FILES.named], { id: 1 });
        assert.ok(CollectIds(plantedConfig(), root).includes(plants.namedId));
    });
});

test('a scope with its own import roots counts only imports into those roots', () =>
{
    withPlantedTree((root) =>
    {
        const measured = MeasureHits(plantedConfig(), root);
        assert.deepEqual(measured[FILES.rules], { import: plants.rulesImportHits });
    });
});

test('the real rules name the five class ids and scan the src engine and model', () =>
{
    const config = LoadConfig();
    const scopeRoots = config.scopes.flatMap((scope) => scope.roots);
    plants.real.scopeRoots.forEach((scopeRoot) => assert.ok(scopeRoots.includes(scopeRoot)));
    assert.equal(config.forbiddenIds.names.length, plants.real.classIdCount);
});

test('allow-raise is refused in CI and honoured on a desk', () =>
{
    const argv = plants.allowRaise.argv;
    assert.deepEqual(ResolveAllowRaise(argv, plants.allowRaise.ciEnv), {
        allowRaise: false,
        refused: true,
    });
    assert.deepEqual(ResolveAllowRaise(argv, {}), {
        allowRaise: true,
        refused: false,
    });
    assert.deepEqual(ResolveAllowRaise([], plants.allowRaise.ciEnv), {
        allowRaise: false,
        refused: false,
    });
});

function measureSplitTree(sources)
{
    const filled = Object.entries(sources).map(([path, text]) => [path, fillTokens(text)]);
    const files = {
        [FILES.package]: packageText(),
        ...Object.fromEntries(filled),
    };
    const config = {
        ...plantedConfig(),
        splitFrom: split.splitFrom,
    };
    return WithPlantedFiles(split.tempPrefix, files, (root) => MeasureHits(config, root));
}

// Each case changes the planted file and says how many files then pass the baseline.
const SPLIT_BASELINE = { files: measureSplitTree(split.separation.before) };
for (const plantCase of split.separation.cases)
{
    test(plantCase.name, () =>
    {
        const { grown } = CompareToBaseline(measureSplitTree(plantCase.files), SPLIT_BASELINE);
        assert.equal(grown.length, plantCase.grown);
    });
}
