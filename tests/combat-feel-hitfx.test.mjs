// The hit flash, squash, knock-back and shake gate, as data (content/hitFx.js).
// Every title, case and pattern comes from tests/fixtures/combat-feel-hitfx.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  HIT_FLASH,
  KNOCKBACK_PX,
  SHAKE_MIN_SHARE,
  SQUASH,
  HitFlashMaskColor,
  HitRecoilDistance,
  HitSquashBox,
  HitTintActive,
  HitFlashMaskOpacity,
  IsHeavyHit,
  HitFxCssVars,
  HitFxIssues,
  IsSquashed,
  ShakeAllowed,
} from '../src/content/hitFx.js';
import { hitRecoilX } from '../src/model/alternativeCardAnimation.js';
import { combatFeelIssues, HitShakePx, shakePxFor } from '../src/content/combatFeel.js';
import cases from './fixtures/combat-feel-hitfx.json' with { type: 'json' };
import authored from '../games/ashenspire/content/combatFeel.json' with { type: 'json' };

const { titles, flashVarNames, gateSample, cssPatterns } = cases;
const withoutNote = ({ $note, ...rest }) => rest;
const issueText = (issues) => issues.join(cases.joiner);
const mentions = (issues, mention) => issues.some((issue) => issue.includes(mention));
const read = (path) => readFileSync(resolve(import.meta.dirname, path), cases.encoding);
const css = read(cases.paths.css);

test(titles.flash, () => {
  assert.deepEqual(HIT_FLASH, withoutNote(authored.hitFlash));
  assert.deepEqual(HitFxIssues(), []);
  assert.deepEqual(combatFeelIssues(), []);
});

test(titles.filters, () => {
  const red = HitFxCssVars({ ...HIT_FLASH, style: cases.styles.red });
  assert.equal(red[flashVarNames.filter], authored.hitFlash.filters.red);
  assert.equal(red[flashVarNames.end], String(authored.hitFlash.tintEnd));
  const white = HitFxCssVars({ ...HIT_FLASH, style: cases.styles.white });
  assert.equal(white[flashVarNames.filter], authored.hitFlash.filters.white);
  assert.equal(white[flashVarNames.end], red[flashVarNames.end]);
});

for (const bad of cases.badFlashes)
{
  test(bad.title, () => {
    const issues = HitFxIssues({ ...HIT_FLASH, ...bad.change });
    assert.ok(mentions(issues, bad.mention), issueText(issues));
  });
}

test(titles.squash, () => {
  assert.deepEqual(SQUASH, withoutNote(authored.squash));
  assert.equal(IsSquashed(), authored.squash.scaleX !== 1 || authored.squash.scaleY !== 1);
  const squash = { ...SQUASH, scaleX: cases.squash.scaleX, scaleY: cases.squash.scaleY };
  assert.equal(IsSquashed(squash), true);
  const vars = HitFxCssVars(HIT_FLASH, squash);
  for (const [name, value] of Object.entries(cases.squash.vars)) assert.equal(vars[name], value, name);
});

for (const bad of cases.badSquashes)
{
  test(bad.title, () => {
    const issues = HitFxIssues(HIT_FLASH, { ...SQUASH, ...bad.change });
    assert.ok(mentions(issues, bad.mention), issueText(issues));
  });
}

test(titles.knockback, () => {
  assert.deepEqual(KNOCKBACK_PX, withoutNote(authored.knockbackPx));
  const vars = HitFxCssVars();
  for (const [name, value] of Object.entries(cases.knockbackVars)) assert.equal(vars[name], value, name);
});

for (const bad of cases.badKnockbacks)
{
  test(bad.title, () => {
    const issues = HitFxIssues(HIT_FLASH, SQUASH, { ...KNOCKBACK_PX, ...bad.change });
    assert.ok(mentions(issues, bad.mention), issueText(issues));
  });
}

test(titles.gate, () => {
  assert.equal(SHAKE_MIN_SHARE, authored.shakeMinShare);
  assert.equal(ShakeAllowed(gateSample.hpLost, gateSample.maxHp, gateSample.crit, gateSample.minShare), true);
  const unknown = gateSample.unknownMax;
  assert.equal(HitShakePx(unknown.hpLost, unknown.maxHp), shakePxFor(unknown.hpLost, unknown.maxHp));
});

for (const row of cases.shakeGate)
{
  test(row.title, () => {
    assert.equal(ShakeAllowed(row.hpLost, row.maxHp, row.crit, row.minShare), row.shakes);
  });
}

test(titles.gated, () => {
  const gate = cases.shakeGate.find((row) => row.minShare > 0 && row.shakes && !row.crit && row.maxHp > 0);
  assert.equal(ShakeAllowed(gate.hpLost, gate.maxHp, false, gate.minShare), true);
  assert.equal(HitShakePx(gate.hpLost, gate.maxHp), shakePxFor(gate.hpLost, gate.maxHp));
});

for (const bad of cases.badShares)
{
  test(bad.title, () => {
    const issues = HitFxIssues(undefined, undefined, undefined, bad.value);
    assert.ok(mentions(issues, bad.mention), issueText(issues));
  });
}

test(titles.css, () => {
  const keyframes = css.match(new RegExp(cssPatterns.frames, cssPatterns.globalFlag)) || [];
  assert.ok(keyframes.length >= cssPatterns.minFrames);
  for (const frame of keyframes) assert.match(frame, new RegExp(cssPatterns.squash));
  assert.match(css, new RegExp(cssPatterns.reduced));
});

test(titles.mask, () => {
  for (const style of Object.keys(HIT_FLASH.filters))
  {
    assert.equal(HitFlashMaskColor({ ...HIT_FLASH, style }), authored.hitFlash.maskColors[style]);
  }
  const stage = read(cases.paths.stage);
  assert.match(stage, new RegExp(cases.maskPatterns.color));
  assert.match(stage, new RegExp(cases.maskPatterns.reduce));
});

test(titles.maskBad, () => {
  const flash = { ...HIT_FLASH, maskColors: {} };
  assert.ok(mentions(HitFxIssues(flash), cases.maskPatterns.badMention));
});

test(titles.recoil, () => {
  const { peak } = cases.canvas;
  assert.equal(HitRecoilDistance(false), -KNOCKBACK_PX.player);
  assert.equal(HitRecoilDistance(true), -KNOCKBACK_PX.playerHeavy);
  assert.equal(hitRecoilX(peak, HitRecoilDistance(false)), -KNOCKBACK_PX.player);
  const none = cases.canvas.zeroKnock;
  assert.equal(hitRecoilX(peak, HitRecoilDistance(false, none)), 0);
  assert.equal(hitRecoilX(peak, HitRecoilDistance(true, none)), 0);
});

test(titles.squashBox, () => {
  const { box, flat, squash, expectedBox, fullWeight, noWeight } = cases.canvas;
  assert.deepEqual(HitSquashBox(box, fullWeight, flat), box);
  assert.deepEqual(HitSquashBox(box, noWeight, squash), box);
  assert.deepEqual(HitSquashBox(box, fullWeight, squash), expectedBox);
});

test(titles.stageUses, () => {
  const stage = read(cases.paths.stage);
  for (const pattern of Object.values(cases.canvasPatterns)) assert.match(stage, new RegExp(pattern));
});

test(titles.tint, () => {
  const { before, after, flash } = cases.tint;
  assert.equal(HitTintActive(before, flash), true);
  assert.equal(HitTintActive(flash.tintEnd, flash), false);
  assert.equal(HitTintActive(after, flash), false);
  assert.equal(HitTintActive(HIT_FLASH.tintEnd - Number.EPSILON), true);
});

test(titles.heavy, () => {
  const { ms, heavyMs, hp } = cases.equalMs;
  const equal = { ...HIT_FLASH, ms, heavyMs };
  assert.deepEqual(HitFxIssues(equal), []);
  assert.equal(IsHeavyHit(HIT_FLASH.heavyMinHp), true);
  assert.equal(IsHeavyHit(hp, equal), hp >= equal.heavyMinHp);
  assert.equal(HitRecoilDistance(IsHeavyHit(hp, equal)), -KNOCKBACK_PX.player);
  const stage = read(cases.paths.stage);
  assert.match(stage, new RegExp(cases.heavyPatterns.stage));
  assert.doesNotMatch(stage, new RegExp(cases.heavyPatterns.noTimings));
  const fx = read(cases.paths.fx);
  assert.match(fx, new RegExp(cases.heavyPatterns.fx));
  assert.match(fx, new RegExp(cases.heavyPatterns.pass));
});

test(titles.opacity, () => {
  const { solid, flash, red } = cases.opacity;
  assert.equal(HitFlashMaskOpacity(flash), solid);
  assert.equal(HitFlashMaskOpacity(red), red.maskOpacity.red);
  assert.equal(HitFlashMaskOpacity(), HIT_FLASH.maskOpacity[HIT_FLASH.style]);
  assert.match(read(cases.paths.stage), new RegExp(cases.canvasPatterns.opacity));
});
