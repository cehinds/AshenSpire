// The CM0 fight snapshot covers the whole roster and stays small, and a recorded fight can be
// replayed part way and saved. The full replay is slow and lives in character-replay.test.mjs.
// tests/run-node.mjs calls runCharacterReplayCoverageTests() in the core lane.
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import {
  CreateReplayContext,
  ReadSnapshot,
  RosterEnemyIds,
  FightPlan,
  ReplayFightToState,
  SnapshotPath,
} from '../tools/character-replay.mjs';
import { serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';

const SIZE_LIMIT_BYTES = 256 * 1024;
const HALF = 2;

export function runCharacterReplayCoverageTests()
{
  const context = CreateReplayContext();
  const snapshot = ReadSnapshot(context);

  const expected = RosterEnemyIds(context).flatMap(enemyId =>
    FightPlan(context.config).map(entry => `${enemyId}/${entry.seed}/${entry.policyId}`));
  const recorded = snapshot.fights.map(fight => `${fight.enemyId}/${fight.seed}/${fight.policy}`);
  assert.deepEqual(recorded, expected, 'the snapshot holds every roster enemy for every seed');

  const bytes = statSync(SnapshotPath(context)).size;
  assert.ok(bytes < SIZE_LIMIT_BYTES, `snapshot is ${bytes} bytes`);

  const fight = snapshot.fights.find(row => row.commands.split(' ').length > HALF);
  const stopAfter = Math.floor(fight.commands.split(' ').length / HALF);
  const { combat } = ReplayFightToState(context, fight, stopAfter);
  assert.ok(!combat.result, 'a part-way replay is still open');
  assert.ok(serializeCombatSnapshot(combat), 'a part-way replay saves as a combat snapshot');
  return { checks: 4 };
}
