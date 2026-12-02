// A saved balance file rebuilds the generated modules and the save lists what changed.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { NeedsRebuild, RebuildAfterSave } from '../tools/content-editor-build.mjs';

const cases = JSON.parse(readFileSync(new URL('./fixtures/content-editor-rebuild.json', import.meta.url), 'utf8'));
const root = mkdtempSync(join(tmpdir(), 'content-editor-rebuild-'));

function put(path, text)
{
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
}

put(cases.generatedFile, cases.generatedBefore);
put(cases.untouchedFile, cases.generatedBefore);
after(() => rmSync(root, { recursive: true, force: true }));

test('balance files rebuild and other files do not', () =>
{
    for (const path of cases.rebuildPaths)
    {
        assert.equal(NeedsRebuild(path), true, path);
    }
    for (const path of cases.otherPaths)
    {
        assert.equal(NeedsRebuild(path), false, path);
    }
});

test('the save lists only the generated files the build changed', () =>
{
    const fakeBuild = () =>
    {
        put(cases.generatedFile, cases.generatedAfter);
        return { ok: true };
    };
    const result = RebuildAfterSave(root, cases.rebuildPaths[0], fakeBuild);
    assert.deepEqual(result.rebuilt, [cases.generatedFile]);
    assert.equal(result.error, null);
    assert.equal(readFileSync(join(root, cases.generatedFile), 'utf8'), cases.generatedAfter);
});

test('a failed build is reported and the save is not lost', () =>
{
    const failing = (steps, cwd, log) =>
    {
        log('boom');
        return { ok: false };
    };
    const result = RebuildAfterSave(root, cases.rebuildPaths[1], failing);
    assert.ok(result.error.includes('boom'));
});

test('a path that needs no rebuild runs nothing', () =>
{
    const never = () => assert.fail('build ran');
    const result = RebuildAfterSave(root, cases.otherPaths[0], never);
    assert.deepEqual(result.rebuilt, []);
});

test('a missing build step is reported, not thrown', () =>
{
    const result = RebuildAfterSave(root, cases.rebuildPaths[0], () => assert.fail('ran'), []);
    assert.deepEqual(result.rebuilt, []);
    assert.ok(result.error);
});

test('a missing generated folder or a throwing build is reported, not thrown', () =>
{
    const bare = mkdtempSync(join(tmpdir(), 'content-editor-bare-'));
    const throwing = () =>
    {
        throw new Error('spawn failed');
    };
    const step = [{ label: 'Build content tables', args: [] }];
    const result = RebuildAfterSave(bare, cases.rebuildPaths[0], throwing, step);
    rmSync(bare, { recursive: true, force: true });
    assert.ok(result.error.includes('spawn failed'));
});

test('pack deck and reward saves trigger game-pack rebuild steps', () =>
{
    for (const packPath of [
        'games/ashenspire/packs/core/starterDeck.json',
        'games/ashenspire/packs/core/rewards.json',
    ])
    {
        assert.equal(NeedsRebuild(packPath), true, packPath);
        const ran = [];
        const result = RebuildAfterSave(root, packPath, (steps) =>
        {
            ran.push(...steps.map((step) => step.label));
            return { ok: true };
        });
        assert.equal(result.error, null);
        assert.deepEqual(ran, [
            'Build game packs',
            'Build combat power table',
            'Build level lists',
            'Build game summary',
        ]);
    }
});

test('encounter, progression, reward and merchant saves rebuild runtime owners', () =>
{
    for (const path of [
        'content/source/wealdEncounters.json',
        'content/source/marchesEncounters.json',
        'content/source/reachEncounters.json',
        'content/source/progressionUnlockRows.json',
        'content/source/balanceRewards.json',
        'content/source/balanceShop.json',
    ])
    {
        const ran = [];
        const result = RebuildAfterSave(root, path, steps =>
        {
            ran.push(...steps.map(step => step.label));
            return { ok: true };
        });
        assert.equal(result.error, null, path);
        assert.deepEqual(ran, [
            'Build content tables', 'Build enemy level cards', 'Build game packs',
            'Build combat power table', 'Build level lists', 'Build game summary',
        ], path);
    }
    assert.equal(NeedsRebuild('games/ashenspire/packs/core/shops.json'), true);
});
