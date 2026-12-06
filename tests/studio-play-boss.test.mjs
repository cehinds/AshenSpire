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

test('definition edits are put back at a point: the last value up to it, else the value before the first edit', () =>
{
    const journal = [change(2, 70, 50), change(6, 90, 70)];
    assert.deepEqual(DefPatchAt(journal, 8, DEF).map((entry) => entry.value), [90]);
    assert.deepEqual(DefPatchAt(journal, 3, DEF).map((entry) => entry.value), [70]);
    assert.deepEqual(DefPatchAt(journal, 1, DEF).map((entry) => entry.value), [50], 'before any edit');
    assert.deepEqual(DefPatchAt([], 1, DEF), []);
    assert.deepEqual([...DefKeys(journal, DEF)], ['enemies:test-boss:phases.0.pct']);
});
