// tests/qa-sandbox.test.mjs — the pure parts of tools/qa-sandbox.mjs (spec
// validation, check evaluation). No browser. Run: node --test tests/qa-sandbox.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { validateSpec, validateCheck, validateAction, evaluateCheck, verdict, renderReport, sceneUrl, ResolveTextFiles } from '../tools/qa-sandbox.mjs';
import { ResolveSpecIncludes } from '../tools/lib/acceptanceSpecIncludes.mjs';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import BROKEN_IMAGES from './fixtures/qa-sandbox-broken-images.json' with { type: 'json' };

const scene = (extra = {}) => ({ name: 's', url: '?shot=combat', success: [{ kind: 'visible', label: 'v', selector: '.x' }], ...extra });
const spec = (extra = {}) => ({ request: 'make it so', viewports: [{ name: 'desktop', width: 1280, height: 800 }], scenes: [scene()], ...extra });

test('a well-formed spec is valid', () => assert.deepEqual(validateSpec(spec()), []));
test('holds may target a body point but cannot drift outside the selected element', () => {
  const held = position => spec({ scenes: [scene({ actions: [{ hold: { selector: '.sprite', ms: 800, position } }] })] });
  assert.deepEqual(validateSpec(held({ x: .5, y: .6 })), []);
  for (const position of [{ x: -1, y: .5 }, { x: .5, y: 2 }, { x: '0.5', y: .5 }, { x: .5 }, false]) {
    assert.match(validateSpec(held(position)).join(), /hold position/);
  }
});
test('a missing request is rejected', () => assert.match(validateSpec(spec({ request: '' })).join('\n'), /missing request/));
test('an unknown check kind is rejected', () => {
  const errs = validateSpec(spec({ scenes: [scene({ failure: [{ kind: 'sparkles', label: 'x', selector: '.a' }] })] }));
  assert.match(errs.join('\n'), /unknown check kind "sparkles"/);
});
test('a missing selector is rejected', () => {
  assert.match(validateCheck({ kind: 'visible', label: 'l' }, 'c').join(), /needs a selector/);
  assert.match(validateCheck({ kind: 'within', label: 'l', selector: '.a' }, 'c').join(), /needs a container/);
  assert.match(validateCheck({ kind: 'noOverlap', label: 'l', a: '.a' }, 'c').join(), /needs a b/);
});
test('count needs a bound; text needs includes or matches', () => {
  assert.match(validateCheck({ kind: 'count', label: 'l', selector: '.a' }, 'c').join(), /min, max or eq/);
  assert.match(validateCheck({ kind: 'text', label: 'l', selector: '.a' }, 'c').join(), /includes or matches/);
});
test('a scene with no success check, or a bad action, is rejected', () => {
  assert.match(validateSpec(spec({ scenes: [scene({ success: [] })] })).join('\n'), /at least one success/);
  assert.match(validateSpec(spec({ scenes: [scene({ actions: [{ dance: 1 }] })] })).join('\n'), /unknown action/);
});

test('editorWrite must be a boolean', () => {
  assert.match(validateSpec(spec({ editorWrite: 'yes' })).join(), /editorWrite must be/);
  assert.doesNotMatch(validateSpec(spec({ editorWrite: true })).join(), /editorWrite/);
});
test('fill needs a selector and text; select needs a selector and a value', () => {
  assert.deepEqual(validateAction({ fill: { selector: '.a', text: '' } }, 'a'), []);
  assert.match(validateAction({ fill: { selector: '.a' } }, 'a').join(), /fill needs/);
  assert.deepEqual(validateAction({ select: { selector: '.a', value: 'b' } }, 'a'), []);
  assert.match(validateAction({ select: { value: 'b' } }, 'a').join(), /select needs/);
});

const B = (x, y, width, height) => ({ x, y, width, height });
test('visible / hidden', () => {
  assert.equal(evaluateCheck({ kind: 'visible' }, { count: 1, visible: true }).holds, true);
  assert.equal(evaluateCheck({ kind: 'visible' }, { count: 0, visible: false }).holds, false);
  assert.equal(evaluateCheck({ kind: 'hidden' }, { count: 0, visible: false }).holds, true);
});
test('count bounds', () => {
  const c = { kind: 'count', min: 2, max: 5 };
  assert.equal(evaluateCheck(c, { count: 1 }).holds, false);
  assert.equal(evaluateCheck(c, { count: 3 }).holds, true);
  assert.equal(evaluateCheck({ kind: 'count', eq: 0 }, { count: 0 }).holds, true);
});
test('text includes and matches', () => {
  assert.equal(evaluateCheck({ kind: 'text', includes: 'HP' }, { texts: ['HP 10/20'] }).holds, true);
  assert.equal(evaluateCheck({ kind: 'text', matches: '^\\d+$' }, { texts: ['12'] }).holds, true);
  assert.equal(evaluateCheck({ kind: 'text', includes: 'x' }, { texts: [] }).holds, false);
});
test('within uses bounding boxes', () => {
  const c = { kind: 'within', selector: '.a', container: '.b' };
  assert.equal(evaluateCheck(c, { box: B(10, 10, 50, 20), container: B(0, 0, 100, 100) }).holds, true);
  assert.equal(evaluateCheck(c, { box: B(90, 10, 50, 20), container: B(0, 0, 100, 100) }).holds, false);
  assert.equal(evaluateCheck(c, { box: null, container: B(0, 0, 1, 1) }).holds, false);
});
test('noOverlap uses bounding boxes', () => {
  const c = { kind: 'noOverlap', a: '.a', b: '.b' };
  assert.equal(evaluateCheck(c, { a: B(0, 0, 10, 10), b: B(10, 0, 10, 10) }).holds, true);
  assert.equal(evaluateCheck(c, { a: B(0, 0, 10, 10), b: B(5, 5, 10, 10) }).holds, false);
});
test('style and consoleErrors', () => {
  assert.equal(evaluateCheck({ kind: 'style', prop: 'display', equals: 'flex' }, { value: 'flex' }).holds, true);
  assert.equal(evaluateCheck({ kind: 'consoleErrors', max: 0 }, { errors: [] }).holds, true);
  assert.equal(evaluateCheck({ kind: 'consoleErrors', max: 0 }, { errors: ['boom'] }).holds, false);
});
test('a failure check that holds is a FAIL; one that does not hold passes', () => {
  assert.equal(verdict('failure', { holds: true, detail: 'x' }).pass, false);
  assert.equal(verdict('failure', { holds: false, detail: 'x' }).pass, true);
  assert.equal(verdict('success', { holds: true, detail: 'x' }).pass, true);
});
test('the report leads with the request and lists PASS/FAIL', () => {
  const md = renderReport({ request: 'REQ', base: null, totals: { pass: 1, fail: 1 }, runs: [{ viewport: 'd', scene: 's', after: { screenshot: 'a.png', checks: [{ group: 'success', label: 'L1', pass: true, detail: 'ok' }, { group: 'failure', label: 'L2', pass: false, detail: 'FAILURE PRESENT' }] } }] });
  assert.match(md, /^# QA sandbox report\n\n## Request\n\n> REQ/);
  assert.match(md, /PASS ok/); assert.match(md, /FAIL FAILURE PRESENT/); assert.match(md, /Result: FAIL/);
});

test('the shipped example spec is valid', async () => {
  const { readFileSync } = await import('node:fs');
  const ex = JSON.parse(readFileSync(new URL('../docs/qa/acceptance.example.json', import.meta.url), 'utf8'));
  assert.deepEqual(validateSpec(ex), []);
});

test(BROKEN_IMAGES.title, () => {
  const check = BROKEN_IMAGES.check;
  assert.equal(evaluateCheck(check, BROKEN_IMAGES.skippedFacts).holds, true);
  assert.match(evaluateCheck(check, BROKEN_IMAGES.skippedFacts).detail, new RegExp(BROKEN_IMAGES.skippedDetail));
  assert.equal(evaluateCheck(check, BROKEN_IMAGES.cleanFacts).holds, true);
  assert.equal(evaluateCheck(check, BROKEN_IMAGES.brokenFacts).holds, false);
});

test('consoleErrors ignores listed noise', () => {
  const c = { kind: 'consoleErrors', max: 0, ignore: ['navigator\\.vibrate'] };
  assert.equal(evaluateCheck(c, { errors: ['Blocked call to navigator.vibrate'] }).holds, true);
  assert.equal(evaluateCheck(c, { errors: ['Blocked call to navigator.vibrate', 'TypeError: x'] }).holds, false);
  assert.match(validateCheck({ kind: 'consoleErrors', label: 'l', ignore: 'x' }, 'c').join(), /ignore must be/);
});

test('a missing element is a broken check in either group', () => {
  for (const [check, facts] of [
    [{ kind: 'noOverlap', a: '.a', b: '.b' }, { a: null, b: { x: 0, y: 0, width: 1, height: 1 } }],
    [{ kind: 'within', selector: '.a', container: '.c' }, { box: null, container: null }],
    [{ kind: 'style', selector: '.a', prop: 'color', equals: 'red' }, { value: null }],
    [{ kind: 'text', selector: '.a', includes: 'x' }, { texts: [] }],
  ]) {
    for (const g of ['success', 'failure']) {
      const v = verdict(g, evaluateCheck(check, facts));
      assert.equal(v.pass, false, `${check.kind}/${g}`);
      assert.match(v.detail, /check broken/);
    }
  }
});

test('count rejects non-numeric bounds', () => {
  assert.ok(validateCheck({ kind: 'count', label: 'x', selector: '.a', min: 1, eq: '3' }, 'c').some((e) => /eq must be a number/.test(e)));
});

test('sceneUrl: query targets index.html, a path is served as is', () => {
  assert.equal(sceneUrl('http://127.0.0.1:9', '?shot=combat'), 'http://127.0.0.1:9/index.html?shot=combat');
  assert.equal(sceneUrl('http://127.0.0.1:9', '/tools/hud-component-studio/index.html'), 'http://127.0.0.1:9/tools/hud-component-studio/index.html');
});

// Reads a spec file and resolves its includes, the way qa-sandbox loads one.
function includedSpec(specPath)
{
  const raw = JSON.parse(readFileSync(specPath, 'utf8'));
  return ResolveSpecIncludes(raw, specPath);
}

test('a spec includes shared JSON files', () =>
{
  const specUrl = new URL('../docs/qa/acceptance.class-buffs.json', import.meta.url);
  const loaded = includedSpec(fileURLToPath(specUrl));
  const firstScene = loaded.scenes[0];
  const sharedUrl = new URL('../docs/qa/shared/studio-open-menu-view.json', import.meta.url);
  const openMenuSteps = JSON.parse(readFileSync(fileURLToPath(sharedUrl), 'utf8'));
  assert.equal(firstScene.actions[0].click, openMenuSteps[0].click);
  assert.ok(firstScene.success.some((check) => check.kind === 'consoleErrors'));
  assert.ok(firstScene.failure.some((check) => check.kind === 'visible'));
});

test('a spec include cycle is refused and names the cycle', () =>
{
  const specUrl = new URL('./fixtures/acceptance-include-cycle/spec.json', import.meta.url);
  const specPath = fileURLToPath(specUrl);
  const cyclePattern = /include cycle: .*cycle-a\.json -> .*cycle-a\.json/;
  assert.throws(() => includedSpec(specPath), cyclePattern);
});

test('a spec include outside the repository is refused', () =>
{
  const folder = mkdtempSync(join(tmpdir(), 'qa-include-'));
  const specPath = join(folder, 'spec.json');
  const outsideSpec = {
    request: 'outside',
    scenes: {
      $include: 'inner.json',
    },
  };
  writeFileSync(specPath, JSON.stringify(outsideSpec));
  try
  {
    assert.throws(() => includedSpec(specPath), /include outside the repository/);
  }
  finally
  {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a fill reads its text from a textFile next to the spec', () =>
{
  const folder = mkdtempSync(join(tmpdir(), 'qa-fill-'));
  const fileName = 'entry.json';
  const fileText = `${JSON.stringify({ id: 'ward' }, null, 2)}
`;
  writeFileSync(join(folder, fileName), fileText);
  const fill = {
    selector: 'textarea',
    textFile: fileName,
  };
  const filled = spec({ scenes: [scene({ actions: [{ fill }] })] });
  assert.deepEqual(validateSpec(filled), []);
  ResolveTextFiles(filled, folder);
  assert.equal(filled.scenes[0].actions[0].fill.text, fileText);
});
