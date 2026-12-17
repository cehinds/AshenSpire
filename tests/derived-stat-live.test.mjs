// A custom derived stat on the fight's entity: read by conditions, live, and saved mid-fight.
import test from 'node:test';
import assert from 'node:assert/strict';
import spec from './fixtures/derived-stat-live.json' with { type: 'json' };
import { CustomStatFight } from './helpers/custom-stat-fight.mjs';
import { ReadValueSource } from '../src/engine/valueSources.js';
import { ChangeAttribute } from '../src/engine/liveStats.js';
import {
    serializeCombatSnapshot,
    restoreCombatSnapshot,
} from '../src/engine/combatSnapshot.js';
import { combatSnapshotProblems } from '../src/model/combatSnapshot.js';
import { createRng } from '../src/engine/rng.js';
import { VOCAB_KINDS, VocabEntry } from '../src/model/ruleVocab.js';
import { DERIVED_STAT_IDS } from '../src/model/derivedStats.js';
import { CustomRowProblems } from '../src/model/derivedStatCustomRows.js';
import { contentBundle } from '../src/content/index.js';

function conditionRead(combat)
{
    const node = {
        f: spec.conditionFunction,
        of: spec.conditionOf,
        key: spec.customId,
    };
    return ReadValueSource(combat, node, { owner: combat.player });
}

test(spec.names.conditionRead, () =>
{
    const { combat, player } = CustomStatFight(spec);
    assert.equal(conditionRead(combat), player.attributes[spec.boostAttribute]);
    assert.equal(player.derivedStats[spec.customId], conditionRead(combat));
});

test(spec.names.liveChange, () =>
{
    const { combat, player } = CustomStatFight(spec);
    const before = conditionRead(combat);
    ChangeAttribute(combat, player, spec.boostAttribute, spec.boostAmount);
    assert.equal(conditionRead(combat), before + spec.boostAmount);
});

test(spec.names.saveRoundTrip, () =>
{
    const { combat, player } = CustomStatFight(spec);
    ChangeAttribute(combat, player, spec.boostAttribute, spec.boostAmount);
    const saved = serializeCombatSnapshot(combat);
    assert.deepEqual(combatSnapshotProblems(saved), []);
    const restored = restoreCombatSnapshot({
        registries: combat.registries,
        rng: createRng(spec.restoreSeed),
        snapshot: saved,
    });
    assert.equal(conditionRead(restored), conditionRead(combat));
    ChangeAttribute(restored, restored.player, spec.boostAttribute, spec.boostAmount);
    assert.equal(conditionRead(restored), conditionRead(combat) + spec.boostAmount);
});

test(spec.names.collisions, () =>
{
    const { player } = CustomStatFight(spec);
    const tables = VocabEntry(VOCAB_KINDS.values, spec.conditionFunction).tables;
    assert.ok(tables.includes(spec.derivedTable));
    const taken = tables
        .filter(name => name !== spec.derivedTable)
        .flatMap(name => Object.keys(player[name]));
    assert.ok(taken.length > 0);
    for (const id of taken)
    {
        const table = structuredClone(contentBundle.derivedStatRules);
        table.rulesetVersion = spec.tableVersion;
        table.rules[id] = structuredClone(spec.customRow);
        const problems = CustomRowProblems(table, Object.keys(player.attributes));
        const isWired = DERIVED_STAT_IDS.includes(id);
        assert.ok(isWired || problems.some(problem => problem.path.includes(id)), id);
    }
});

test(spec.names.customOnly, () =>
{
    const { combat, player } = CustomStatFight(spec);
    assert.deepEqual(Object.keys(player.derivedStats), [spec.customId]);
    assert.equal(player.derivedStats[spec.wiredId], undefined);
    const off = CustomStatFight(spec, { enabled: false });
    assert.equal(off.player.derivedStats, undefined);
    const node = {
        f: spec.conditionFunction,
        of: spec.conditionOf,
        key: spec.customId,
    };
    assert.equal(ReadValueSource(off.combat, node, { owner: off.player }), undefined);
    assert.ok(combat);
});
