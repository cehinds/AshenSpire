// tools/qa-sandbox.mjs — pre-PR browser QA sandbox (owner, 2026-11-07: "using your
// browser, have a simulated sandbox environment to test changes before the pr and
// comparing to the request, and have a list of what failure looks like and what
// success looks like (acceptance criteria)").
//
//   node tools/qa-sandbox.mjs <acceptance.json> [--out <dir>] [--base <ref>]
//
// Serves the working tree, opens each viewport x scene of the acceptance spec in
// Chromium, runs the scene's actions, screenshots it and evaluates the checks.
// `success` checks must hold; each `failure` check describes what failure looks
// like and must NOT hold. --base <ref> also runs every scene on a throwaway
// `git worktree` of that ref so the report shows before/after side by side.
// Writes report.md, report.json and the PNGs to --out (default qa-sandbox-out/).
// Exit 1 when any check fails. See docs/qa/SANDBOX-QA.md.

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, existsSync, rmSync, mkdtempSync, readFileSync, symlinkSync } from 'node:fs';
import { resolve, join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { ResolveSpecIncludes } from './lib/acceptanceSpecIncludes.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SANDBOX_CONFIG = JSON.parse(
  readFileSync(new URL('./qa-sandbox.json', import.meta.url), 'utf8'),
);

export const CHECK_KINDS = ['visible', 'hidden', 'count', 'text', 'within', 'noOverlap', 'style', 'consoleErrors', 'stamped', 'scrollTop', 'noBrokenImages'];
export const ACTION_KINDS = [
  'click',
  'tap',
  'rightClick',
  'hold',
  'key',
  'wait',
  'stamp',
  'scrollTo',
  'drag',
  'select',
  'fill',
  'reload',
];

// ---------- pure: spec validation ----------

const isStr = (v) => typeof v === 'string' && v.trim() !== '';

/** Returns a list of problems (empty = valid). */
export function validateCheck(check, where) {
  const errs = [];
  if (!check || typeof check !== 'object') return [`${where}: not an object`];
  if (!CHECK_KINDS.includes(check.kind)) return [`${where}: unknown check kind ${JSON.stringify(check.kind)} (one of ${CHECK_KINDS.join(', ')})`];
  if (!isStr(check.label)) errs.push(`${where}: missing label`);
  const need = (...keys) => { for (const k of keys) if (!isStr(check[k])) errs.push(`${where}: ${check.kind} needs a ${k}`); };
  switch (check.kind) {
    case 'visible': case 'hidden': need('selector'); break;
    case 'count': case 'stamped':
      need('selector');
      if (!['min', 'max', 'eq'].some((k) => Number.isFinite(check[k]))) errs.push(`${where}: count needs min, max or eq`);
      for (const k of ['min', 'max', 'eq']) if (check[k] != null && !Number.isFinite(check[k])) errs.push(`${where}: ${k} must be a number`);
      break;
    case 'text':
      need('selector');
      if (!isStr(check.includes) && !isStr(check.matches)) errs.push(`${where}: text needs includes or matches`);
      if (isStr(check.matches)) { try { new RegExp(check.matches); } catch { errs.push(`${where}: matches is not a valid regex`); } }
      break;
    case 'scrollTop': need('selector'); break;
    case 'noBrokenImages': if (check.requiresPath != null && !isStr(check.requiresPath)) errs.push(`${where}: requiresPath must be a path string`); break;
    case 'within': need('selector', 'container'); break;
    case 'noOverlap': need('a', 'b'); break;
    case 'style': need('selector', 'prop'); if (typeof check.equals !== 'string') errs.push(`${where}: style needs equals`); break;
    case 'consoleErrors':
      if (check.max != null && !Number.isFinite(check.max)) errs.push(`${where}: max must be a number`);
      if (check.ignore != null && !(Array.isArray(check.ignore) && check.ignore.every(isStr))) errs.push(`${where}: ignore must be an array of regex strings`);
      break;
  }
  return errs;
}

export function validateAction(action, where) {
  if (!action || typeof action !== 'object') return [`${where}: not an object`];
  const kind = Object.keys(action).find((k) => ACTION_KINDS.includes(k));
  if (!kind) return [`${where}: unknown action (one of ${ACTION_KINDS.join(', ')})`];
  const v = action[kind];
  if ((kind === 'click' || kind === 'tap' || kind === 'rightClick' || kind === 'key' || kind === 'stamp') && !isStr(v)) return [`${where}: ${kind} needs a string`];
  if (kind === 'scrollTo' && !(v && isStr(v.selector) && Number.isFinite(v.top))) return [`${where}: scrollTo needs {selector, top}`];
  if (kind === 'drag' && !(v && isStr(v.from) && isStr(v.to))) return [`${where}: drag needs {from, to} selectors`];
  if (kind === 'fill' && !(v && isStr(v.selector) && (typeof v.text === 'string' || isStr(v.textFile)))) return [`${where}: fill needs {selector, text} or {selector, textFile}`];
  if (kind === 'select' && !(v && isStr(v.selector) && isStr(v.value))) return [`${where}: select needs {selector, value}`];
  if (kind === 'reload' && !isStr(v)) return [`${where}: reload needs the selector to wait for`];
  if (kind === 'wait' && !(v && Number.isFinite(v.ms))) return [`${where}: wait needs {ms}`];
  if (kind === 'hold' && !(v && isStr(v.selector) && Number.isFinite(v.ms))) return [`${where}: hold needs {selector, ms}`];
  if (kind === 'hold' && v.position != null && !['x', 'y'].every(axis => Number.isFinite(v.position[axis]) && v.position[axis] >= 0 && v.position[axis] <= 1)) return [`${where}: hold position needs x and y fractions between 0 and 1`];
  return [];
}

// A fill's textFile is read as its text, from a path relative to the spec file.
export function ResolveTextFiles(spec, specDir)
{
  for (const scene of spec?.scenes ?? [])
  {
    for (const action of scene?.actions ?? [])
    {
      const fill = action?.fill;
      if (!isStr(fill?.textFile))
      {
        continue;
      }
      fill.text = readFileSync(resolve(specDir, fill.textFile), 'utf8');
    }
  }
  return spec;
}

export function validateSpec(spec) {
  const errs = [];
  if (!spec || typeof spec !== 'object') return ['spec is not an object'];
  if (!isStr(spec.request)) errs.push('missing request (the owner\'s exact words)');
  if (spec.editorWrite != null && typeof spec.editorWrite !== 'boolean')
  {
    errs.push('editorWrite must be true or false');
  }
  if (!Array.isArray(spec.viewports) || !spec.viewports.length) errs.push('viewports must be a non-empty array');
  else spec.viewports.forEach((v, i) => {
    if (!isStr(v?.name) || !(v.width > 0) || !(v.height > 0)) errs.push(`viewports[${i}]: needs name, width, height`);
  });
  if (!Array.isArray(spec.scenes) || !spec.scenes.length) errs.push('scenes must be a non-empty array');
  else spec.scenes.forEach((s, i) => {
    const w = `scenes[${i}]`;
    if (!isStr(s?.name)) errs.push(`${w}: missing name`);
    if (!isStr(s?.url)) errs.push(`${w}: missing url`);
    if (s?.seedStorage != null && (typeof s.seedStorage !== 'object' || Array.isArray(s.seedStorage) || Object.values(s.seedStorage).some((v) => typeof v !== 'string'))) errs.push(`${w}: seedStorage must be an object of string values`);
    if (s?.ready != null && !isStr(s.ready)) errs.push(`${w}: ready must be a selector string`);
    if (s?.requests != null && (!Array.isArray(s.requests) || s.requests.some((r) => !isStr(r?.url) || (r.method != null && !isStr(r.method)) || (r.expect != null && typeof r.expect !== 'object')))) errs.push(`${w}: requests must be an array of { url, method?, json?, expect? }`);
    (s?.actions || []).forEach((a, j) => errs.push(...validateAction(a, `${w}.actions[${j}]`)));
    for (const group of ['success', 'failure']) {
      if (s?.[group] != null && !Array.isArray(s[group])) { errs.push(`${w}.${group} must be an array`); continue; }
      (s?.[group] || []).forEach((c, j) => errs.push(...validateCheck(c, `${w}.${group}[${j}]`)));
    }
    if (!(s?.success || []).length) errs.push(`${w}: needs at least one success check`);
  });
  return errs;
}

// ---------- pure: check evaluation ----------

const within = (b, c, tol = 0.5) => b.x >= c.x - tol && b.y >= c.y - tol && b.x + b.width <= c.x + c.width + tol && b.y + b.height <= c.y + c.height + tol;
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Does the check HOLD, given the facts the page probe collected for it?
 * Returns { holds, detail }. Pure: no DOM, no browser.
 */
export function evaluateCheck(check, facts) {
  switch (check.kind) {
    case 'visible': return { holds: !!facts.visible, detail: facts.visible ? 'visible' : (facts.count ? 'present but not visible' : 'not found') };
    case 'hidden': return { holds: !facts.visible, detail: facts.visible ? 'is visible' : 'hidden or absent' };
    // `stamped`: how many nodes matching the selector still carry the mark an earlier `stamp` action put on them (an
    // expando, not an attribute, so a redraw that rewrites attributes cannot fake it). A node that was rebuilt lost it.
    case 'count': case 'stamped': {
      const n = facts.count;
      const ok = (check.eq == null || n === check.eq) && (check.min == null || n >= check.min) && (check.max == null || n <= check.max);
      return { holds: ok, detail: `count ${n}` };
    }
    case 'text': {
      const texts = facts.texts || [];
      if (!texts.length) return { holds: false, missing: true, detail: `${check.selector} not found` };
      const ok = texts.some((t) => (check.includes != null ? t.includes(check.includes) : new RegExp(check.matches).test(t)));
      return { holds: ok, detail: `text ${JSON.stringify(texts[0].slice(0, 60))}` };
    }
    case 'within': {
      if (!facts.box) return { holds: false, missing: true, detail: `${check.selector} not found` };
      if (!facts.container) return { holds: false, missing: true, detail: `${check.container} not found` };
      const ok = within(facts.box, facts.container);
      return { holds: ok, detail: ok ? 'inside' : `outside by box ${fmt(facts.box)} vs ${fmt(facts.container)}` };
    }
    case 'noOverlap': {
      if (!facts.a || !facts.b) return { holds: false, missing: true, detail: `${!facts.a ? check.a : check.b} not found` };
      const hit = overlaps(facts.a, facts.b);
      return { holds: !hit, detail: hit ? `overlap ${fmt(facts.a)} / ${fmt(facts.b)}` : 'apart' };
    }
    // `scrollTop {selector, min}`: the first match is scrolled at least `min` px (a redraw that rebuilt its list resets it to 0).
    case 'scrollTop':
      if (facts.value == null) return { holds: false, missing: true, detail: `${check.selector} not found` };
      return { holds: facts.value >= (check.min ?? 1), detail: `scrollTop ${Math.round(facts.value)}` };
    case 'style':
      if (facts.value == null) return { holds: false, missing: true, detail: `${check.selector} not found` };
      return { holds: facts.value === check.equals, detail: `${check.prop} = ${JSON.stringify(facts.value)}` };
    // `noBrokenImages {requiresPath?}`: every loaded <img> has pixels. When `requiresPath` (repo-relative) is absent the
    // art is not fetched, so the check is skipped and says why instead of failing on files no run can serve.
    case 'noBrokenImages': {
      if (facts.skipped) return { holds: true, detail: `skipped: ${check.requiresPath} is absent, so the art is not fetched here` };
      return { holds: facts.broken.length === 0, detail: facts.broken.length ? `${facts.broken.length} broken image(s): ${facts.broken[0]}` : `${facts.total} images, none broken` };
    }
    case 'consoleErrors': {
      // `ignore`: regex strings for known browser-policy noise (e.g. a blocked navigator.vibrate) that is not a page fault
      const skip = (check.ignore || []).map((r) => new RegExp(r));
      const errs = (facts.errors || []).filter((e) => !skip.some((r) => r.test(e)));
      const max = check.max ?? 0;
      return { holds: errs.length <= max, detail: errs.length ? `${errs.length} error(s): ${errs[0].slice(0, 80)}` : 'none' };
    }
    default: return { holds: false, detail: `unknown kind ${check.kind}` };
  }
}
const fmt = (b) => `[${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}]`;

/**
 * A success check passes when it holds. A failure check ("what failure looks
 * like") passes when it does NOT hold; one that holds is a FAIL.
 */
export function verdict(group, evaluated) {
  // a selector that matches nothing is a broken check, not a passing one, in either group
  if (evaluated.missing) return { pass: false, detail: `check broken: ${evaluated.detail}` };
  const pass = group === 'success' ? evaluated.holds : !evaluated.holds;
  return { pass, detail: group === 'failure' ? (evaluated.holds ? `FAILURE PRESENT: ${evaluated.detail}` : `absent (${evaluated.detail})`) : evaluated.detail };
}

// ---------- report ----------

export function renderReport(report) {
  const L = [];
  L.push('# QA sandbox report', '', '## Request', '', `> ${report.request}`, '');
  const t = report.totals;
  L.push(`**Result: ${t.fail ? 'FAIL' : 'PASS'}** (${t.pass} passed, ${t.fail} failed)${report.base ? `; before = \`${report.base}\`` : ''}`, '');
  for (const run of report.runs) {
    L.push(`## ${run.viewport} / ${run.scene}`, '');
    if (run.error) L.push(`Scene error: ${run.error}`, '');
    L.push('| Group | Check | After (this tree) |' + (report.base ? ' Before (base) |' : ''), '| --- | --- | --- |' + (report.base ? ' --- |' : ''));
    run.after.checks.forEach((c, i) => {
      const cell = (r) => (r ? `${r.pass ? 'PASS' : 'FAIL'} ${r.detail}`.replace(/\|/g, '/') : '-');
      L.push(`| ${c.group} | ${c.label.replace(/\|/g, '/')} | ${cell(c)} |` + (report.base ? ` ${cell(run.before?.checks[i])} |` : ''));
    });
    L.push('', 'Screenshots:', '', `- after: \`${run.after.screenshot}\``);
    if (run.before) L.push(`- before: \`${run.before.screenshot}\``);
    L.push('', `![after](${run.after.screenshot})`);
    if (run.before) L.push(`![before](${run.before.screenshot})`);
    L.push('');
  }
  return L.join('\n');
}

// ---------- browser side ----------

async function collectFacts(page, check, consoleErrors) {
  if (check.kind === 'consoleErrors') return { errors: consoleErrors };
  if (check.kind === 'noBrokenImages' && check.requiresPath && !existsSync(join(ROOT, check.requiresPath))) return { skipped: true };
  return page.evaluate(({ check }) => {
    const vis = (el) => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      if (!(r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden')) return false;
      for (let a = el; a && a.nodeType === 1; a = a.parentElement) if (+getComputedStyle(a).opacity === 0) return false;
      return true;
    };
    const all = (sel) => [...document.querySelectorAll(sel)];
    const first = (sel) => all(sel).find(vis) || all(sel)[0] || null;
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
    switch (check.kind) {
      case 'visible': case 'hidden': { const els = all(check.selector); return { count: els.length, visible: els.some(vis) }; }
      case 'count': return { count: all(check.selector).filter(vis).length };
      case 'scrollTop': { const e = document.querySelector(check.selector); return { value: e ? e.scrollTop : null }; }
      case 'stamped': return { count: all(check.selector).filter((e) => e.__qaStamp === true).length };
      case 'noBrokenImages': { const images = [...document.images].filter((e) => e.complete); return { total: images.length, broken: images.filter((e) => e.naturalWidth === 0).map((e) => e.src) }; }
      case 'text': return { texts: all(check.selector).map((e) => (e.textContent || '').trim()) };
      case 'within': return { box: box(first(check.selector)), container: box(first(check.container)) };
      case 'noOverlap': return { a: box(first(check.a)), b: box(first(check.b)) };
      case 'style': { const e = first(check.selector); return { value: e ? getComputedStyle(e)[check.prop] ?? getComputedStyle(e).getPropertyValue(check.prop) : null }; }
    }
    return {};
  }, { check });
}

async function runDragAction(page, drag)
{
  const timeout = SANDBOX_CONFIG.actionTimeoutMs;
  const fromElement = await page.waitForSelector(drag.from, { timeout });
  const usesHtml5Drag = await fromElement.evaluate(
    (element, selector) => Boolean(element.closest(selector)),
    SANDBOX_CONFIG.draggableSelector,
  );
  if (usesHtml5Drag)
  {
    await page.dragAndDrop(drag.from, drag.to);
    return;
  }
  const fromBox = await fromElement.boundingBox();
  const toElement = await page.waitForSelector(drag.to, { timeout });
  const toBox = await toElement.boundingBox();
  const ratio = SANDBOX_CONFIG.centerRatio;
  await page.mouse.move(
    fromBox.x + fromBox.width * ratio,
    fromBox.y + fromBox.height * ratio,
  );
  await page.mouse.down();
  await page.mouse.move(
    toBox.x + toBox.width * ratio,
    toBox.y + toBox.height * ratio,
    { steps: SANDBOX_CONFIG.dragSteps },
  );
  await page.mouse.up();
}

async function runReloadAction(page, selector)
{
  await page.reload();
  await page.waitForSelector(selector, {
    state: SANDBOX_CONFIG.attachedState,
    timeout: SANDBOX_CONFIG.reloadTimeoutMs,
  });
}

async function runScrollToAction(page, scrollTo)
{
  await page.evaluate(({ selector, top }) =>
  {
    const element = document.querySelector(selector);
    if (element)
    {
      element.scrollTop = top;
    }
  }, scrollTo);
}

async function runHoldAction(page, hold)
{
  const timeout = SANDBOX_CONFIG.actionTimeoutMs;
  const element = await page.waitForSelector(hold.selector, { timeout });
  const box = await element.boundingBox();
  const ratio = SANDBOX_CONFIG.centerRatio;
  const position = hold.position || {
    x: ratio,
    y: ratio,
  };
  await page.mouse.move(
    box.x + box.width * position.x,
    box.y + box.height * position.y,
  );
  await page.mouse.down();
  await page.waitForTimeout(hold.ms);
  await page.mouse.up();
}

async function runActions(page, actions)
{
  const timeout = SANDBOX_CONFIG.actionTimeoutMs;
  for (const action of actions || [])
  {
    if (action.stamp)
    {
      await page.evaluate((selector) =>
      {
        for (const element of document.querySelectorAll(selector))
        {
          element.__qaStamp = true;
        }
      }, action.stamp);
    }
    else if (action.drag)
    {
      await runDragAction(page, action.drag);
    }
    else if (action.reload)
    {
      await runReloadAction(page, action.reload);
    }
    else if (action.scrollTo)
    {
      await runScrollToAction(page, action.scrollTo);
    }
    else if (action.fill)
    {
      await page.fill(action.fill.selector, action.fill.text, { timeout });
    }
    else if (action.select)
    {
      await page.selectOption(action.select.selector, action.select.value, { timeout });
    }
    else if (action.click)
    {
      await page.click(action.click, { timeout });
    }
    else if (action.rightClick)
    {
      await page.click(action.rightClick, {
        button: SANDBOX_CONFIG.rightMouseButton,
        timeout,
      });
    }
    else if (action.tap)
    {
      await page
        .tap(action.tap, { timeout })
        .catch(() => page.click(action.tap, { timeout }));
    }
    else if (action.hold)
    {
      await runHoldAction(page, action.hold);
    }
    else if (action.key)
    {
      await page.keyboard.press(action.key);
    }
    else if (action.wait)
    {
      await page.waitForTimeout(action.wait.ms);
    }
  }
}

// '?shot=...' (or '') targets the game's index.html; a path ('/tools/x/index.html') is served as is.
export function sceneUrl(baseUrl, url = '') {
  return url.startsWith('/') ? new URL(url, baseUrl).href : `${baseUrl}/index.html${url}`;
}

// editorWrite turns on the local Game content API for Score Studio scenes; actions never click Save.
function serveOptions(root, spec)
{
  return {
    root,
    port: 0,
    open: false,
    quiet: true,
    host: '127.0.0.1',
    editorWrite: spec.editorWrite === true,
  };
}

// scene.requests [{url, method?, json?}]: same-origin requests sent before the page loads, to put the
// local server in a state the scene needs (a project overlay built or switched off). Null when all answered ok.
// expect {includes: [text], excludes: [text], matches: [regex source]} tested on a request's answer; null when it holds.
function requestExpectation(expect, body) {
  for (const text of expect?.includes || []) if (!body.includes(text)) return `answer lacks ${text}`;
  for (const text of expect?.excludes || []) if (body.includes(text)) return `answer holds ${text}`;
  for (const source of expect?.matches || []) if (!new RegExp(source).test(body)) return `answer does not match ${source}`;
  return null;
}

async function sendSceneRequests(ctx, baseUrl, scene) {
  const origin = new URL(baseUrl).origin;
  for (const request of scene.requests || []) {
    const answer = await ctx.request.fetch(sceneUrl(baseUrl, request.url), {
      method: request.method || (request.json === undefined ? 'GET' : 'POST'),
      headers: { origin, 'content-type': 'application/json' },
      data: request.json === undefined ? undefined : JSON.stringify(request.json),
      timeout: 120000,
    });
    const body = await answer.text();
    if (!answer.ok()) return `request ${request.url} answered ${answer.status()}: ${body.slice(0, 300)}`;
    const wrong = requestExpectation(request.expect, body);
    if (wrong) return `request ${request.url}: ${wrong}`;
  }
  return null;
}

async function runScene(browser, baseUrl, viewport, scene, shotPath) {
  const ctx = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: 1, hasTouch: viewport.width < 600 });
  // scene.seedStorage {key: string}: localStorage entries written once, before the game's first script runs.
  if (scene.seedStorage) await ctx.addInitScript((seed) => { try { if (localStorage.getItem('__qa_seeded') == null) { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); localStorage.setItem('__qa_seeded', '1'); } } catch { /* blocked storage */ } }, scene.seedStorage);
  const page = await ctx.newPage();
  const consoleErrors = [];
  const requestFailure = await sendSceneRequests(ctx, baseUrl, scene);
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(String(e.message || e)));
  let error = requestFailure;
  try {
    if (error) throw new Error(error);
    await page.goto(sceneUrl(baseUrl, scene.url), { waitUntil: 'networkidle', timeout: 60000 });
    if (scene.ready) await page.waitForSelector(scene.ready, { state: 'attached', timeout: 30000 });
    await page.waitForTimeout(scene.settleMs ?? 1200);
    await runActions(page, scene.actions);
    await page.waitForTimeout(300);
  } catch (e) { error = String(e.message || e).split('\n')[0]; }
  mkdirSync(dirname(shotPath), { recursive: true });
  await page.screenshot({ path: shotPath }).catch(() => {});
  const checks = [];
  for (const group of ['success', 'failure']) {
    for (const check of scene[group] || []) {
      let v;
      try { v = verdict(group, evaluateCheck(check, await collectFacts(page, check, consoleErrors))); }
      catch (e) { v = { pass: false, detail: `probe error: ${String(e.message).split('\n')[0]}` }; }
      checks.push({ group, label: check.label, kind: check.kind, ...v });
    }
  }
  await ctx.close();
  return { error, checks, screenshot: null };
}

// ---------- main ----------

function parseArgs(argv) {
  const o = { spec: null, out: 'qa-sandbox-out', base: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') o.out = argv[++i];
    else if (argv[i] === '--base') o.base = argv[++i];
    else if (!o.spec) o.spec = argv[i];
    else throw new Error(`unexpected argument ${argv[i]}`);
  }
  if (!o.spec) throw new Error('usage: node tools/qa-sandbox.mjs <acceptance.json> [--out <dir>] [--base <ref>]');
  return o;
}

// A spec may keep the owner's long request in its own JSON file (`requestFile`, beside the spec).
function readSpec(specPath)
{
  const spec = JSON.parse(readFileSync(specPath, 'utf8'));
  if (typeof spec.requestFile !== 'string')
  {
    return spec;
  }
  const requestPath = resolve(dirname(specPath), spec.requestFile);
  const { request } = JSON.parse(readFileSync(requestPath, 'utf8'));
  return {
    ...spec,
    request,
  };
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function main(argv) {
  const opts = parseArgs(argv);
  const specPath = resolve(opts.spec);
  const included = ResolveSpecIncludes(readSpec(specPath), specPath);
  const spec = ResolveTextFiles(included, dirname(specPath));
  const problems = validateSpec(spec);
  if (problems.length) { console.error('qa-sandbox: invalid acceptance spec:\n  ' + problems.join('\n  ')); return 2; }

  const outDir = resolve(opts.out);
  mkdirSync(outDir, { recursive: true });
  const { serve } = await import('./serve.mjs');
  if (spec.editorWrite === true) {
    // Ship from Studio only lists its edits here; a browser test must never push or open a PR.
    const { CONTENT_API } = await import('./content-editor-config.mjs');
    process.env[CONTENT_API.ship.dryRunVariable] = '1';
  }
  const require = createRequire(import.meta.url);
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright/index.js')); }

  let browser = null, after = null, before = null, worktree = null, tmpRoot = null;
  try {
    if (opts.base) {
      tmpRoot = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'qa-base-'));
      worktree = join(tmpRoot, 'tree');
      execFileSync('git', ['worktree', 'add', '--detach', worktree, opts.base], { cwd: ROOT, stdio: 'pipe' });
      // the art packs live in the untracked .art-cache; share it so the base tree draws the same art
      if (existsSync(join(ROOT, '.art-cache'))) symlinkSync(join(ROOT, '.art-cache'), join(worktree, '.art-cache'), 'junction');
      before = await serve(serveOptions(worktree, spec));
    }
    after = await serve(serveOptions(ROOT, spec));
    // CHROME or CHROME_PATH picks a local browser; unset keeps Playwright's own Chromium.
    browser = await chromium.launch({
      executablePath: process.env.CHROME || process.env.CHROME_PATH || undefined,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    });
    const urlOf = (s) => s.url.replace(/\/$/, '');
    const runs = [];
    for (const vp of spec.viewports) {
      for (const scene of spec.scenes) {
        const stem = `${slug(vp.name)}-${slug(scene.name)}`;
        const run = { viewport: vp.name, scene: scene.name, error: null };
        const a = await runScene(browser, urlOf(after), vp, scene, join(outDir, `${stem}-after.png`));
        a.screenshot = `${stem}-after.png`; run.after = a; run.error = a.error;
        if (before) {
          const b = await runScene(browser, urlOf(before), vp, scene, join(outDir, `${stem}-before.png`));
          b.screenshot = `${stem}-before.png`; run.before = b;
        }
        runs.push(run);
      }
    }
    const all = runs.flatMap((r) => r.after.checks);
    const report = {
      request: spec.request, base: opts.base, generatedAt: new Date().toISOString(),
      totals: { pass: all.filter((c) => c.pass).length, fail: all.filter((c) => !c.pass).length },
      runs: runs.map((r) => ({ ...r, after: r.after, before: r.before })),
    };
    // a scene that could not run (timeout) fails even if all its checks happened to hold
    for (const r of runs) if (r.error) { report.totals.fail += 1; }
    writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    writeFileSync(join(outDir, 'report.md'), renderReport(report));
    console.log(`qa-sandbox: ${report.totals.pass} passed, ${report.totals.fail} failed; report at ${relative(process.cwd(), join(outDir, 'report.md')) || 'report.md'}`);
    return report.totals.fail ? 1 : 0;
  } finally {
    try { await browser?.close(); } catch { /* closing */ }
    for (const s of [after, before]) { try { s?.server?.close(); } catch { /* closing */ } }
    if (worktree) {
      try { execFileSync('git', ['worktree', 'remove', '--force', worktree], { cwd: ROOT, stdio: 'pipe' }); } catch { /* removed below */ }
      try { execFileSync('git', ['worktree', 'prune'], { cwd: ROOT, stdio: 'pipe' }); } catch { /* best effort */ }
    }
    if (tmpRoot && existsSync(tmpRoot)) rmSync(tmpRoot, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) =>
    {
      console.error(`${SANDBOX_CONFIG.errorPrefix}${error.message}`);
      process.exit(SANDBOX_CONFIG.exitCodes.error);
    },
  );
}
