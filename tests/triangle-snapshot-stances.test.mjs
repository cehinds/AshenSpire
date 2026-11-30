// A fight on the stance triangle saves with its own stances in concurrent rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { combatSnapshotProblems } from '../src/model/combatSnapshot.js';
import { serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { SimpleCombatRegistries, SimpleCombatFight } from './helpers/simple-combat.mjs';

const PROBE = JSON.parse(
  readFileSync(new URL('./fixtures/triangle-snapshot-stances.json', import.meta.url), 'utf8'),
);

test('triangle: every triangle stance is a valid concurrent row in a saved fight', () =>
{
  const fight = SimpleCombatFight(SimpleCombatRegistries());
  const stances = fight.gameProfile.modules.stances.triangle.include;
  fight.player.concurrentStances = stances.map(maneuver =>
  {
    return {
      maneuver,
      camp: PROBE.camp,
      range: PROBE.range,
      tag: PROBE.tag,
    };
  });
  const snapshot = serializeCombatSnapshot(fight);
  assert.deepEqual(combatSnapshotProblems(snapshot), [], PROBE.$note);
});
