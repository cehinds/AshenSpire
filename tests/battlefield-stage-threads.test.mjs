import battlefield from '../games/ashenspire/tuning/battlefield.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSourceTextSync } from './helpers/read-source.mjs';

const stage = readSourceTextSync(new URL('../src/ui/components/battlefieldStage.js', import.meta.url));
const qa = readSourceTextSync(new URL('../tools/combat-layer-qa.mjs', import.meta.url));
const css = readSourceTextSync(new URL('../styles/combat-layers.css', import.meta.url));

test('stage composes with the perspective-grid composition only (Classic layout removed 2026-11-03)', () => {
  assert.match(stage, /alternativeCombatComposition as combatComposition/);
  assert.doesNotMatch(stage, /classicAppearance|classicCombatComposition|CLASSIC_ENEMY_PLACEMENT/);
});

test('tracking pass reserves the same settled target cores as the main placement', () => {
  assert.match(stage, /let settledTargets = \[\], settledFooterSize = 44, settledTargetCores = \[\];/);
  assert.match(stage, /const targetCores = boxes\.flatMap\(/);
  assert.match(stage, /targetCores,\n\s*\}\);/);
  assert.match(stage, /settledTargetCores = targetCores;/);
  assert.match(stage, /function trackPlayerHud\(\) \{[\s\S]*?placePlayerHud\(false, settledTargetCores, true\);/);
  assert.doesNotMatch(stage, /function trackPlayerHud\(\) \{\n\s*placePlayerHud\(\);/);
});

test('reduced motion never starts or continues the frame-by-frame HUD tracker', () => {
  assert.match(stage, /function trackPlayerHud\(\) \{[\s\S]*?if \(reducedMotionRequested\(\)\) \{ trackingRequest = 0; return; \}/);
  assert.match(stage, /const poseObserver = new MutationObserver\(mutations => \{[\s\S]*?if \(reducedMotionRequested\(\)\) \{[\s\S]*?centerTargetOverheads\(\);[\s\S]*?return;[\s\S]*?if \(!trackingRequest\) trackingRequest = requestAnimationFrame\(trackPlayerHud\);/);
  assert.match(stage, /reducedMedia\?\.addEventListener\('change', reconcileReducedMotion\);/);
  assert.match(stage, /reducedSettingObserver\.observe\(document\.body, \{ attributes: true, attributeFilter: \['class'\] \}\);/);
  assert.match(stage, /cancelAnimationFrame\(trackingRequest\);\n\s*trackingRequest = 0;\n\s*schedule\(\);\n\s*if \(!next\) trackingRequest = requestAnimationFrame\(trackPlayerHud\);/);
  assert.match(stage, /reducedMedia\?\.removeEventListener\('change', reconcileReducedMotion\);/);
  assert.match(stage, /reducedSettingObserver\.disconnect\(\);/);
});

test('HUD tracker stops after a bounded pose window instead of running every frame', () => {
  assert.match(stage, /const TRACK_WINDOW_MS = battlefield\.tracking\.windowMs;/);
  assert.ok(Number.isFinite(battlefield.tracking.windowMs) && battlefield.tracking.windowMs > 0);
  assert.match(stage, /function trackPlayerHud\(\) \{[\s\S]*?performance\.now\(\) < trackUntil[\s\S]*?\? requestAnimationFrame\(trackPlayerHud\) : 0;/);
  assert.match(stage, /extendTracking\(\);\s*if \(!trackingRequest\) trackingRequest = requestAnimationFrame\(trackPlayerHud\);/);
});

test('combat-layer QA probe validates the sprite pseudo-element shadows, not the removed layer', () => {
  assert.doesNotMatch(qa, /combat-ground-shadow/);
  assert.match(qa, /document\.querySelectorAll\('\.combatant \.sprite'\)\.length >= 1/);
  assert.match(qa, /getComputedStyle\(el, '::before'\)/);
});

test('dead combat-ground-shadow rules are removed from combat-layers.css', () => {
  assert.doesNotMatch(css, /combat-ground-shadow/);
});

test('enemy Inspect expands to a complete 44px target while stopping at the intent', () => {
  assert.match(css, /\.enemy \.combatant-leading > \.combatant-info::before\s*\{[\s\S]*?inset:\s*calc\(-18px \/ var\(--ui-zoom,1\)\) calc\(-11px \/ var\(--ui-zoom,1\)\) calc\(-4px \/ var\(--ui-zoom,1\)\);/);
});

test('responsive formation keeps every rank readout above its body', () => {
  assert.match(stage, /const hudBelow = \(\) => false;/);
});

test('the stage fits the backdrop from the screen and the empty grid, never from living enemies', () => {
  assert.doesNotMatch(stage, /holdFloorShadowTop|mobileFloorShadowTop|floorShadowTop/);
  assert.match(stage, /CombatBackdropInputs\(\{ combatWidth: rect\.width, combatHeight: rect\.height,/);
});

test('the backdrop follows the combat box apart from the formation gate, and is released with the stage', () => {
  assert.match(stage, /const backdropObserver = new ResizeObserver\(scheduleBackdrop\);\s*backdropObserver\.observe\(combatHost\);/);
  assert.match(stage, /backdropObserver\.disconnect\(\);/);
  assert.match(stage, /window\.removeEventListener\('resize', scheduleBackdrop\);/);
  assert.match(stage, /fitCombatBackdrop\(\{ plan, narrow, screenKey: BackdropScreenKey\(\{ canvasWidth: now\.width, canvasHeight: now\.height, narrow,\s*formFactor: document\.documentElement\.dataset\.formFactor, bands: BACKDROP_BAND_VARS\.map\(name => combat\.style\.getPropertyValue\(name\)\) \}\) \}\);/);
  // combatLayout's bands are in the key, the phone's field overlap (which follows the hand's controls) is not.
  assert.match(stage, /const BACKDROP_BAND_VARS = \['--w4-band-hud', '--w4-band-context', '--w4-band-footer'\];/);
  assert.doesNotMatch(stage.slice(stage.indexOf('const BACKDROP_BAND_VARS'), stage.indexOf('const BACKDROP_BAND_VARS') + 200), /field-overlap'/);
  // The field box follows the hand (a phone's controls reserve): the fit takes it from the held grid, never live.
  assert.match(stage, /CombatBackdropInputs\(\{ combatWidth: rect\.width, combatHeight: rect\.height, zoom, grid \}\)/);
  // Held per screen on the fight's layoutState (co-op re-wires the stage), never in a per-mount closure.
  assert.match(stage, /if \(pass\) layoutState\.backdropGrid = HeldBackdropGrid\(layoutState\.backdropGrid,\s*BackdropGridLines\(\{ plan: pass\.plan, zoom, narrow: pass\.narrow, screenKey: pass\.screenKey,/);
  assert.equal(stage.match(/layoutState\.backdropGrid =/g).length, 1, 'only a formation pass stores the lines');
});
