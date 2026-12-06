// Every recorded enemy fight replays from its command list to the same digests, RNG counters
// and result. The snapshot was taken before any character-model change (CM0), so a migration
// that alters a fight shows up here. Regenerate only on purpose: node tools/character-replay.mjs --write
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CreateReplayContext,
  ReadSnapshot,
  RegenerateAdvice,
  ReplayFight,
} from '../tools/character-replay.mjs';

const context = CreateReplayContext();
const snapshot = ReadSnapshot(context);

test('every recorded fight replays byte-identically', () =>
{
  const drifted = snapshot.fights
    .filter(fight => JSON.stringify(ReplayFight(context, fight)) !== JSON.stringify(fight))
    .map(fight => `${fight.enemyId}/${fight.seed}`);
  assert.deepEqual(drifted, [], RegenerateAdvice(drifted.length));
});
