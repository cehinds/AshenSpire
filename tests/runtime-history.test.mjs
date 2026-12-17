// The game-config build keeps runtime-history.json: moved hashes are appended, and a feature's
// saved model may change only with a raised modelVersion. All cases run on in-memory copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';
import {
    AdvanceRuntimeHistory,
    FeatureModelRecords,
    ParseBuildJSON,
    ParseRuntimeHistory,
    RUNTIME_HISTORY_PATH,
    RuntimeHistoryJSON,
    RuntimeHistoryModule,
    RuntimeHistoryProblems,
} from '../tools/lib/runtimeHistory.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SOURCE_DIR = `${ROOT}games/ashenspire/content`;
const LOCK_PATH = 'games/ashenspire/game.lock.json';
const OLD_RUNTIME = `sha256:${'a'.repeat(64)}`;
const NEW_RUNTIME = `sha256:${'b'.repeat(64)}`;
const MERGED_AWAY_RUNTIME = `sha256:${'c'.repeat(64)}`;
const FEATURE_ID = 'ward';
const CHANGED_MINIMUM = 1;
const REWORDED_LABEL = 'layer';
const MOVED_STATUS_ID = 'wardLayer';

function featureCatalog()
{
    return structuredClone(LoadFeatureCatalog(SOURCE_DIR).catalog);
}

function recordedHistory(catalog, hostRuntime)
{
    return {
        ...ParseRuntimeHistory(null, catalog),
        hostRuntimes: [
            {
                hash: hostRuntime,
                note: 'test host',
            },
        ],
        featureModels: FeatureModelRecords(catalog),
    };
}

function changeWardModel(catalog)
{
    catalog.features[FEATURE_ID].model.stacks.minimum = CHANGED_MINIMUM;
    return catalog;
}

function hashes(list)
{
    return list.map(entry => entry.hash);
}

test('the build appends a moved runtime hash once and stays idempotent', () =>
{
    const catalog = featureCatalog();
    const inputs = {
        history: recordedHistory(catalog, OLD_RUNTIME),
        lockRuntimes: [OLD_RUNTIME],
        currentRuntime: NEW_RUNTIME,
        featureCatalog: catalog,
    };
    const advanced = AdvanceRuntimeHistory(inputs);
    assert.deepEqual(hashes(advanced.previousRuntimes), [OLD_RUNTIME]);
    assert.deepEqual(hashes(advanced.hostRuntimes), [OLD_RUNTIME, NEW_RUNTIME]);
    const again = AdvanceRuntimeHistory({
        ...inputs,
        history: advanced,
        lockRuntimes: [NEW_RUNTIME],
    });
    assert.equal(RuntimeHistoryJSON(again), RuntimeHistoryJSON(advanced));
    assert.deepEqual(RuntimeHistoryProblems({ ...inputs, history: again }), []);
});

test('every runtime the game hosted keeps its saves when a merge kept the other lock', () =>
{
    const catalog = featureCatalog();
    const history = recordedHistory(catalog, OLD_RUNTIME);
    history.hostRuntimes.push({
        hash: MERGED_AWAY_RUNTIME,
        note: 'the other branch',
    });
    const advanced = AdvanceRuntimeHistory({
        history,
        lockRuntimes: [NEW_RUNTIME],
        currentRuntime: NEW_RUNTIME,
        featureCatalog: catalog,
    });
    assert.deepEqual(hashes(advanced.previousRuntimes), [
        OLD_RUNTIME,
        MERGED_AWAY_RUNTIME,
    ]);
    assert.ok(!hashes(advanced.previousRuntimes).includes(NEW_RUNTIME));
});

test('a lock or history left with conflict markers fails with the features.json words', () =>
{
    const catalog = featureCatalog();
    const conflicted = `{\n<<<<<<< HEAD\n  "a": 1\n=======\n  "a": 2\n>>>>>>> other\n}\n`;
    const template = catalog.parent.problems.unreadableBuildFile;
    const leadingWords = template.slice(template.indexOf('resolve'), template.indexOf(','));
    assert.throws(() =>
    {
        return ParseRuntimeHistory(conflicted, catalog);
    }, error => error.message.startsWith(RUNTIME_HISTORY_PATH)
        && error.message.includes(leadingWords));
    assert.throws(() =>
    {
        return ParseBuildJSON(conflicted, LOCK_PATH, catalog);
    }, error => error.message.startsWith(LOCK_PATH));
});

test('check fails on a history that lacks the current host or a feature model', () =>
{
    const catalog = featureCatalog();
    const history = recordedHistory(catalog, OLD_RUNTIME);
    const staleHost = RuntimeHistoryProblems({
        history,
        currentRuntime: NEW_RUNTIME,
        featureCatalog: catalog,
    });
    assert.ok(staleHost.some(line => /current runtime as a host/.test(line)));
    delete history.featureModels[FEATURE_ID];
    const staleModel = RuntimeHistoryProblems({
        history,
        currentRuntime: OLD_RUNTIME,
        featureCatalog: catalog,
    });
    assert.deepEqual(staleModel.length, 1);
    assert.match(staleModel[0], new RegExp(`saved model of ${FEATURE_ID}`));
});

test('check fails when a hosted runtime is not kept in previousRuntimes', () =>
{
    const catalog = featureCatalog();
    const history = recordedHistory(catalog, OLD_RUNTIME);
    history.hostRuntimes.push({
        hash: NEW_RUNTIME,
        note: 'current',
    });
    const problems = RuntimeHistoryProblems({
        history,
        currentRuntime: NEW_RUNTIME,
        featureCatalog: catalog,
    });
    assert.equal(problems.length, 1);
    assert.match(problems[0], new RegExp(`hosted ${OLD_RUNTIME}`));
});

test('missing saved-shape keys fail loudly instead of hashing field names only', () =>
{
    const catalog = featureCatalog();
    delete catalog.parent.runtimeHistory.savedShapeKeys;
    assert.throws(() =>
    {
        return FeatureModelRecords(catalog);
    }, /savedShapeKeys is missing or empty/);
});

test('a saved-model change without a modelVersion raise fails with the features.json words', () =>
{
    const catalog = featureCatalog();
    const history = recordedHistory(catalog, OLD_RUNTIME);
    const changed = changeWardModel(catalog);
    const expected = changed.parent.problems.modelChangedWithoutVersion
        .replace('{feature}', changed.features[FEATURE_ID].name);
    const build = () =>
    {
        return AdvanceRuntimeHistory({
            history,
            lockRuntimes: [OLD_RUNTIME],
            currentRuntime: NEW_RUNTIME,
            featureCatalog: changed,
        });
    };
    assert.throws(build, error => error.message === `${FEATURE_ID}: ${expected}`);
    const checked = RuntimeHistoryProblems({
        history,
        currentRuntime: OLD_RUNTIME,
        featureCatalog: changed,
    });
    assert.deepEqual(checked, [`${FEATURE_ID}: ${expected}`]);
});

test('a reworded label leaves the saved shape and passes without a raise', () =>
{
    const catalog = featureCatalog();
    const history = recordedHistory(catalog, OLD_RUNTIME);
    const reworded = structuredClone(catalog);
    reworded.features[FEATURE_ID].model.stacks.label = REWORDED_LABEL;
    const inputs = {
        history,
        currentRuntime: OLD_RUNTIME,
        featureCatalog: reworded,
    };
    assert.deepEqual(RuntimeHistoryProblems(inputs), []);
    const advanced = AdvanceRuntimeHistory({
        ...inputs,
        lockRuntimes: [OLD_RUNTIME],
    });
    assert.deepEqual(advanced.featureModels, history.featureModels);
});

test('a statusId change moves the saved path and fails without a modelVersion raise', () =>
{
    const catalog = featureCatalog();
    const history = recordedHistory(catalog, OLD_RUNTIME);
    const moved = structuredClone(catalog);
    moved.features[FEATURE_ID].statusId = MOVED_STATUS_ID;
    const build = () =>
    {
        return AdvanceRuntimeHistory({
            history,
            lockRuntimes: [OLD_RUNTIME],
            currentRuntime: OLD_RUNTIME,
            featureCatalog: moved,
        });
    };
    assert.throws(build, error => error.message.startsWith(`${FEATURE_ID}: `));
});

test('a raised modelVersion records the new saved-model hash', () =>
{
    const catalog = featureCatalog();
    const history = recordedHistory(catalog, OLD_RUNTIME);
    const changed = changeWardModel(catalog);
    const recordedVersion = history.featureModels[FEATURE_ID].modelVersion;
    changed.features[FEATURE_ID].modelVersion = recordedVersion + 1;
    const advanced = AdvanceRuntimeHistory({
        history,
        lockRuntimes: [OLD_RUNTIME],
        currentRuntime: OLD_RUNTIME,
        featureCatalog: changed,
    });
    const record = advanced.featureModels[FEATURE_ID];
    assert.equal(record.modelVersion, recordedVersion + 1);
    assert.equal(record.modelHash, FeatureModelRecords(changed)[FEATURE_ID].modelHash);
    assert.notEqual(record.modelHash, history.featureModels[FEATURE_ID].modelHash);
    const lowered = structuredClone(changed);
    lowered.features[FEATURE_ID].modelVersion = recordedVersion;
    assert.throws(() =>
    {
        return AdvanceRuntimeHistory({
            history: advanced,
            lockRuntimes: [OLD_RUNTIME],
            currentRuntime: OLD_RUNTIME,
            featureCatalog: lowered,
        });
    }, /only goes up/);
});

test('the stored history is in its one-entry-per-line form and the module mirrors it', () =>
{
    const text = readFileSync(`${ROOT}${RUNTIME_HISTORY_PATH}`, 'utf8');
    const history = ParseRuntimeHistory(text);
    assert.equal(RuntimeHistoryJSON(history), text);
    const lock = JSON.parse(readFileSync(`${ROOT}${LOCK_PATH}`, 'utf8'));
    const currentRuntime = lock.profiles.default.runtimeHash;
    const rebuilt = AdvanceRuntimeHistory({
        history,
        lockRuntimes: [currentRuntime],
        currentRuntime,
        featureCatalog: featureCatalog(),
    });
    assert.equal(RuntimeHistoryJSON(rebuilt), text, 'a build on a current tree changes no byte');
    const module = RuntimeHistoryModule(history);
    for (const entry of [...history.previousRuntimes, ...history.hostRuntimes])
    {
        assert.ok(module.includes(entry.hash), entry.hash);
    }
});
