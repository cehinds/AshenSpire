// A derived-stat save is checked before it is written, and a failed rebuild is not reported ok.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cpSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import fixture from './fixtures/attribute-save-hardening.json' with { type: 'json' };
import {
    GetPathBundleMap,
    PATH_BUNDLE_KEYS,
} from '../src/model/pathRegistry.js';
import {
    RebuildReply,
    SaveAttributeStudioConfig,
} from '../tools/attribute-migrate.mjs';
import { ProblemSummary } from '../tools/score-studio/studio/attributeSaveProblems.js';
import { WithStatAdded } from '../tools/score-studio/studio/attributeStatEdit.js';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const studioPaths = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeStudio);
const featurePaths = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeFeatureSwitches);
const rulesPath = studioPaths.derivedStatRules;

function copyFile(root, relPath)
{
    const target = join(root, relPath);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(REPO_ROOT, relPath), target);
}

function withRoot(run)
{
    const root = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    [...Object.values(studioPaths), ...Object.values(featurePaths)].forEach(
        relPath => copyFile(root, relPath),
    );
    try
    {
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

function shippedTable(root)
{
    return JSON.parse(readFileSync(join(root, rulesPath), fixture.encoding));
}

function saveTable(root, derivedStatRules)
{
    return SaveAttributeStudioConfig(root, { derivedStatRules }, { rebuild: false });
}

test(fixture.titles.refused, () =>
{
    withRoot(root =>
    {
        const before = readFileSync(join(root, rulesPath), fixture.encoding);
        const table = shippedTable(root);
        table.rules[fixture.badRuleId][fixture.badRuleField] = fixture.badRuleValue;
        assert.throws(
            () => saveTable(root, table),
            new RegExp(`rules.${fixture.badRuleId}.${fixture.badRuleField}`),
        );
        assert.equal(readFileSync(join(root, rulesPath), fixture.encoding), before);
    });
});

test(fixture.titles.accepted, () =>
{
    withRoot(root =>
    {
        const table = WithStatAdded({
            table: shippedTable(root),
            fields: fixture.newStat,
        });
        const result = saveTable(root, table);
        assert.deepEqual(result.written, [rulesPath]);
        assert.ok(shippedTable(root).rules[fixture.newStat.id]);
    });
});

test(fixture.titles.failedRebuild, () =>
{
    const reply = RebuildReply({
        written: [rulesPath],
        rebuilt: [],
        errors: [fixture.rebuildError],
    });
    assert.equal(reply.ok, false);
    assert.deepEqual(reply.written, [rulesPath]);
    assert.ok(reply.error.includes(fixture.rebuildError.step));
    assert.ok(reply.error.includes(fixture.rebuildError.message));
});

test(fixture.titles.goodRebuild, () =>
{
    const reply = RebuildReply({
        written: [rulesPath],
        rebuilt: [fixture.rebuildError.step],
        errors: [],
    });
    assert.equal(reply.ok, true);
});

test(fixture.titles.summary, () =>
{
    assert.equal(ProblemSummary(fixture.summary.problems), fixture.summary.expected);
});
