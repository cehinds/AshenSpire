import test from 'node:test';
import assert from 'node:assert/strict';
import { frameHoldMs } from '../src/ui/animationPace.js';
import { enemyExpansion, conceptEnemyIds } from '../src/content/enemyExpansion.js';
import { ENEMY_POSES } from '../src/content/enemyArt.js';
import { enemyActionPose } from '../src/model/enemyActionPose.js';
import { enemyExpansionSprite } from '../src/ui/enemyExpansionStage.js';
import { stageFor } from '../src/ui/services/PoseAnimator.js';
import { installMockRaf, tickFrames } from './helpers/mock-raf.mjs';

test('enemy expansion covers canonical enemies with complete 260ms sequences', () => {
  assert.deepEqual(Object.keys(enemyExpansion).sort(), [...ENEMY_POSES].sort());
  for (const [id, art] of Object.entries(enemyExpansion)) {
    const concept = conceptEnemyIds.includes(id);
    // Codex concept enemies (2026-11-18) commit 8 frames and name hit, wounded and defeated through actions as well.
    assert.equal(art.poses.length, concept ? 8 : 24);
    assert.equal(Object.keys(art.actions).length, concept ? 9 : 6);
    for (const sequence of Object.values(art.actions)) {
      assert.equal(sequence.reduce((sum, frame) => sum + frame.duration, 0), 260);
      for (const frame of sequence) assert.ok(art.poses.includes(frame.pose));
    }
  }
});

test('committed spell and physical ranged actions choose separate sequences', () => {
  assert.equal(enemyActionPose('attack', { family: 'projectile', casting: true }), 'magicAttack');
  assert.equal(enemyActionPose('attack', { family: 'projectile' }), 'projectile');
  assert.equal(enemyActionPose('attack', { family: 'sweep' }), 'sweep');
  assert.equal(enemyActionPose('block'), 'guard');
});

test('enemy stage settles reactions, extends holds, and keeps defeat terminal', async t => {
  const oldDocument = globalThis.document, oldImage = globalThis.Image;
  class Element { constructor() { this.dataset = {}; this.style = {}; } append() {} addEventListener() {} setAttribute() {} }
  let reduced = false;
  globalThis.document = { createElement: () => new Element(), body: { classList: { contains: () => reduced } } };
  globalThis.Image = Element;
  t.after(() => { globalThis.document = oldDocument; globalThis.Image = oldImage; });
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  installMockRaf(t);
  const el = enemyExpansionSprite({ id: 'wanderingSoldier', name: 'Soldier' }, { hp: 10, maxHp: 10 });
  const stage = stageFor(el);
  assert.equal(el.dataset.pose, 'idle');
  // Follow the configured enemy frame floor and round up to a tick of the mock rAF.
  const clipMs = 260;
  const frames = enemyExpansion.wanderingSoldier.actions.attack.length;
  const frameMs = Math.max(frameHoldMs({ enemy: true }), Math.round(clipMs / frames));
  const tickMs = 16;
  const nextFrameMs = Math.ceil(frameMs / tickMs) * tickMs;
  const holdMs = 100;
  stage.play('attack', clipMs);
  assert.equal(el.dataset.pose, 'attack-01');
  tickFrames(t, nextFrameMs);
  assert.equal(el.dataset.pose, 'attack-02');
  assert.equal(stage.hold(holdMs), true);
  tickFrames(t, frameMs * frames - nextFrameMs + holdMs - 1);
  assert.equal(el.dataset.pose, 'attack-02', 'a hold freezes the frame and pushes the settle out');
  tickFrames(t, 1);
  assert.equal(el.dataset.pose, 'idle');
  stage.setState({ hp: 10, maxHp: 10, block: 4 });
  assert.equal(el.dataset.pose, 'block-01', 'resting guard uses a painted frame, not a sequence asset name');
  stage.setState({ hp: 2, maxHp: 10 });
  stage.play('hit', 220);
  t.mock.timers.tick(220);
  assert.equal(el.dataset.pose, 'wounded');
  reduced = true;
  stage.play('attack');
  assert.equal(el.dataset.pose, 'wounded');
  stage.play('defeated');
  assert.equal(stage.play('attack'), false);
  assert.equal(el.dataset.pose, 'defeated');
  stage.dispose();
});

test('an enemy action holds every frame for the same time, never under the pace frame hold, and reserves that total', async t => {
  const { actionPacing, setAnimSpeed, setCombatPacing } = await import('../src/ui/animationPace.js');
  const oldDocument = globalThis.document, oldImage = globalThis.Image;
  class Element { constructor() { this.dataset = {}; this.style = {}; } append() {} addEventListener() {} setAttribute() {} }
  globalThis.document = { createElement: () => new Element(), body: { classList: { contains: () => false } } };
  globalThis.Image = Element;
  t.after(() => { globalThis.document = oldDocument; globalThis.Image = oldImage; setAnimSpeed('normal'); setCombatPacing(); });
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  installMockRaf(t);
  setAnimSpeed('fast'); setCombatPacing({ combatSpeed: 1.25 }); // the phone default: the 87 ms lunge used to give 22 ms a frame
  const speed = actionPacing().spriteSpeed;
  const el = enemyExpansionSprite({ id: 'wanderingSoldier', name: 'Soldier' }, { hp: 10, maxHp: 10 });
  const stage = stageFor(el);
  const timing = stage.actionTiming('attack', speed);
  assert.equal(timing.totalMs, speed.minFrameMs * 4, 'four frames at the frame hold, not the 87 ms lunge');
  assert.equal(timing.impactMs, Math.round(timing.totalMs * 0.55), 'contact stays at the lunge share of the total');
  assert.equal(stage.actionTiming('ranged', speed).totalMs, speed.minFrameMs * 2);
  assert.equal(stage.actionTiming('nonsense', speed), null);
  const seen = [];
  stage.play('attack', timing.totalMs);
  for (let ms = 0; ms <= timing.totalMs + 32; ms += 4) { if (seen.at(-1)?.[0] !== el.dataset.pose) seen.push([el.dataset.pose, ms]); t.mock.timers.tick(4); }
  assert.deepEqual(seen.map(row => row[0]), ['attack-01', 'attack-02', 'attack-03', 'attack-04', 'idle']);
  const holds = seen.slice(1).map((row, i) => row[1] - seen[i][1]).slice(0, 3);
  assert.ok(holds.every(ms => ms >= speed.minFrameMs - 16 && ms <= speed.minFrameMs + 16), `even holds, got ${holds}`);
  setAnimSpeed('instant');
  assert.equal(stage.actionTiming('attack', actionPacing().spriteSpeed).totalMs, 0, 'Instant plays nothing');
});

test('an enemy clip plays with the enemy frame hold: a short enemy attack setting is never outrun by the player floor', async t => {
  const { actionPacing, setAnimSpeed, setCombatPacing } = await import('../src/ui/animationPace.js');
  const oldDocument = globalThis.document, oldImage = globalThis.Image;
  class Element { constructor() { this.dataset = {}; this.style = {}; } append() {} addEventListener() {} setAttribute() {} }
  globalThis.document = { createElement: () => new Element(), body: { classList: { contains: () => false } } };
  globalThis.Image = Element;
  t.after(() => { globalThis.document = oldDocument; globalThis.Image = oldImage; setAnimSpeed('normal'); setCombatPacing(); });
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  installMockRaf(t);
  setAnimSpeed('normal');
  // The player's step is 3000 ms (frame floor 160 ms) while the enemy's attack setting is 100 ms.
  setCombatPacing({ animationStepDuration: 3000, enemyAttackMs: 100 });
  const speed = actionPacing({ enemy: true }).spriteSpeed;
  const el = enemyExpansionSprite({ id: 'stitchedHound', name: 'Hound' }, { hp: 10, maxHp: 10 });
  const stage = stageFor(el);
  const reserved = stage.actionTiming('attack', speed).totalMs;
  assert.ok(reserved < 4 * 160, `the reservation (${reserved} ms) uses the enemy hold, below four player-floor frames`);
  stage.play('attack', speed.lungeMs);
  tickFrames(t, reserved + 40);
  assert.equal(el.dataset.pose, 'idle', 'the clip has finished inside its reservation, not still on a frame');
});
