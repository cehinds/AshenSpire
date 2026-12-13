import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { encounterRules, enemyBehavior } from '../src/config/battleTuning.js';
import { RememberEncounter } from '../src/engine/encounters.js';
import { buildGameProfileActivities } from '../src/engine/actmap.js';
import { extendEnemyQueue } from '../src/engine/combatRoundsAdapter.js';
import {
    BattleProblems,
} from '../tools/score-studio/studio/workspace/settingsLibrary/battleValidation.js';
import {
    SettingsDocument,
} from '../tools/score-studio/studio/workspace/settingsLibrary/document.js';
import cases from './fixtures/studio-battle-tuning.json' with { type: 'json' };

const folder = fileURLToPath(new URL(cases.local + cases.directory, import.meta.url));

function open(file)
{
    const source = readFileSync(join(folder, file), cases.encoding);
    return new SettingsDocument(cases.directory + file, source);
}

test(cases.noIssues, () =>
{
    const files = readdirSync(folder).filter(file => file.endsWith(cases.extension));
    assert.ok(files.length);
    for (const file of files)
    {
        const draft = open(file);
        assert.ok(draft.rows.length, file);
        assert.deepEqual(BattleProblems(draft.file, draft.data), [], file);
    }
});

test(cases.validation, () =>
{
    for (const [file, path, invalid] of cases.malformed)
    {
        const draft = open(file);
        draft.Set(path, invalid);
        assert.ok(BattleProblems(draft.file, draft.data).length, file);
        draft.Step(draft.undo, draft.redo);
        assert.equal(draft.dirty, false);
    }
    assert.deepEqual(BattleProblems(cases.edit.file, {}), []);
});

test(cases.save, async () =>
{
    const { file, path, lengths, history, added } = cases.edit;
    const current = encounterRules.historyWindow;
    const limit = lengths.find(value => value !== current);
    const draft = open(file);
    const before = draft.base;
    let snapshot;
    draft.Set(path, limit);
    try
    {
        await draft.Save({
            ReadFile: () => snapshot,
            ValidateFile: (name, text) => BattleProblems(name, JSON.parse(text)),
            SaveFile(name, text, previous)
            {
                assert.equal(name, draft.file);
                assert.equal(previous, before);
                const saved = JSON.parse(text);
                assert.deepEqual(saved, { ...encounterRules, historyWindow: limit });
                snapshot = text;
                encounterRules.historyWindow = saved.historyWindow;
            },
        });
        const run = [...history];
        RememberEncounter(run, added);
        assert.deepEqual(run, limit === 0 ? [] : [added]);
        assert.equal(draft.dirty, false);
    }
    finally
    {
        encounterRules.historyWindow = current;
    }
});

test(cases.queue, () =>
{
    const { move } = cases;
    const enemy = { movesHistory: [] };
    const definition = { spPool: 1, moves: { [move.id]: move } };
    const queue = extendEnemyQueue(enemy, definition, [], { pick: () => move.id });
    assert.equal(queue.length, enemyBehavior.queueLimit);
});

test(cases.boss, () =>
{
    const { bosses } = cases;
    const [first, second] = bosses;
    const { seat } = first;
    const registries = {
        gameProfile: {},
        seats: { all: () => [seat] },
        enemies: { get: () => ({ name: cases.name }) },
        encounters: {
            all: () => bosses,
            get: key => bosses.find(row => row.id === key),
        },
    };
    const rng = { pick: (stream, choices) => choices[0] };
    const create = () => buildGameProfileActivities(registries, rng, seat, 1);
    const blocked = encounterRules.excludedBossIdsBySeat;
    try
    {
        encounterRules.excludedBossIdsBySeat = {};
        const saved = create();
        encounterRules.excludedBossIdsBySeat = { [seat]: [first.id] };
        assert.equal(create().nodes.activityBoss.encounterId, second.id);
        assert.equal(saved.nodes.activityBoss.encounterId, first.id);
    }
    finally
    {
        encounterRules.excludedBossIdsBySeat = blocked;
    }
});
