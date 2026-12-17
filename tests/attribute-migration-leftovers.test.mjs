// The default 5->4 plan rewrites the retired attribute ids left in enemy weights, deck
// requirements, card grades, face-text labels, item rolls and element fields, and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-migration-leftovers.json' with { type: 'json' };
import { PlanAttributeMigration } from '../src/model/attributeMigration.js';
import { ReadMigrationFileSet } from '../tools/attribute-migrate.mjs';

const { names, modes, wildcard } = fixture;
const retired = new Set(fixture.retiredIds);

function collectNodes(node, path)
{
    if (node === undefined || node === null)
    {
        return [];
    }
    if (path.length === 0)
    {
        return [node];
    }
    const [head, ...rest] = path;
    return head === wildcard
        ? Object.values(node).flatMap(child => collectNodes(child, rest))
        : collectNodes(node[head], rest);
}

function matchesFilter(node, where)
{
    return !where || node[where.key] === where.value;
}

function readIds(node, check)
{
    if (!matchesFilter(node, check.where))
    {
        return [];
    }
    switch (check.mode)
    {
        case modes.keys:
            return Object.keys(node);
        case modes.field:
            return [node[check.field]].flat();
        case modes.fieldSuffix:
            return Object.entries(node)
                .filter(([field]) => check.suffixes.some(suffix => field.endsWith(suffix)))
                .flatMap(([, value]) => [value].flat());
        default:
            return Object.values(node).flat();
    }
}

function idsAt(files, check)
{
    const parsed = JSON.parse(files[check.file]);
    return collectNodes(parsed, check.path)
        .flatMap(node => readIds(node, check))
        .filter(Boolean);
}

const live = ReadMigrationFileSet();
const legacyFiles = Object.fromEntries(fixture.changedPaths
    .map(path => [path, JSON.stringify(fixture.legacyFiles[path])]));
const before = {
    ...live,
    ...legacyFiles,
};
const result = PlanAttributeMigration(before);

test(names.liveClean, () =>
{
    const plan = PlanAttributeMigration(live);
    assert.deepEqual(plan.changes.map(change => change.path), []);
    assert.deepEqual(plan.danglingLegacy, []);
});

test(names.changedFiles, () =>
{
    const changed = result.changes.map(change => change.path).sort();
    assert.deepEqual(changed, [...fixture.changedPaths].sort());
});

test(names.retiredFound, () =>
{
    for (const check of fixture.pathChecks)
    {
        const found = idsAt(before, check).filter(id => retired.has(id));
        assert.ok(found.length > 0, JSON.stringify(check));
    }
});

test(names.retiredGone, () =>
{
    for (const check of fixture.pathChecks)
    {
        const left = idsAt(result.nextFiles, check).filter(id => retired.has(id));
        assert.deepEqual(left, [], JSON.stringify(check));
    }
});

test(names.statusUses, () =>
{
    const changed = new Set(result.changes.map(change => change.path));
    for (const path of fixture.unchangedPaths)
    {
        assert.equal(changed.has(path), false, path);
        assert.equal(result.nextFiles[path], before[path], path);
    }
});

test(names.idempotent, () =>
{
    const again = PlanAttributeMigration(result.nextFiles);
    assert.equal(again.changes.length, 0);
});

test(names.noDangling, () =>
{
    assert.deepEqual(result.danglingLegacy, []);
    assert.equal(result.summary.danglingCount, 0);
    assert.deepEqual(PlanAttributeMigration(result.nextFiles).danglingLegacy, []);
});
