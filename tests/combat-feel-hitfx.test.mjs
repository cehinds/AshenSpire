// The hit reaction's CSS variables, canvas box maths and validation (src/content/hitReactions.js).
// Every title, case and pattern comes from tests/fixtures/combat-feel-hitfx.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resizeBox } from '../src/content/hitFx.js';
import { combatFeelIssues } from '../src/content/combatFeel.js';
import {
  hitReactionCssVars,
  hitReactionSquashes,
  resolveHit,
} from '../src/content/hitReactions.js';
import { sampleBodyTrack, withoutGatedKinds } from '../src/model/hitReaction.js';
import { HIT_REACTION_CATALOG } from '../src/content/hitReactions.js';
import cases from './fixtures/combat-feel-hitfx.json' with { type: 'json' };

const { titles } = cases;
const issueText = (issues) => issues.join(cases.joiner);
const read = (path) => readFileSync(resolve(import.meta.dirname, path), cases.encoding);
const css = read(cases.paths.css);
const stage = read(cases.paths.stage);
const fx = read(cases.paths.fx);

test(titles.css, () => {
  const keyframes = css.match(new RegExp(cases.cssPatterns.frames, cases.cssPatterns.globalFlag)) || [];
  assert.ok(keyframes.length >= cases.cssPatterns.minFrames);
  for (const frame of keyframes) assert.match(frame, new RegExp(cases.cssPatterns.squash));
  assert.match(css, new RegExp(cases.cssPatterns.reduced));
});

test(titles.signed, () => {
  assert.match(css, new RegExp(cases.cssPatterns.signed));
});

test(titles.cssVars, () => {
  for (const row of cases.cssVarCases)
  {
    const reaction = withoutGatedKinds(resolveHit(row.hit), HIT_REACTION_CATALOG, () => false);
    assert.deepEqual(hitReactionCssVars(reaction), row.vars, row.label);
    assert.equal(hitReactionSquashes(reaction), row.squashes, row.label);
  }
});

test(titles.squashes, () => {
  const reaction = { blocks: {} };
  assert.equal(hitReactionSquashes(reaction), cases.plainBlocks.squashes);
});

test(titles.mask, () => {
  assert.match(stage, new RegExp(cases.maskPatterns.color));
  assert.match(stage, new RegExp(cases.maskPatterns.reduce));
});

test(titles.opacity, () => {
  assert.match(stage, new RegExp(cases.canvasPatterns.opacity));
});

test(titles.squashBox, () => {
  const { box, flat, squash, expectedBox } = cases.canvas;
  assert.deepEqual(resizeBox(box, flat), box);
  assert.deepEqual(resizeBox(box, squash), expectedBox);
});

test(titles.badOrigin, () => {
  assert.deepEqual(resizeBox(cases.canvas.box, cases.canvas.badOrigin), cases.canvas.box);
  const track = sampleBodyTrack(cases.canvas.badOriginReaction, cases.canvas.probe);
  assert.equal(track.scaleX, 1);
  assert.equal(track.scaleY, 1);
});

test(titles.stageUses, () => {
  for (const pattern of Object.values(cases.canvasPatterns)) assert.match(stage, new RegExp(pattern));
});

test(titles.heavy, () => {
  assert.match(stage, new RegExp(cases.heavyPatterns.stage));
  assert.doesNotMatch(stage, new RegExp(cases.heavyPatterns.noTimings));
  assert.match(fx, new RegExp(cases.heavyPatterns.fx));
  assert.match(fx, new RegExp(cases.heavyPatterns.pass));
});

for (const bad of cases.badReactions)
{
  test([titles.bad, bad.label].join(cases.joiner), () => {
    const issues = combatFeelIssues(bad.reactions);
    assert.ok(issues.some((issue) => issue.includes(bad.mention)), issueText(issues));
  });
}
