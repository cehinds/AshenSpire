// Boss tools in Studio: the phase rows Watch draws, and how definition edits are kept in the
// journal and put back at a rewound point.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WatchGroups } from '../tools/score-studio/studio/playDebug/watchTree.js';
import { DefKeys, DefPatchAt } from '../tools/score-studio/studio/playDebug/liveEditModel.js';

const FIRST = 0;
const DEF = 'def';

function bossSnapshot()
{
    return {
        turn: 1,
        phase: 'player',
        result: '',
        piles: {},
        sides: [
            {
                id: 'e1',
                role: 'enemy',
                name: 'test-boss',
                hp: 10,
                maxHp: 20,
                block: 0,
                resources: {},
                statuses: {},
                phases: [
                    {
                        on: 'hpBelowPct',
                        pct: 50,
                        unlockMoves: ['test-move'],
                        fired: true,
                    },
                    {
                        on: 'hpBelowPct',
                        pct: 20,
                        unlockMoves: [],
                        fired: false,
                    },
                ],
            },
        ],
    };
}

test('a boss gets a scrub row, a threshold row and a cards row for each phase', () =>
{
    const group = WatchGroups(bossSnapshot()).find((own) => own.id === 'e1');
    const phaseRows = group.rows.filter((row) => row.path.includes('.phases.'));
    assert.equal(phaseRows.length, 6);
    const scrub = phaseRows.filter((row) => row.scrub);
    assert.deepEqual(scrub.map((row) => row.scrub.fired), [true, false]);
    const threshold = phaseRows.find((row) => row.path === 'e1.phases.0.pct');
    assert.deepEqual(threshold.def, {
        registry: 'enemies',
        id: 'test-boss',
        path: 'phases.0.pct',
        kind: 'number',
        value: 50,
    });
    const cards = phaseRows.find((row) => row.path === 'e1.phases.0.unlockMoves');
    assert.equal(cards.def.kind, 'list');
    assert.deepEqual(cards.def.value, ['test-move']);
});

test('a fighter with no phases has no phase rows', () =>
{
    const snapshot = bossSnapshot();
    delete snapshot.sides[FIRST].phases;
    const group = WatchGroups(snapshot).find((own) => own.id === 'e1');
    assert.equal(group.rows.some((row) => row.path.includes('.phases.')), false);
});

function change(at, value, before)
{
    return {
        at,
        changes: [
            {
                kind: DEF,
                registry: 'enemies',
                id: 'test-boss',
                path: 'phases.0.pct',
                value,
                before,
            },
        ],
    };
}

test(
    'definition edits are put back at a point: the last value up to it, else the value before '
        + 'the first edit',
    () =>
    {
        const journal = [change(2, 70, 50), change(6, 90, 70)];
        assert.deepEqual(DefPatchAt(journal, 8, DEF).map((entry) => entry.value), [90]);
        assert.deepEqual(DefPatchAt(journal, 3, DEF).map((entry) => entry.value), [70]);
        assert.deepEqual(
            DefPatchAt(journal, 1, DEF).map((entry) => entry.value),
            [50],
            'before any edit',
        );
        assert.deepEqual(DefPatchAt([], 1, DEF), []);
        assert.deepEqual([...DefKeys(journal, DEF)], ['enemies:test-boss:phases.0.pct']);
    },
);

function fakeStore(saveResult, root = { behaviour: { phases: [{ pct: 50 }] } })
{
    return {
        marked: [],
        saves: 0,
        api: { ValidateFile: async () => [] },
        Load: async () => undefined,
        Root: () => root,
        MarkChanged(file)
        {
            this.marked.push(file);
        },
        SaveAll: async function()
        {
            this.saves += 1;
            return saveResult;
        },
    };
}

const PCT_CHANGE = {
    id: 'test-boss',
    path: 'phases.0.pct',
    value: 90,
};

test('a refused save is handed back as a problem and the live edit is left in place', async () =>
{
    const { WriteBossDefs } = await import('../tools/score-studio/studio/playDebug/bossWrite.js');
    const changes = [PCT_CHANGE];
    const refused = await WriteBossDefs(
        fakeStore({ saved: [], refused: ['The file changed on disk.'], rebuildErrors: [] }),
        changes,
    );
    assert.deepEqual(refused.problems, ['The file changed on disk.']);
    assert.deepEqual(changes, [PCT_CHANGE], 'the change is still there for the bar to count');
    const failedBuild = await WriteBossDefs(
        fakeStore({ saved: ['x'], refused: [], rebuildErrors: ['Rebuild failed.'] }),
        changes,
    );
    assert.deepEqual(failedBuild.problems, ['Rebuild failed.']);
    const clean = await WriteBossDefs(
        fakeStore({ saved: ['x'], refused: [], rebuildErrors: [] }),
        changes,
    );
    assert.deepEqual(clean, { written: 1, problems: [] });
});

test('a field the boss file does not have is a problem, not a silent keep', async () =>
{
    const { WriteBossDefs } = await import('../tools/score-studio/studio/playDebug/bossWrite.js');
    const result = await WriteBossDefs(
        fakeStore({ saved: [], refused: [], rebuildErrors: [] }),
        [{ ...PCT_CHANGE, path: 'phases.4.pct' }],
    );
    assert.equal(result.written, 0);
    assert.equal(result.problems.length, 1);
    assert.ok(result.problems[0].includes('phases.4.pct'));
});

async function realBossSheet()
{
    const { readFileSync } = await import('node:fs');
    const { fileURLToPath } = await import('node:url');
    const { contentBundle } = await import('../src/content/index.js');
    const { ValidateContentFile } = await import('../tools/content-editor-validate.mjs');
    const config = (await import('../tools/score-studio/studio/playDebug/playBoss.json', {
        with: { type: 'json' },
    })).default;
    const boss = contentBundle.enemies.find((enemy) =>
        enemy.phases?.some(
            (phase) => phase.unlockMoves?.length > 0,
        )
    );
    const file = config.enemyFile.replace(config.idToken, boss.id);
    const root = fileURLToPath(new URL('../', import.meta.url));
    return {
        boss,
        root: JSON.parse(readFileSync(`${root}${file}`, 'utf8')),
        api: { ValidateFile: async (path, text) => ValidateContentFile(root, path, text).problems },
    };
}

test('Keep of a sheet that fails the owner check writes nothing and says why', async () =>
{
    const { WriteBossDefs } = await import('../tools/score-studio/studio/playDebug/bossWrite.js');
    const { boss, root, api } = await realBossSheet();
    const store = { ...fakeStore({ saved: ['x'], refused: [], rebuildErrors: [] }, root), api };
    const before = JSON.stringify(root);
    const result = await WriteBossDefs(store, [{
        id: boss.id,
        path: 'phases.0.unlockMoves',
        value: [],
    }]);
    assert.equal(result.written, 0);
    assert.ok(result.problems.length > 0, 'the reserve rule is reported');
    assert.equal(store.marked.length, 0, 'no file is marked changed');
    assert.equal(store.saves, 0, 'nothing is saved');
    assert.equal(JSON.stringify(root), before, 'the open file is untouched');
});

test('Keep of a threshold on a real sheet passes the owner check and is saved', async () =>
{
    const { WriteBossDefs } = await import('../tools/score-studio/studio/playDebug/bossWrite.js');
    const { boss, root, api } = await realBossSheet();
    const store = { ...fakeStore({ saved: ['x'], refused: [], rebuildErrors: [] }, root), api };
    const result = await WriteBossDefs(store, [{
        id: boss.id,
        path: 'phases.0.pct',
        value: 77,
    }]);
    assert.deepEqual(result, { written: 1, problems: [] });
    assert.equal(root.behaviour.phases[0].pct, 77);
});
