// tests/serve-watch.test.mjs — tools/serve.mjs --watch (live reload).
//
// Starts the real server as a child process on a throwaway copy of a minimal
// tree, so nothing here touches the checkout. Covers: a file change arrives as
// `event: reload` within 2 s (with recursive fs.watch and with the
// per-directory fallback); a failed build arrives as `event: error` with the
// stderr tail and no reload; index.html carries the listener only in watch
// mode; and without --watch the served index.html is byte-identical to the
// file on disk and the event stream does not exist.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  renameSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  buildToolFor,
  buildToolsFor,
  reloadLabel,
  StudioSaveDir,
} from '../tools/serve.mjs';
import { GameContentDir } from '../tools/lib/gamePaths.mjs';

const SERVE = fileURLToPath(new URL('../tools/serve.mjs', import.meta.url));
const studioSaveFileNames = Object.freeze([
  'cards.json',
  'artLayers.json',
  'templates.json',
]);
const contentBuildTool = 'content-build.mjs';
const buildLogLine = 'content-build';
const buildLogName = 'build.log';
const toolsFolder = 'tools';
const gameSourceFile = 'games/ashenspire/content/cards.json';
const pathSeparator = '/';
const emptyJson = '{}\n';
const reloadEvent = 'reload';
const textEncoding = 'utf8';
const quietWindowMs = 800;
const reloadWaitMs = 3000;
const INDEX = '<!doctype html>\n<html><head><meta charset="utf-8"><title>t</title></head>\n<body><p>hello</p></body></html>\n';
const cleanups = [];
after(() => { for (const fn of cleanups.reverse()) { try { fn(); } catch { /* already gone */ } } });

test('a reload is labelled by the last file in the batch, never by a directory Windows reports alongside it', () => {
  const root = makeTree();
  mkdirSync(join(root, 'src', 'later'));
  writeFileSync(join(root, 'src', 'later', 'y.js'), 'export const y = 1;\n');
  // Windows: writing y.js also reports its directory as changed, after the file.
  assert.equal(reloadLabel(root, ['src/later/y.js', 'src/later']), 'src/later/y.js');
  assert.equal(reloadLabel(root, ['src/later', 'src/later/y.js']), 'src/later/y.js');
  assert.equal(reloadLabel(root, ['src/later/gone.js', 'src/later']), 'src/later/gone.js', 'a deleted path is an edit');
  assert.equal(reloadLabel(root, ['src/later']), 'src/later', 'a directory alone keeps its name (a replaced authored tree)');
});

test('authored directory replacement selects its builder without matching sibling names', () => {
  // A sibling of the game content folder still sits under games/, which game-config builds.
  for (const [path, builder, siblingBuilder = null] of [
    ['games/ashenspire/content', 'content-build.mjs', 'game-config.mjs build'],
    ['content/config', 'config-build.mjs'],
    ['content/hud-layout', 'hud-layout-css.mjs'],
    ['content/framework', 'framework-data-build.mjs'],
    ['games', 'game-config.mjs build'],
    ...['modules', 'foundation', 'contracts', 'kernel', 'runtime'].map(name => [`engine/${name}`, 'game-config.mjs build']),
  ]) {
    assert.equal(buildToolFor(path), builder, path);
    assert.equal(buildToolFor(`${path}/authored.json`), builder, `${path}/authored.json`);
    assert.equal(buildToolFor(`${path}-backup`), siblingBuilder, `${path}-backup`);
    assert.equal(buildToolFor(`${path}-backup/authored.json`), siblingBuilder, `${path}-backup/authored.json`);
  }
  assert.equal(buildToolFor('content/config/notes.txt'), null);
});

test('a change to ui/tokens.json (or a replaced content/config) owes config-build and then tokens-css', () => {
  assert.deepEqual(buildToolsFor('content/config/ui/tokens.json'), ['config-build.mjs', 'tokens-css.mjs']);
  assert.deepEqual(buildToolsFor('content/config'), ['config-build.mjs', 'tokens-css.mjs']);
  assert.deepEqual(buildToolsFor('content/config/ui'), ['config-build.mjs', 'tokens-css.mjs']); // replaced ui/ dir (atomic save, sync)
  assert.deepEqual(buildToolsFor('content/config/ui/scenes/w4.json'), ['config-build.mjs']);
  assert.deepEqual(buildToolsFor('styles/base.css'), ['tokens-css.mjs'], 'a stylesheet change re-checks the token homes');
  assert.deepEqual(buildToolsFor('styles/tokens.generated.css'), [], 'the file tokens-css writes does not owe it');
  assert.deepEqual(buildToolsFor('content/hud-layout/tablet.json'), ['hud-layout-css.mjs']);
  assert.deepEqual(buildToolsFor('src/main.js'), []);
  const balanceTables = ['combat-power-report.mjs', 'level-lists.mjs'];
  const packChain = ['enemy-level-cards.mjs --write', 'game-config.mjs build'];
  assert.deepEqual(buildToolsFor('games/ashenspire/content/weapons.csv'), ['content-build.mjs', ...packChain, ...balanceTables], 'content edits refresh level cards, packs, ranks and bands');
  assert.deepEqual(buildToolsFor('games/ashenspire/packs/core/cards.json'), ['game-config.mjs build', 'enemy-level-cards.mjs --write', ...balanceTables]);
});

function makeTree() {
  const root = mkdtempSync(join(tmpdir(), 'serve-watch-'));
  mkdirSync(join(root, 'src', 'deep'), { recursive: true });
  mkdirSync(GameContentDir(root), { recursive: true });
  mkdirSync(join(root, 'content', 'config'), { recursive: true });
  mkdirSync(join(root, 'tools'), { recursive: true });
  writeFileSync(join(root, 'index.html'), INDEX);
  writeFileSync(join(root, 'src', 'main.js'), 'export const a = 1;\n');
  writeFileSync(join(root, 'src', 'deep', 'x.js'), 'export const x = 1;\n');
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

/** Start serve.mjs; resolves { port, child } once it prints its address. */
function start(root, extraArgs = [], env = {}) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [SERVE, '--port', '0', '--no-open', '--root', root, ...extraArgs],
      { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    cleanups.push(() => child.kill());
    let out = '';
    const timer = setTimeout(() => fail(new Error(`serve did not start: ${out}`)), 8000);
    child.stdout.on('data', (chunk) => {
      out += chunk;
      const m = out.match(/live at http:\/\/localhost:(\d+)\//);
      if (m) { clearTimeout(timer); done({ port: Number(m[1]), child }); }
    });
    child.stderr.on('data', (chunk) => { out += chunk; });
    child.on('exit', (code) => { clearTimeout(timer); fail(new Error(`serve exited early (${code}): ${out}`)); });
  });
}

function get(port, path) {
  return new Promise((done, fail) => {
    request({ host: '127.0.0.1', port, path }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode, body: Buffer.concat(chunks) }));
    }).on('error', fail).end();
  });
}

/** Open the event stream; `next(name, ms)` resolves with the data of the next event of that name. */
function events(port) {
  return new Promise((ready, fail) => {
    const req = request({ host: '127.0.0.1', port, path: '/__dev/events' }, (res) => {
      let buffer = '';
      const waiters = [];
      const seen = [];
      res.setEncoding('utf8');
      res.on('data', (text) => {
        buffer += text;
        let at;
        while ((at = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, at);
          buffer = buffer.slice(at + 2);
          const name = /^event: (.*)$/m.exec(block)?.[1];
          if (!name) continue;
          const data = [...block.matchAll(/^data: ?(.*)$/gm)].map((m) => m[1]).join('\n');
          seen.push({ name, data });
          for (const w of [...waiters]) if (w.name === name) { waiters.splice(waiters.indexOf(w), 1); w.done(data); }
        }
      });
      cleanups.push(() => req.destroy());
      ready({
        status: res.statusCode,
        type: res.headers['content-type'],
        seen,
        next: (name, ms) => new Promise((done, giveUp) => {
          const w = { name, done };
          waiters.push(w);
          setTimeout(() => { if (waiters.includes(w)) { waiters.splice(waiters.indexOf(w), 1); giveUp(new Error(`no ${name} event within ${ms} ms`)); } }, ms);
        }),
        close: () => req.destroy(),
      });
    });
    req.on('error', fail).end();
  });
}

/**
 * Run `write()` every 200 ms (longer than the watcher's 150 ms debounce, or it would never fire) until a reload event for `rel` has arrived. A watcher
 * that is attaching to a new directory (or re-arming after a rename) gives no signal
 * of its own, so the test polls for the observable effect instead of sleeping a fixed
 * time first; repeated writes only produce extra reloads, which later steps ignore by
 * matching on the file name.
 */
async function reloadFor(stream, rel, write, ms = 3000) {
  const from = stream.seen.length;
  const deadline = Date.now() + ms;
  const arrived = () => stream.seen.slice(from).some((e) => e.name === 'reload' && e.data === rel);
  let lastWrite = 0;
  while (!arrived()) {
    if (Date.now() > deadline) throw new Error(`no reload for ${rel} within ${ms} ms`);
    if (Date.now() - lastWrite >= 200) { write(); lastWrite = Date.now(); }
    await new Promise((r) => setTimeout(r, 10));
  }
  return rel;
}

for (const [label, env] of [['recursive fs.watch', {}], ['per-directory watchers', { SERVE_WATCH_NO_RECURSIVE: '1' }]]) {
  test(`--watch: a changed file arrives as a reload event within 2 s (${label})`, async () => {
    const root = makeTree();
    const { port, child } = await start(root, ['--watch'], env);
    const stream = await events(port);
    assert.equal(stream.status, 200);
    assert.match(stream.type, /^text\/event-stream/);
    const reload = stream.next('reload', 2000);
    writeFileSync(join(root, 'src', 'deep', 'x.js'), 'export const x = 2;\n');
    assert.equal(await reload, 'src/deep/x.js');
    // A directory created after start is watched too.
    mkdirSync(join(root, 'src', 'later'));
    let n = 0;
    assert.equal(await reloadFor(stream, 'src/later/y.js', () => writeFileSync(join(root, 'src', 'later', 'y.js'), `export const y = ${n++};\n`)), 'src/later/y.js');
    stream.close();
    child.kill();
  });
}

// Replacing a WATCHED directory (rm + mkdir, or a rename over it) is a POSIX
// scenario: on Windows the per-directory handle (ReadDirectoryChangesW) keeps
// the directory from being renamed or removed while it is open, and that
// fallback never runs there anyway — fs.watch is recursive on Windows, so the
// one handle sits on the target root and its subdirectories come and go
// freely. The two tests below therefore assert the fallback's behaviour where
// the fallback is used.
const REPLACES_WATCHED_DIR = process.platform === 'win32'
  && 'the per-directory fallback never runs on Windows (fs.watch is recursive there), and a watched directory cannot be renamed or removed while its handle is open';

// The recursive watcher holds one handle on the target root, so a subdirectory
// can be deleted and recreated on every platform (Windows included: that IS its
// production path); the per-directory fallback can only on POSIX, see above.
for (const [label, env, skip] of [['recursive fs.watch', {}, false], ['per-directory watchers', { SERVE_WATCH_NO_RECURSIVE: '1' }, REPLACES_WATCHED_DIR]]) {
test(`--watch: a directory deleted and recreated is watched on its new inode (${label})`, { skip }, async () => {
  const root = makeTree();
  const { port, child } = await start(root, ['--watch'], env);
  const stream = await events(port);
  mkdirSync(join(root, 'src', 'later'));
  let n = 0;
  // Each step polls for its reload (the debounce + post-build quiet window, 150 + 300 ms, passes meanwhile).
  assert.equal(await reloadFor(stream, 'src/later/y.js', () => writeFileSync(join(root, 'src', 'later', 'y.js'), `export const y = ${n++};\n`)), 'src/later/y.js');
  rmSync(join(root, 'src', 'later'), { recursive: true, force: true });
  mkdirSync(join(root, 'src', 'later'));
  assert.equal(await reloadFor(stream, 'src/later/z.js', () => writeFileSync(join(root, 'src', 'later', 'z.js'), `export const z = ${n++};\n`)), 'src/later/z.js');
  stream.close();
  child.kill();
});
}

test('--watch: replacing games/ashenspire/content rebuilds before reload and watches the replacement', { skip: REPLACES_WATCHED_DIR }, async () => {
  const root = makeTree();
  mkdirSync(join(root, 'src', 'generated'), { recursive: true });
  writeFileSync(join(root, 'src', 'generated', 'value.json'), '{"value":"old"}\n');
  writeFileSync(join(root, 'tools', 'content-build.mjs'),
    "import { readFileSync, writeFileSync } from 'node:fs';\n" +
    "writeFileSync('src/generated/value.json', readFileSync('games/ashenspire/content/value.json'));\n");
  mkdirSync(join(root, 'replacement'));
  writeFileSync(join(root, 'replacement', 'value.json'), '{"value":"replacement"}\n');
  const { port, child } = await start(root, ['--watch'], { SERVE_WATCH_NO_RECURSIVE: '1' });
  const stream = await events(port);
  const reload = stream.next('reload', 3000);
  renameSync(GameContentDir(root), join(root, 'previous-source'));
  renameSync(join(root, 'replacement'), GameContentDir(root));
  await reload;
  assert.equal(JSON.parse(readFileSync(join(root, 'src', 'generated', 'value.json'), 'utf8')).value, 'replacement');
  const again = stream.next('reload', 3000);
  writeFileSync(join(GameContentDir(root), 'value.json'), '{"value":"edited"}\n');
  await again;
  assert.equal(JSON.parse(readFileSync(join(root, 'src', 'generated', 'value.json'), 'utf8')).value, 'edited');
  stream.close();
  child.kill();
});

test('--watch: a failed build sends the stderr tail as an error event and no reload', async () => {
  const root = makeTree();
  writeFileSync(join(root, 'tools', 'content-build.mjs'), 'for (let i = 0; i < 30; i++) console.error(`line ${i}`);\nprocess.exit(1);\n');
  const { port, child } = await start(root, ['--watch']);
  const stream = await events(port);
  const error = stream.next('error', 3000);
  writeFileSync(join(GameContentDir(root), 'cards.json'), '{}\n');
  const text = await error;
  const lines = text.split('\n');
  assert.equal(lines.length, 20, 'the last 20 lines');
  assert.equal(lines[0], 'line 10');
  assert.equal(lines[19], 'line 29');
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(!stream.seen.some((e) => e.name === 'reload'), 'a failed build does not reload');
  // The build passes once fixed: reload follows.
  writeFileSync(join(root, 'tools', 'content-build.mjs'), 'process.exit(0);\n');
  const reload = stream.next('reload', 3000);
  writeFileSync(join(GameContentDir(root), 'cards.json'), '{"a":1}\n');
  assert.equal(await reload, 'games/ashenspire/content/cards.json');
  stream.close();
  child.kill();
});

test('--watch: an edit saved while a build runs is not dropped (error, then reload)', async () => {
  const root = makeTree();
  // Reads its verdict when it starts, then takes 1 s: a slow build.
  writeFileSync(join(root, 'tools', 'config-build.mjs'),
    "import { existsSync } from 'node:fs';\nconst bad = existsSync('fail.flag');\n" +
    "await new Promise((r) => setTimeout(r, 1000));\nif (bad) console.error('config is bad');\nprocess.exit(bad ? 1 : 0);\n");
  writeFileSync(join(root, 'fail.flag'), '');
  const { port, child } = await start(root, ['--watch']);
  const stream = await events(port);
  const error = stream.next('error', 4000);
  writeFileSync(join(root, 'content', 'config', 'a.json'), '{"bad":true}\n');
  await new Promise((r) => setTimeout(r, 600)); // the 1 s build is running now
  rmSync(join(root, 'fail.flag'));
  const reload = stream.next('reload', 4000);
  writeFileSync(join(root, 'content', 'config', 'a.json'), '{"bad":false}\n');
  assert.equal(await error, 'config is bad');
  assert.equal(await reload, 'content/config/a.json');
  stream.close();
  child.kill();
});

test('Score Studio Save files under games/ashenspire/content/studio/ owe no build', () =>
{
  const studioPaths = [
    StudioSaveDir,
    ...studioSaveFileNames.map((fileName) => `${StudioSaveDir}/${fileName}`),
  ];
  for (const studioPath of studioPaths)
  {
    assert.equal(
      buildToolFor(studioPath),
      null,
      studioPath,
    );
    assert.deepEqual(
      buildToolsFor(studioPath),
      [],
      studioPath,
    );
  }
  assert.equal(
    buildToolFor('games/ashenspire/content/studioDecks.json'),
    contentBuildTool,
    'a sibling name is still game source',
  );
  assert.equal(
    buildToolFor(`${StudioSaveDir}-backup/notes.json`),
    contentBuildTool,
    'only the exact folder is excluded',
  );
});

// A stand-in content-build that appends one line to the build log each time it runs.
function writeLoggingContentBuild(root, buildLogPath)
{
  const toolPath = join(
    root,
    toolsFolder,
    contentBuildTool,
  );
  const toolSource = "import { appendFileSync } from 'node:fs';\n"
    + `appendFileSync(${JSON.stringify(buildLogPath)}, '${buildLogLine}\\n');\n`;
  writeFileSync(toolPath, toolSource);
}

test('--watch: a Studio Save under games/ashenspire/content/studio/ runs no build and sends no reload', async () =>
{
  const root = makeTree();
  const buildLogPath = join(root, buildLogName);
  const studioDir = join(root, ...StudioSaveDir.split(pathSeparator));
  writeLoggingContentBuild(root, buildLogPath);
  const { port, child } = await start(root, ['--watch']);
  const stream = await events(port);
  mkdirSync(studioDir);
  for (const fileName of studioSaveFileNames)
  {
    writeFileSync(join(studioDir, fileName), emptyJson);
  }
  await new Promise((resume) => setTimeout(resume, quietWindowMs));
  const seenEvents = JSON.stringify(stream.seen);
  assert.ok(!stream.seen.length, `no event for a Studio Save (got ${seenEvents})`);
  assert.ok(!existsSync(buildLogPath), 'content-build did not run');
  const reload = stream.next(reloadEvent, reloadWaitMs);
  writeFileSync(join(root, ...gameSourceFile.split(pathSeparator)), emptyJson);
  assert.equal(await reload, gameSourceFile);
  assert.equal(readFileSync(buildLogPath, textEncoding), `${buildLogLine}\n`);
  stream.close();
  child.kill();
});

test('--watch: a content/hud-layout change runs hud-layout-css, reloads, and ignores its generated CSS', async () => {
  const root = makeTree();
  mkdirSync(join(root, 'content', 'hud-layout'), { recursive: true });
  mkdirSync(join(root, 'styles'), { recursive: true });
  const log = join(root, 'order.log');
  writeFileSync(join(root, 'tools', 'hud-layout-css.mjs'),
    "import { appendFileSync, writeFileSync } from 'node:fs';\n" +
    `appendFileSync(${JSON.stringify(log)}, 'hud-layout-css\\n');\n` +
    "writeFileSync('styles/hud-layout.generated.css', ':root{}\\n');\n");
  const { port, child } = await start(root, ['--watch']);
  const stream = await events(port);
  const reload = stream.next('reload', 3000);
  writeFileSync(join(root, 'content', 'hud-layout', 'mobile.json'), '{}\n');
  assert.equal(await reload, 'content/hud-layout/mobile.json');
  await new Promise((r) => setTimeout(r, 600)); // its own CSS write must not start another round
  assert.equal(readFileSync(log, 'utf8'), 'hud-layout-css\n');
  assert.equal(stream.seen.filter((e) => e.name === 'reload').length, 1);
  stream.close();
  child.kill();
});

test('--watch: a content/framework change runs framework-data-build, reloads once, ignores its src/framework/data output', async () => {
  const root = makeTree();
  mkdirSync(join(root, 'content', 'framework'), { recursive: true });
  mkdirSync(join(root, 'src', 'framework', 'data'), { recursive: true });
  const log = join(root, 'order.log');
  writeFileSync(join(root, 'tools', 'framework-data-build.mjs'),
    "import { appendFileSync, writeFileSync } from 'node:fs';\n" +
    `appendFileSync(${JSON.stringify(log)}, 'framework-data-build\\n');\n` +
    "writeFileSync('src/framework/data/assets.js', 'export const assets = {};\\n');\n");
  const { port, child } = await start(root, ['--watch']);
  const stream = await events(port);
  const reload = stream.next('reload', 3000);
  writeFileSync(join(root, 'content', 'framework', 'assets.json'), '{}\n');
  assert.equal(await reload, 'content/framework/assets.json');
  await new Promise((r) => setTimeout(r, 600)); // its own data write must not start another round
  assert.equal(readFileSync(log, 'utf8'), 'framework-data-build\n');
  assert.equal(stream.seen.filter((e) => e.name === 'reload').length, 1);
  stream.close();
  child.kill();
});

test('--watch: a games/ change runs `game-config build`, reloads once, ignores game.lock.json and generated output', async () => {
  const root = makeTree();
  mkdirSync(join(root, 'games', 'ashenspire', 'presets'), { recursive: true });
  mkdirSync(join(root, 'src', 'content', 'generated'), { recursive: true });
  mkdirSync(join(root, 'engine', 'modules', 'm'), { recursive: true });
  const log = join(root, 'order.log');
  writeFileSync(join(root, 'tools', 'game-config.mjs'),
    "import { appendFileSync, writeFileSync } from 'node:fs';\n" +
    `appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' ') + '\\n');\n` +
    "writeFileSync('games/ashenspire/game.lock.json', '{}\\n');\n" +
    "writeFileSync('games/ashenspire/runtime-history.json', '{}\\n');\n" +
    "writeFileSync('src/content/generated/gameProfiles.js', 'export const g = 1;\\n');\n");
  const { port, child } = await start(root, ['--watch']);
  const stream = await events(port);
  const reload = stream.next('reload', 3000);
  writeFileSync(join(root, 'games', 'ashenspire', 'presets', 'core.json'), '{}\n');
  assert.equal(await reload, 'games/ashenspire/presets/core.json');
  await new Promise((r) => setTimeout(r, 600)); // the lock and history writes must not start another round
  assert.equal(readFileSync(log, 'utf8'), 'build\n', 'ran once, with the build subcommand');
  assert.equal(stream.seen.filter((e) => e.name === 'reload').length, 1);
  // engine/modules/ maps to the same builder.
  const again = stream.next('reload', 3000);
  writeFileSync(join(root, 'engine', 'modules', 'm', 'module.json'), '{}\n');
  assert.equal(await again, 'engine/modules/m/module.json');
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(readFileSync(log, 'utf8'), 'build\nbuild\n');
  stream.close();
  child.kill();
});

test('--watch: a batch touching config, hud-layout and source runs the builders in a fixed order', async () => {
  const root = makeTree();
  mkdirSync(join(root, 'content', 'hud-layout'), { recursive: true });
  mkdirSync(join(root, 'content', 'framework'), { recursive: true });
  mkdirSync(join(root, 'games'), { recursive: true });
  const log = join(root, 'order.log');
  for (const tool of ['config-build', 'hud-layout-css', 'framework-data-build', 'content-build', 'game-config']) {
    writeFileSync(join(root, 'tools', `${tool}.mjs`),
      `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(log)}, ${JSON.stringify(`${tool}\n`)});\n`);
  }
  const { port, child } = await start(root, ['--watch']);
  const stream = await events(port);
  const reload = stream.next('reload', 3000);
  // Source first, so insertion order alone would run content-build first.
  writeFileSync(join(GameContentDir(root), 'cards.json'), '{}\n');
  writeFileSync(join(root, 'games', 'g.json'), '{}\n');
  writeFileSync(join(root, 'content', 'framework', 'assets.json'), '{}\n');
  writeFileSync(join(root, 'content', 'hud-layout', 'mobile.json'), '{}\n');
  writeFileSync(join(root, 'content', 'config', 'a.json'), '{}\n');
  await reload;
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), ['config-build', 'hud-layout-css', 'framework-data-build', 'content-build', 'game-config']);
  stream.close();
  child.kill();
});

test('--watch: a builder an earlier failure skipped runs in the next round, and engine/kernel edits rebuild the profiles', async () => {
  const root = makeTree();
  mkdirSync(join(root, 'engine', 'kernel'), { recursive: true });
  const log = join(root, 'order.log');
  const fake = (tool, body = '') => writeFileSync(join(root, 'tools', `${tool}.mjs`),
    `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(log)}, ${JSON.stringify(`${tool}\n`)});\n${body}`);
  fake('config-build', 'console.error("bad config"); process.exit(1);\n');
  fake('content-build');
  fake('game-config');
  const { port, child } = await start(root, ['--watch']);
  const stream = await events(port);
  const error = stream.next('error', 3000);
  writeFileSync(join(GameContentDir(root), 'cards.json'), '{}\n');
  writeFileSync(join(root, 'content', 'config', 'a.json'), '{}\n');
  await error;
  // config-build failed, so content-build never ran and is owed.
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), ['config-build']);
  fake('config-build'); // the fix
  const reload = stream.next('reload', 3000);
  writeFileSync(join(root, 'content', 'config', 'a.json'), '{"fixed":1}\n');
  await reload;
  // A content edit also rebuilds the game packs, which embed content-derived tables.
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), ['config-build', 'config-build', 'content-build', 'game-config']);
  const reload2 = stream.next('reload', 3000);
  writeFileSync(join(root, 'engine', 'kernel', 'kernel.json'), '{}\n');
  await reload2;
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').at(-1), 'game-config');
  stream.close();
  child.kill();
});

test('--watch: index.html replaced by rename (an editor\'s atomic save) reloads every time', async () => {
  const root = makeTree();
  const { port, child } = await start(root, ['--watch']);
  const stream = await events(port);
  for (const n of [1, 2]) {
    let saves = 0;
    const save = () => {
      writeFileSync(join(root, 'index.html.new'), INDEX.replace('hello', `saved ${n}.${saves++}`));
      renameSync(join(root, 'index.html.new'), join(root, 'index.html'));
    };
    assert.equal(await reloadFor(stream, 'index.html', save), 'index.html', `rename ${n}`);
  }
  stream.close();
  child.kill();
});

test('--watch: index.html (only) carries the live-reload listener', async () => {
  const root = makeTree();
  const { port, child } = await start(root, ['--watch']);
  const html = (await get(port, '/')).body.toString('utf8');
  assert.ok(html.startsWith(INDEX.slice(0, INDEX.indexOf('</body>'))));
  assert.match(html, /new EventSource\('\/__dev\/events'\)/);
  assert.ok(html.indexOf('<script>') < html.indexOf('</body>'), 'the script goes before </body>');
  assert.equal(html.match(/<script>[\s\S]*<\/script>/)[0].split('\n').length <= 25, true, 'at most 25 lines');
  assert.equal((await get(port, '/src/main.js')).body.toString('utf8'), 'export const a = 1;\n');
  child.kill();
});

test('without --watch: index.html is byte-identical to the file on disk and there is no event stream', async () => {
  const root = makeTree();
  const { port, child } = await start(root);
  const served = await get(port, '/');
  assert.equal(served.status, 200);
  assert.ok(served.body.equals(readFileSync(join(root, 'index.html'))), 'index.html served unchanged');
  assert.ok((await get(port, '/index.html')).body.equals(readFileSync(join(root, 'index.html'))));
  assert.equal((await get(port, '/__dev/events')).status, 404);
  child.kill();
});

test('a rule vocabulary edit owes content-build, which compiles ruleVocab.js', () => {
  const vocabDirectory = 'games/ashenspire/rules/vocab';
  assert.equal(buildToolFor(vocabDirectory), contentBuildTool);
  assert.equal(buildToolFor(`${vocabDirectory}/events.json`), contentBuildTool);
  assert.equal(buildToolFor('games/ashenspire/rules/other.json'), 'game-config.mjs build');
});
