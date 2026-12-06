// Every recorded enemy fight replays from its command list to the same digests, RNG counters
// and result. The snapshot was taken before any character-model change (CM0), so a migration
// that alters a fight shows up here. Regenerate only on purpose: node tools/character-replay.mjs --write
import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  CreateReplayContext,
  ReadSnapshot,
  RosterEnemyIds,
  SeedsFor,
  ReplayFight,
  ReplayFightToState,
  SnapshotUrl,
} from '../tools/character-replay.mjs';
import { serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';

const SIZE_LIMIT_BYTES = 256 * 1024;
const MID_FIGHT_FRACTION = 2;

const context = CreateReplayContext();
const snapshot = ReadSnapshot(context);

test('the snapshot holds every enemy in the roster for every seed', () =>
{
  const expected = RosterEnemyIds(context).flatMap(enemyId =>
    SeedsFor(context.config).map(seed => `${enemyId}/${seed}`));
  const recorded = snapshot.fights.map(fight => `${fight.enemyId}/${fight.seed}`);
  assert.deepEqual(recorded, expected);
});

test('the snapshot file stays under the QA evidence size limit', () =>
{
  const bytes = statSync(fileURLToPath(SnapshotUrl(context))).size;
  assert.ok(bytes < SIZE_LIMIT_BYTES, `snapshot is ${bytes} bytes`);
});

test('every recorded fight replays byte-identically', () =>
{
  const drifted = snapshot.fights
    .filter(fight => JSON.stringify(ReplayFight(context, fight)) !== JSON.stringify(fight))
    .map(fight => `${fight.enemyId}/${fight.seed}`);
  assert.deepEqual(drifted, []);
});

test('a fight can be replayed part way and saved as a combat snapshot', () =>
{
  const fight = snapshot.fights.find(row => row.commands.split(' ').length > MID_FIGHT_FRACTION);
  const stopAfter = Math.floor(fight.commands.split(' ').length / MID_FIGHT_FRACTION);
  const { combat } = ReplayFightToState(context, fight, stopAfter);
  assert.ok(!combat.result);
  assert.ok(serializeCombatSnapshot(combat));
});
