// tools/serve.mjs — a zero-dependency static file server for local play.
//
// Serves the project over http://localhost so the ES-module app (index.html →
// src/main.js) and the optional music/ folder load correctly (file:// blocks
// module + audio loading in most browsers). Used by tools/launch.mjs, or run
// directly:  node tools/serve.mjs [--port N] [--no-open] [--host ADDR] [--root DIR] [--watch]
//
// WHERE IT LISTENS. Without --host it listens on every interface, as it always
// has. --host ADDR binds only ADDR; `--host localhost`
// binds the loopback interfaces 127.0.0.1 and, where the machine has it, ::1,
// so http://localhost:PORT answers whichever one the browser resolves first.
//
// THE ART COMES FROM THE FETCHED RELEASE (docs/EXTERNAL-ASSETS-PLAN.md steps 12
// and 13). Serving a checkout (a root with art-release.json), a request under
// /assets/ (the high pack), /assets-mobile/ (light), or /assets/fonts/, /music/
// or /map-detail/ (common) is answered from .art-cache/<tag>/<pack>/ through
// tools/art-source.mjs: the trees left this repository at step 13. When the
// high pack is not fetched (node tools/fetch-art.mjs --pack light,common, the
// fresh-clone fetch), /assets/<id> is answered with the light pack's twin, so
// the source still plays with art; `--pack all` (CI's) serves the high files
// the browser gates measure. A pack that is not fetched at all answers 404 and
// the game draws its placeholders (SPEC §2.4). Any other root (a build folder)
// is served as it is on disk.
//
// --watch (opt-in, off by default; tools/launch.mjs does not pass it) is live
// reload for editing. It watches src, styles, content, games, engine and
// index.html (fs.watch, recursive where the platform supports it, else one
// watcher per directory), waits 150 ms for the writes to settle, and sends
// `event: reload` (data: the changed path) down GET /__dev/events, an
// EventSource stream. A change under content/config/ (*.json) first runs
// `node tools/config-build.mjs` (and, for ui/tokens.json, then
// `node tools/tokens-css.mjs`), one under content/hud-layout/ (*.json) runs
// `node tools/hud-layout-css.mjs`, one under content/framework/ (*.json) runs
// `node tools/framework-data-build.mjs`, one under games/ashenspire/content/ runs
// `node tools/content-build.mjs`, and one under games/ or engine/modules/ runs
// `node tools/game-config.mjs build` (last: it reads the other outputs), one
// build at a time with the newest change winning; a failed build sends `event: error` (data: the last 20 lines of its
// stderr) and no reload. Files a build writes itself (generated/, *.generated.js,
// *.generated.css, game.lock.json, src/framework/data/) are not edits and are
// ignored by name; an edit made while a build runs is queued and gets its own round. In watch mode the served
// index.html (that file only) gets a small inline script before </body> that
// reloads the page on `reload` and shows `error` text in a banner. Without --watch nothing here exists: no
// endpoint, no watcher, and every response is byte-identical to before.

import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, join, extname, normalize, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { sourceDigest, stampSource, readOrdinal, padOrdinal, VERSION_MODULE, RUN_PATH_SERVE } from './buildversion.mjs';
import { saveFirstStepDefaults } from './prologue-editor-save.mjs';
import { CONTENT_API_PREFIX, HandleContentRequest } from './content-editor-save.mjs';
import {
  readStudioConfig,
  ReadStudioSave,
  saveStudioArtLayers,
  saveStudioDecks,
  saveStudioItemArtLayers,
  saveStudioUploadedArt,
  SaveStudioSave,
  saveStudioScoring,
  saveStudioSubclassCatalog,
} from './score-studio-save.mjs';
import {
  DeleteStudioProject,
  ListStudioProjects,
  ReadStudioProject,
  SaveStudioProject,
} from './score-studio-projects.mjs';
import { AddStartOption } from './score-studio-start-options.mjs';
import startOptionTable from './score-studio/projects/startOptions/startOptions.json' with { type: 'json' };
import {
  ProjectEndpoint,
  ProjectIdQueryKey,
  ProjectMaxBytes,
} from './score-studio/projects/projectFormat.js';
import {
  StudioSaveDir,
  StudioSaveEndpoint,
  StudioSaveMaxBytes,
} from './score-studio/studioSaveFiles.js';
import {
  GetPublishPreview,
  RunStudioPublish,
  StudioPublishEndpoints,
} from './studio-publish.mjs';
import {
  ApplyAttributeMigration,
  ListAttributePresets,
  PreviewAttributeMigration,
  RebuildReply,
  ReadAttributePreset,
  ReadAttributeStudioConfig,
  RestoreAttributeMigrationBackup,
  SaveAttributePreset,
  SaveAttributeStudioConfig,
} from './attribute-migrate.mjs';
import {
  ReadRewardsStudioConfig,
  SaveRewardsStudioConfig,
} from './rewards-studio-save.mjs';
import {
  ReadProgressionStudioConfig,
  SaveProgressionStudioConfig,
} from './progression-studio-save.mjs';
import {
  ReadUiLayoutBundle,
  SaveUiLayoutBundle,
  ValidateUiLayoutPayload,
} from './ui-layout-studio-save.mjs';
import { artPath, packSource, packTreeOf, HIGH_TREE } from './art-source.mjs';
import { authoringRoot, compositeSourcePath, isAuthoringFile } from './art-authoring.mjs';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, watch as fsWatch, writeFileSync } from 'node:fs';
import {
  DeployEndpointPaths,
  HandleDeployRequest,
  ServeLocalGenerated,
} from './studio-deploy-routes.mjs';
import {
  HandleProjectOverlayRequest,
  ProjectOverlayEndpoint,
  ServeProjectOverlay,
} from './studio-project-overlay-routes.mjs';
import {
  ArtPackEndpointPaths,
  HandleArtPacksRequest,
} from './studio-art-packs-routes.mjs';
import {
  ChooseFolderEndpoint,
  HandleChooseFolderRequest,
} from './studio-choose-folder.mjs';
import { ResolvePathAlias } from './lib/gamePaths.mjs';
import { SendConditional } from './serve-conditional.mjs';
import { ReplyWithVersion, StudioVersionPath } from './studio-version.mjs';

const ROOT_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

// A vocabulary edit owes content-build, which compiles it (the path comes from the tool's config).
const RULE_VOCAB_CONFIG_PATH = 'tools/rule-vocab.config.json';
const RULE_VOCAB_DIRECTORY = (() =>
{
  try
  {
    const config = JSON.parse(readFileSync(resolve(ROOT_DIR, RULE_VOCAB_CONFIG_PATH), 'utf8'));
    return config.gameDirectory;
  }
  catch
  {
    return null;
  }
})();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

/** Open a URL in the default browser (best-effort; silent if headless). */
export function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '""', url], { stdio: 'ignore', detached: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
    }
  } catch {
    /* no browser available — the URL is printed regardless */
  }
}

// ---- --watch: live reload for the source tree (see the header comment) ------
export const DEV_EVENTS_PATH = '/__dev/events';
const WATCH_TARGETS = ['src', 'styles', 'content', 'games', 'engine', 'index.html'];
const WATCH_DEBOUNCE_MS = 150;
const WATCH_SKIP = /(^|\/)(\.|node_modules(\/|$))|~$|\.sw[px]$|\.tmp$/;

/** The order builders run in when one batch needs several. */
const ENEMY_LEVEL_CARDS_TOOL = 'enemy-level-cards.mjs --write';
const BALANCE_TABLE_TOOLS = ['combat-power-report.mjs', 'level-lists.mjs'];
const BUILD_ORDER = ['config-build.mjs', 'tokens-css.mjs', 'hud-layout-css.mjs', 'framework-data-build.mjs', 'content-build.mjs',
  ENEMY_LEVEL_CARDS_TOOL, // reads the Core cards; game-config embeds its JSON
  'game-config.mjs build', // it hashes src/** and reads the other generated modules
  ...BALANCE_TABLE_TOOLS]; // item ranks and reward bands read content and game packs


const studioSaveDirPrefix = `${StudioSaveDir}/`;
const httpOk = 200;
const HttpGet = 'GET';
const AttributePresetsPath = '/__studio/attributes/presets';
const httpBadRequest = 400;
const largeStudioPayloadPaths = Object.freeze([
  '/__studio/custom-decks',
  '/__studio/subclass-catalog',
  '/__studio/upload-art',
  '/__studio/character-art/upload',
]);
const largeStudioPayloadBytes = 4 * 1024 * 1024;
const studioPayloadBytes = 1048576;
const studioApiPaths = Object.freeze([
  StudioVersionPath,
  '/__studio/config',
  '/__studio/scoring',
  '/__studio/art-layers',
  '/__studio/item-art-layers',
  '/__studio/custom-decks',
  '/__studio/subclass-catalog',
  '/__studio/upload-art',
  '/__studio/attributes/config',
  AttributePresetsPath,
  '/__studio/attributes/migrate-preview',
  '/__studio/attributes/migrate-apply',
  '/__studio/attributes/migrate-restore',
  '/__studio/rewards/config',
  '/__studio/progression/config',
  '/__studio/ui-layout/bundle',
  '/__studio/ui-layout/validate',
  '/__studio/ui-layout/save',
  '/__studio/character-art/upload',
  '/__studio/art-reload',
  '/__studio/art-upload',
  StudioSaveEndpoint,
  ProjectEndpoint,
  startOptionTable.save.endpoint,
  ...StudioPublishEndpoints,
]);

function studioPayloadLimit(urlPath)
{
  if (urlPath === '/__studio/art-upload')
  {
    return 8 * 1024 * 1024;
  }
  if (urlPath === StudioSaveEndpoint)
  {
    return StudioSaveMaxBytes;
  }
  if (urlPath === ProjectEndpoint || urlPath === startOptionTable.save.endpoint)
  {
    return ProjectMaxBytes;
  }
  return largeStudioPayloadPaths.includes(urlPath)
    ? largeStudioPayloadBytes
    : studioPayloadBytes;
}

// The Studio's own Save files live under games/ashenspire/content/ but are not game content:
// no build reads them, so a Save there owes no build and no page reload.
export { StudioSaveDir };

export function IsStudioSavePath(relativePath)
{
  return relativePath === StudioSaveDir || relativePath.startsWith(studioSaveDirPrefix);
}

/** Which build tool (in tools/) must run before a change under `rel` can be seen. */
export function buildToolFor(rel) {
  if (IsStudioSavePath(rel))
  {
    return null;
  }
  // A per-directory watcher reports a replaced authored tree by its own name,
  // not a descendant filename. That event still owes the tree's builder.
  const jsonTree = tree => rel === tree || (rel.startsWith(tree + '/') && rel.endsWith('.json'));
  if (jsonTree('content/config') || rel === 'content/config/ui') return 'config-build.mjs';
  if (rel === 'games/ashenspire/content' || rel.startsWith('games/ashenspire/content/')) return 'content-build.mjs';
  // content/hud-layout/*.json → styles/hud-layout.generated.css (no flag = --write).
  if (jsonTree('content/hud-layout')) return 'hud-layout-css.mjs';
  // content/framework/*.json → src/framework/data/*.js (no flag = compile + report).
  // Before content-build, whose stray-source sweep wants each JSON's mirror to exist.
  if (jsonTree('content/framework')) return 'framework-data-build.mjs';
  const isVocabPath = rel === RULE_VOCAB_DIRECTORY || rel.startsWith(`${RULE_VOCAB_DIRECTORY}/`);
  if (RULE_VOCAB_DIRECTORY && isVocabPath)
  {
    return 'content-build.mjs';
  }
  // games/** and every engine tree game-config.mjs reads (modules, foundation, the
  // game-profile contract, kernel, runtime) → src/content/generated/{gameProfiles,baseCards}.js
  // and games/ashenspire/game.lock.json. Needs the subcommand: bare, it only validates.
  if (rel === 'games' || rel.startsWith('games/') || /^engine\/(modules|foundation|contracts|kernel|runtime)(?:\/|$)/.test(rel)) return 'game-config.mjs build';
  return null;
}

/**
 * Every build tool a change under `rel` owes, in no particular order (the run
 * order is BUILD_ORDER). Usually the one buildToolFor names; a change that can
 * touch ui/tokens.json also owes tokens-css.mjs, which reads it.
 */
export function buildToolsFor(rel) {
  // tokens-css reads every authored stylesheet (a homed value, a second root
  // declaration), so a stylesheet change owes its check too — cheap, and the
  // page must not reload onto a token state the check would refuse.
  if ((rel === 'styles' || /^styles\/[^/]+\.css$/.test(rel)) && rel !== 'styles/tokens.generated.css') return ['tokens-css.mjs'];
  const tool = buildToolFor(rel);
  // ui/tokens.json itself, or any directory above it that a watcher may report
  // as replaced (content/config, content/config/ui): both could hold new tokens.
  if (tool === 'config-build.mjs' && TOKENS_JSON_AND_ANCESTORS.includes(rel)) {
    return [tool, 'tokens-css.mjs'];
  }
  // Enemy level cards read the Core cards and the shared enemy lists; the game packs embed them.
  if (BALANCE_TABLE_SOURCES.includes(tool)) return [...new Set([tool, ENEMY_LEVEL_CARDS_TOOL, 'game-config.mjs build', ...BALANCE_TABLE_TOOLS])];
  return tool ? [tool] : [];
}
// Content and game-pack edits move item ranks and reward bands, so their tables are rebuilt too
// (skipped where a trimmed root, such as a test fixture, has no such tool).
const FOLLOW_ON_TOOLS = [ENEMY_LEVEL_CARDS_TOOL, 'game-config.mjs build', ...BALANCE_TABLE_TOOLS];
const BALANCE_TABLE_SOURCES = ['content-build.mjs', 'game-config.mjs build'];
const TOKENS_JSON_AND_ANCESTORS = ['content/config', 'content/config/ui', 'content/config/ui/tokens.json'];

/** Last 20 lines of a tool's output, for the error banner. */
function tailLines(text, n = 20) {
  return String(text || '').trimEnd().split(/\r?\n/).slice(-n).join('\n');
}

/** Run `node <root>/tools/<tool> [args]` once → null on success, else the message to show. `tool` may carry arguments ('game-config.mjs build'). */
function runBuild(root, command) {
  const [tool, ...args] = command.split(' ');
  const script = join(root, 'tools', tool);
  if (!existsSync(script)) return Promise.resolve(`serve --watch: ${tool} not found under ${join(root, 'tools')}`);
  return new Promise((done) => {
    execFile(process.execPath, [script, ...args], { cwd: root, maxBuffer: 1 << 23, timeout: 120000 }, (err, stdout, stderr) => {
      if (!err) { done(null); return; }
      done(tailLines(stderr) || tailLines(stdout) || `${tool} failed: ${err.message}`);
    });
  });
}

/** --watch only: what index.html gets before </body>. Plain DOM, no CSS file. */
const DEV_RELOAD_SCRIPT = `<script>
(function () {
  var es = new EventSource('${DEV_EVENTS_PATH}'), bar = null;
  es.addEventListener('reload', function () { location.reload(); });
  es.addEventListener('error', function (e) {
    if (!e.data) return; // a dropped connection, not a build error: EventSource retries by itself
    if (!bar) {
      bar = document.createElement('pre');
      bar.setAttribute('style', 'position:fixed;top:0;left:0;right:0;z-index:2147483647;margin:0;padding:8px 12px;' +
        'max-height:40vh;overflow:auto;background:#7a1010;color:#fff;font:12px/1.4 monospace;white-space:pre-wrap');
      bar.onclick = function () { bar.style.display = 'none'; };
      document.body.appendChild(bar);
    }
    bar.style.display = 'block';
    bar.textContent = 'Build failed (click to hide)\\n' + e.data;
  });
})();
</script>
`;

/** One SSE message; a multi-line payload becomes one data: line per line. */
function sseMessage(event, text) {
  return `event: ${event}\n${String(text).split(/\r?\n/).map((line) => `data: ${line}`).join('\n')}\n\n`;
}

/**
 * Watch the source tree under `root`; after a 150 ms quiet spell, run any build
 * the change needs (one at a time, the newest change wins), then call
 * emit('reload', path) or, when the build failed, emit('error', stderr tail).
 * Strategy: fs.watch with { recursive: true } on each target that exists; where
 * that throws (Linux before Node 20), every directory under the target gets its
 * own non-recursive watcher, and new directories are picked up as they appear.
 * SERVE_WATCH_NO_RECURSIVE=1 forces that second strategy (the test uses it).
 */
/**
 * The path a reload names: the last FILE the batch saw. Windows reports a
 * directory as changed whenever a file inside it is written (the entry's
 * mtime moves), so a batch there reads [file, its directory] and the
 * directory would otherwise be the label; a path that is gone counts as a
 * file (a delete is an edit). A batch of directories alone keeps its last.
 */
/**
 * Windows reports a 'change' on a DIRECTORY whenever a file inside it is
 * written (its mtime moved); the file's own event already says everything.
 * A build's output write would otherwise land such an event on its parent
 * (games/ashenspire, src/framework/data) after the quiet window and start
 * another round. 'rename' on a directory (created, removed, replaced) is
 * real and is never dropped.
 */
function isDirectoryNoise(absPath) {
  try { return statSync(absPath).isDirectory(); } catch { return false; }
}

export function reloadLabel(root, batch) {
  for (let i = batch.length - 1; i >= 0; i--) {
    try { if (!statSync(join(root, batch[i])).isDirectory()) return batch[i]; } catch { return batch[i]; }
  }
  return batch[batch.length - 1];
}

function startWatch(root, emit) {
  const closers = [];
  const dirs = new Map(); // per-directory fallback: absolute dir -> its fs.watch handle
  const pending = new Set();
  let timer = null;
  let running = false;
  const forceDirs = process.env.SERVE_WATCH_NO_RECURSIVE === '1';

  const owed = new Set(); // builders a failed round left unrun; they ride the next round
  async function flush() {
    if (running) return; // the loop below picks the new change up
    running = true;
    try {
      while (pending.size) {
        const batch = [...pending];
        pending.clear();
        // Fixed order, not arrival order: content-build rejects a stale config
        // module, so config-build must finish first. A builder an earlier
        // failure skipped stays owed until a round runs it.
        const wanted = new Set([...owed, ...batch.flatMap(buildToolsFor)]);
        const tools = BUILD_ORDER.filter((tool) => wanted.has(tool) && (!FOLLOW_ON_TOOLS.includes(tool) || existsSync(join(root, 'tools', tool.split(' ')[0]))));
        let failure = null, at = 0;
        for (; at < tools.length; at++) {
          failure = await runBuild(root, tools[at]);
          if (failure) break;
          owed.delete(tools[at]);
        }
        if (failure) { for (const tool of tools.slice(at)) owed.add(tool); emit('error', failure); }
        else emit('reload', reloadLabel(root, batch));
      }
    } finally { running = false; }
  }

  function changed(rel) {
    rel = rel.split(sep).join('/');
    if (WATCH_SKIP.test(rel)) return;
    // Studio Save files: no build reads them, nothing to reload.
    if (IsStudioSavePath(rel))
    {
      return;
    }
    // A build's own output is recognised by name, never by timing, so an edit
    // made during a build (or just after it) is never dropped: it joins
    // `pending` and the loop in flush() runs another round for it.
    if (/(^|\/)generated\//.test(rel) || /\.generated\.(js|css)$/.test(rel)) return;
    if (rel.startsWith('src/framework/data/')) return; // framework-data-build / content-build output
    if (rel.endsWith('/game.lock.json')) return; // game-config build rewrites it, under the watched games/
    if (rel.endsWith('/runtime-history.json')) return; // game-config build keeps it beside the lock
    if (rel.endsWith('/enemyLevelCards.json')) return; // enemy-level-cards --write rewrites it
    pending.add(rel);
    clearTimeout(timer);
    timer = setTimeout(flush, WATCH_DEBOUNCE_MS);
  }

  // Drops the watcher for `dir` and everything below it (the directory is gone,
  // or is about to be re-watched on a new inode).
  function unwatchDir(dir) {
    for (const [d, w] of dirs) {
      if (d === dir || d.startsWith(dir + sep)) { dirs.delete(d); try { w.close(); } catch { /* already closed */ } }
    }
  }

  function watchDir(dir) {
    // A rename on an already-watched name means the directory was replaced:
    // the old handle watches a dead inode, so re-attach rather than return.
    if (dirs.has(dir)) unwatchDir(dir);
    let entries = [];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    try {
      const w = fsWatch(dir, (type, name) => {
        if (!name) return;
        const abs = join(dir, String(name));
        if (type === 'change' && isDirectoryNoise(abs)) return;
        changed(relative(root, abs));
        if (type !== 'rename') return;
        let isDir = false;
        try { isDir = statSync(abs).isDirectory(); } catch { unwatchDir(abs); return; }
        if (isDir && !WATCH_SKIP.test(String(name))) watchDir(abs);
      });
      w.on('error', () => unwatchDir(dir));
      dirs.set(dir, w);
    } catch { return; }
    for (const e of entries) if (e.isDirectory() && !WATCH_SKIP.test(e.name)) watchDir(join(dir, e.name));
  }

  for (const target of WATCH_TARGETS) {
    const abs = join(root, target);
    if (!existsSync(abs)) continue;
    const isDir = statSync(abs).isDirectory();
    try {
      if (!isDir || forceDirs) throw new Error('per-directory');
      const w = fsWatch(abs, { recursive: true }, (type, name) => {
        const full = name ? join(abs, String(name)) : abs;
        if (type === 'change' && isDirectoryNoise(full)) return;
        changed(relative(root, full));
      });
      w.on('error', () => {});
      closers.push(() => w.close());
    } catch {
      if (isDir) watchDir(abs);
      else {
        // A file-level watcher follows the inode, so an editor that saves by
        // renaming a temp file over it would fire once and go silent. Watch the
        // parent directory (not recursive) and filter on the name instead.
        try {
          const w = fsWatch(root, (type, name) => { if (String(name || '') === target) changed(target); });
          w.on('error', () => {});
          closers.push(() => w.close());
        } catch { /* unwatchable */ }
      }
    }
  }
  return { close() { clearTimeout(timer); for (const c of closers) c(); for (const w of dirs.values()) { try { w.close(); } catch { /* already closed */ } } dirs.clear(); } };
}

/**
 * serve({ root, port, open, host, watch }) → Promise<{ server, url, port }>
 * `host` binds one address ('localhost': 127.0.0.1 and ::1); unset, every interface.
 * Bumps to the next port if the requested one is in use.
 */
// studioSaveSeams goes to SaveStudioSave; tests use it to stub the game rebuild.
export function serve({
  root = ROOT_DIR,
  port = 8080,
  open = true,
  editorWrite = false,
  quiet = false,
  host,
  watch = false,
  assetRoot,
  studioSaveSeams = {},
} = {}) {
  const rootResolved = resolve(root);
  const checkout = existsSync(join(rootResolved, 'art-release.json'));
  const artCheckout = authoringRoot({ root: rootResolved, assetRoot, required: false });
  const notedMissing = new Set(); // one note per missing pack, not one per request
  let artFetchPending = null;
  const checkArtPacks = () => {
    const packs = {};
    for (const pack of ['common', 'light', 'high']) {
      try {
        packSource(pack, { root: rootResolved });
        packs[pack] = true;
      } catch {
        packs[pack] = false;
      }
    }
    return { available: Boolean(packs.common || packs.light || packs.high), packs };
  };
  const runArtFetch = () => {
    if (!artFetchPending) {
      artFetchPending = new Promise((resolveFetch, rejectFetch) => {
        execFile(
          process.execPath,
          [resolve(rootResolved, 'tools/fetch-art.mjs'), '--pack', 'light,common'],
          { cwd: rootResolved, timeout: 180000, maxBuffer: 4 * 1024 * 1024 },
          (error, stdout, stderr) => {
            artFetchPending = null;
            if (error) {
              const detail = (stderr || stdout || error.message || '').trim().split('\n').slice(-2).join(' ');
              rejectFetch(new Error(detail || error.message));
              return;
            }
            resolveFetch();
          },
        );
      });
    }
    return artFetchPending;
  };
  const devClients = new Set(); // --watch: open /__dev/events responses
  const server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath.includes('\\')) { res.writeHead(403); res.end('Forbidden'); return; }
      // --watch only: the live-reload stream (events are sent by startWatch below).
      if (watch && urlPath === DEV_EVENTS_PATH) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Content-Type-Options': 'nosniff' });
        res.write('retry: 1000\n: connected\n\n');
        devClients.add(res);
        req.on('close', () => devClients.delete(res));
        return;
      }
      // Which folder this server serves, so the Workbench reuses it only for
      // its own project. Loopback only: the path is not for LAN clients.
      if (urlPath === '/__serve/info') {
        const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '');
        const ok = local && /^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host || '');
        res.writeHead(ok ? 200 : 403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        res.end(JSON.stringify(ok ? { root: rootResolved } : { error: 'Local requests only.' }));
        return;
      }
      if (urlPath.startsWith(CONTENT_API_PREFIX))
      {
        await HandleContentRequest(req, res, { root: rootResolved, editorWrite });
        return;
      }
      // Direct edits to the master JSON become native card data on refresh.
      if(editorWrite&&urlPath==='/src/content/cardComponents.generated.js'){
        const {refreshCardLayout}=await import('./card-layout-save.mjs');
        refreshCardLayout(rootResolved);
      }
      if(urlPath==='/__editor/card-layout'){
        const local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress||''),host=req.headers.host||'';
        const reply=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
        if(!editorWrite||!local||!/^(localhost|127\.0\.0\.1):\d+$/.test(host)){reply(403,{error:'Game editing is unavailable on this server.'});return;}
        const {readCardLayout,saveCardLayout}=await import('./card-layout-save.mjs');
        if(req.method===HttpGet){const saved=readCardLayout(rootResolved),download=new URL(req.url,`http://${host}`).searchParams.get('download');if(download){if(download!==saved.revision){reply(409,{error:'The game layout changed. Save again before exporting.'});return;}res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="ashen-card-layout.json"','Cache-Control':'no-store'});res.end(JSON.stringify(saved.document,null,2)+'\n');}else reply(200,{ok:true,...saved});return;}
        if(req.method!=='POST'||req.headers.origin!==`http://${host}`||!String(req.headers['content-type']).startsWith('application/json')){reply(403,{error:'Save from the local card editor.'});return;}
        try{const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>131072)throw Error('Card layout exceeds the save limit.');chunks.push(chunk);}reply(200,{ok:true,...saveCardLayout(rootResolved,JSON.parse(Buffer.concat(chunks).toString('utf8')))});}catch(error){reply(400,{error:error.message});}return;
      }
      if (urlPath === '/__editor/recipient-effects') {
        const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '');
        const host = req.headers.host || '';
        const reply = (status, body) => {
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
          res.end(JSON.stringify(body));
        };
        const origin = 'http://' + host;
        if (!editorWrite || !local || !/^(localhost|127\.0\.0\.1):\d+$/.test(host)
            || (req.headers.origin && req.headers.origin !== origin)
            || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin' && req.headers['sec-fetch-site'] !== 'none')) {
          reply(403, { error: 'Timing saves require a local server started with --editor-write.' });
          return;
        }
        const { readRecipientEffects, saveRecipientEffects } = await import('./recipient-effects-save.mjs');
        if (req.method === HttpGet) {
          reply(200, readRecipientEffects(rootResolved));
          return;
        }
        if (req.method !== 'POST') {
          reply(405, { error: 'Use GET or POST for effect timing.' });
          return;
        }
        if (req.headers.origin !== origin || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
          reply(403, { error: 'Save from the local effect timing editor.' });
          return;
        }
        const chunks = [];
        const limit = 4096;
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > limit) {
            reply(413, { error: 'Effect timing exceeds the save limit.' });
            return;
          }
          chunks.push(chunk);
        }
        try {
          reply(200, await saveRecipientEffects(rootResolved, JSON.parse(Buffer.concat(chunks).toString('utf8'))));
        } catch (error) {
          reply(error.status || (error instanceof SyntaxError ? 400 : 500), { error: error.message });
        }
        return;
      }
      if (urlPath === '/__editor/prologue-defaults') {
        const remote = req.socket.remoteAddress || '';
        const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote);
        const host = req.headers.host || '';
        const safeHost = /^(localhost|127\.0\.0\.1):\d+$/.test(host);
        const authorized = editorWrite && local && safeHost;
        const reply = (status, value) => {
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify(value));
        };
        if (!authorized) { reply(403, { ok: false, error: 'Project editing is unavailable on this server.' }); return; }
        if (req.method === HttpGet) { reply(200, { ok: true, projectDefaults: true }); return; }
        if (req.method !== 'POST' || req.headers.origin !== `http://${host}` || !String(req.headers['content-type']).startsWith('application/json')) {
          reply(403, { ok: false, error: 'This save must come from the local scene editor.' }); return;
        }
        try {
          const chunks = []; let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 65536) throw new Error('The scene changes are too large.');
            chunks.push(chunk);
          }
          const changes = JSON.parse(Buffer.concat(chunks).toString('utf8')).changes;
          reply(200, { ok: true, ...await saveFirstStepDefaults(rootResolved, changes) });
        } catch (error) { reply(400, { ok: false, error: error.message }); }
        return;
      }
      if (DeployEndpointPaths.includes(urlPath))
      {
        await HandleDeployRequest(req, res, urlPath, { root: rootResolved, editorWrite, runBuild });
        return;
      }
      if (ArtPackEndpointPaths.includes(urlPath))
      {
        await HandleArtPacksRequest(req, res, urlPath, { root: rootResolved, editorWrite });
        return;
      }
      if (urlPath === ChooseFolderEndpoint)
      {
        await HandleChooseFolderRequest(req, res, { editorWrite });
        return;
      }
      if (urlPath === ProjectOverlayEndpoint)
      {
        await HandleProjectOverlayRequest(req, res, { root: rootResolved, editorWrite });
        return;
      }
      if (ServeProjectOverlay(req, res, urlPath, { root: rootResolved, editorWrite }))
      {
        return;
      }
      if (ServeLocalGenerated(req, res, urlPath, { root: rootResolved, editorWrite }))
      {
        return;
      }
      if (studioApiPaths.includes(urlPath))
      {
        const remote = req.socket.remoteAddress || '';
        const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote);
        const host = req.headers.host || '';
        const safeHost = /^(localhost|127\.0\.0\.1):\d+$/.test(host);
        const reply = (status, value) => {
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
          res.end(JSON.stringify(value));
        };
        if (!local || !safeHost) { reply(403, { ok: false, error: 'Score Studio API is localhost-only.' }); return; }
        if (urlPath === StudioVersionPath) { ReplyWithVersion(res, rootResolved); return; }
        if (urlPath === '/__studio/config') {
          if (req.method !== HttpGet) { reply(405, { ok: false, error: 'Method not allowed on /__studio/config.' }); return; }
          try {
            const u = new URL(req.url, `http://${host}`);
            reply(200, { ok: true, ...readStudioConfig(rootResolved, { scoringPath: u.searchParams.get('scoringPath') || '', artLayersPath: u.searchParams.get('artLayersPath') || '', itemArtLayersPath: u.searchParams.get('itemArtLayersPath') || '', customDecksPath: u.searchParams.get('customDecksPath') || '' }) });
          } catch (error) { reply(400, { ok: false, error: error.message }); }
          return;
        }
        if (urlPath === StudioSaveEndpoint && req.method === HttpGet)
        {
          try
          {
            reply(httpOk, { ok: true, ...ReadStudioSave(rootResolved) });
          }
          catch (error)
          {
            reply(httpBadRequest, { ok: false, error: error.message });
          }
          return;
        }
        if (StudioPublishEndpoints.includes(urlPath) && req.method === HttpGet)
        {
          try
          {
            reply(httpOk, {
              ok: true,
              writable: editorWrite,
              ...GetPublishPreview(rootResolved),
            });
          }
          catch (error)
          {
            reply(error.statusCode || httpBadRequest, {
              ok: false,
              error: error.message,
            });
          }
          return;
        }
        if (urlPath === '/__studio/ui-layout/bundle' && req.method === HttpGet)
        {
          try
          {
            reply(httpOk, {
              ok: true,
              writable: editorWrite,
              ...ReadUiLayoutBundle(rootResolved),
            });
          }
          catch (error)
          {
            reply(error.statusCode || httpBadRequest, { ok: false, error: error.message });
          }
          return;
        }
        if (urlPath === '/__studio/progression/config' && req.method === HttpGet)
        {
          try
          {
            reply(httpOk, {
              ok: true,
              writable: editorWrite,
              ...ReadProgressionStudioConfig(rootResolved),
            });
          }
          catch (error)
          {
            reply(error.statusCode || httpBadRequest, { ok: false, error: error.message });
          }
          return;
        }
        if (urlPath === '/__studio/rewards/config' && req.method === HttpGet)
        {
          try
          {
            reply(httpOk, {
              ok: true,
              writable: editorWrite,
              ...ReadRewardsStudioConfig(rootResolved),
            });
          }
          catch (error)
          {
            reply(error.statusCode || httpBadRequest, { ok: false, error: error.message });
          }
          return;
        }
        if (urlPath === '/__studio/attributes/config' && req.method === HttpGet)
        {
          try
          {
            reply(httpOk, {
              ok: true,
              writable: editorWrite,
              ...ReadAttributeStudioConfig(rootResolved),
            });
          }
          catch (error)
          {
            reply(error.statusCode || httpBadRequest, { ok: false, error: error.message });
          }
          return;
        }
        if (urlPath === AttributePresetsPath && req.method === HttpGet)
        {
          try
          {
            const slug = new URL(req.url, `http://${host}`).searchParams.get('slug');
            const found = slug === null
              ? ListAttributePresets(rootResolved)
              : ReadAttributePreset(rootResolved, slug);
            reply(httpOk, { ok: true, ...found });
          }
          catch (error)
          {
            reply(error.statusCode || httpBadRequest, { ok: false, error: error.message });
          }
          return;
        }
        if (urlPath === ProjectEndpoint && req.method === HttpGet)
        {
          try
          {
            const query = new URL(req.url, `http://${host}`).searchParams;
            const requested = query.get(ProjectIdQueryKey);
            if (requested !== null)
            {
              const project = ReadStudioProject(rootResolved, requested);
              reply(httpOk, {
                ok: true,
                project,
              });
              return;
            }
            reply(httpOk, {
              ok: true,
              writable: editorWrite,
              projects: ListStudioProjects(rootResolved),
            });
          }
          catch (error)
          {
            reply(error.statusCode || httpBadRequest, {
              ok: false,
              error: error.message,
            });
          }
          return;
        }
        if (!editorWrite) { reply(403, { ok: false, error: 'Score Studio repo writes require --editor-write (launch via `npm run studio`).' }); return; }
        if (urlPath === ProjectEndpoint && req.method === 'DELETE')
        {
          if (req.headers.origin !== `http://${host}`)
          {
            reply(403, { ok: false, error: 'Delete must come from the local Score Studio.' });
            return;
          }
          try
          {
            const query = new URL(req.url, `http://${host}`).searchParams;
            const requested = query.get(ProjectIdQueryKey);
            reply(httpOk, { ok: true, ...DeleteStudioProject(rootResolved, requested) });
          }
          catch (error)
          {
            reply(error.statusCode || httpBadRequest, { ok: false, error: error.message });
          }
          return;
        }
        if (req.method !== 'POST' || req.headers.origin !== `http://${host}` || !String(req.headers['content-type']).startsWith('application/json')) {
          reply(403, { ok: false, error: 'Save must come from the local Score Studio.' }); return;
        }
        try {
          const maxBytes = studioPayloadLimit(urlPath);
          const chunks = []; let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > maxBytes) throw new Error('Configuration payload exceeds size limit.');
            chunks.push(chunk);
          }
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (StudioPublishEndpoints.includes(urlPath))
          {
            reply(httpOk, { ok: true, ...RunStudioPublish(rootResolved, body) });
          }
          else if (urlPath === StudioSaveEndpoint)
          {
            reply(httpOk, { ok: true, ...SaveStudioSave(rootResolved, body, studioSaveSeams) });
          }
          else if (urlPath === ProjectEndpoint)
          {
            reply(httpOk, { ok: true, ...SaveStudioProject(rootResolved, body) });
          }
          else if (urlPath === startOptionTable.save.endpoint)
          {
            reply(httpOk, { ok: true, ...AddStartOption(rootResolved, body) });
          }
          else if (urlPath === '/__studio/art-reload') {
            if (body?.fetch === true) {
              await runArtFetch();
            }
            notedMissing.clear();
            reply(200, { ok: true, fetched: body?.fetch === true, ...checkArtPacks() });
          } else if (urlPath === '/__studio/art-upload') {
            const rawDataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl.trim() : '';
            const match = rawDataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml|avif);base64,([A-Za-z0-9+/=\s]+)$/i);
            if (!match) {
              reply(400, { ok: false, error: 'Unsupported image format.' });
              return;
            }
            const extMap = { jpeg: 'jpg', 'svg+xml': 'svg' };
            const mimeExt = match[1].toLowerCase();
            const ext = extMap[mimeExt] || mimeExt;
            const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
            if (!bytes.length || bytes.length > 6 * 1024 * 1024) {
              reply(400, { ok: false, error: 'Image size must be under 6 MB.' });
              return;
            }
            const rawName = typeof body?.name === 'string' ? body.name : 'custom';
            const stem = rawName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'custom';
            const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
            const fileName = `${stem}-${digest}.${ext}`;
            const relDir = 'games/ashenspire/content/studio/custom-art';
            const outDir = resolve(rootResolved, relDir);
            await mkdir(outDir, { recursive: true });
            const outFile = join(outDir, fileName);
            await writeFile(outFile, bytes);
            reply(200, { ok: true, path: `${relDir}/${fileName}`, name: fileName });
          } else if (urlPath === '/__studio/character-art/upload')
          {
            const rawId = String(body?.characterId || 'character').replace(/[^a-zA-Z0-9_-]/g, '_');
            const rawSlot = String(body?.slot || 'portrait').replace(/[^a-zA-Z0-9_-]/g, '_');
            const dataUrl = String(body?.dataUrl || '');
            const match = /^data:image\/(png|webp|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
            if (!match)
            {
              throw new Error('Expected a PNG, WebP, or JPEG base64 data URL.');
            }
            const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
            const relDir = 'assets-display/custom-characters';
            const relPath = `${relDir}/${rawId}-${rawSlot}.${ext}`;
            const absDir = resolve(rootResolved, relDir);
            mkdirSync(absDir, { recursive: true });
            writeFileSync(resolve(rootResolved, relPath), Buffer.from(match[2], 'base64'));
            reply(httpOk, { ok: true, path: relPath });
          }
          else if (urlPath === '/__studio/ui-layout/validate')
          {
            reply(httpOk, { ok: true, validation: ValidateUiLayoutPayload(rootResolved, body) });
          }
          else if (urlPath === '/__studio/ui-layout/save')
          {
            reply(httpOk, { ok: true, ...SaveUiLayoutBundle(rootResolved, body) });
          }
          else if (urlPath === '/__studio/progression/config')
          {
            reply(httpOk, { ok: true, ...SaveProgressionStudioConfig(rootResolved, body) });
          }
          else if (urlPath === '/__studio/rewards/config')
          {
            reply(httpOk, { ok: true, ...SaveRewardsStudioConfig(rootResolved, body) });
          }
          else if (urlPath === '/__studio/attributes/config')
          {
            reply(httpOk, RebuildReply(SaveAttributeStudioConfig(rootResolved, body)));
          }
          else if (urlPath === AttributePresetsPath)
          {
            reply(httpOk, { ok: true, ...SaveAttributePreset(rootResolved, body) });
          }
          else if (urlPath === '/__studio/attributes/migrate-preview')
          {
            reply(httpOk, { ok: true, ...PreviewAttributeMigration(rootResolved, body.plan) });
          }
          else if (urlPath === '/__studio/attributes/migrate-apply')
          {
            reply(httpOk, RebuildReply(ApplyAttributeMigration(rootResolved, body.plan)));
          }
          else if (urlPath === '/__studio/attributes/migrate-restore')
          {
            reply(
              httpOk,
              RebuildReply(RestoreAttributeMigrationBackup(rootResolved, body.backupId)),
            );
          }
          else if (urlPath === '/__studio/subclass-catalog') {
            reply(200, { ok: true, ...saveStudioSubclassCatalog(rootResolved, body) });
          } else if (urlPath === '/__studio/scoring') {
            reply(200, { ok: true, ...saveStudioScoring(rootResolved, body) });
          } else if (urlPath === '/__studio/item-art-layers') {
            reply(200, { ok: true, ...saveStudioItemArtLayers(rootResolved, body) });
          } else if (urlPath === '/__studio/custom-decks') {
            reply(200, { ok: true, ...saveStudioDecks(rootResolved, body) });
          } else if (urlPath === '/__studio/upload-art') {
            reply(200, { ok: true, ...saveStudioUploadedArt(rootResolved, body) });
          } else {
            reply(200, { ok: true, ...saveStudioArtLayers(rootResolved, body) });
          }
        }
        catch (error)
        {
          reply(error.statusCode || httpBadRequest, { ok: false, error: error.message });
        }
        return;
      }
      // An old content path still serves the file at its new home for one release.
      const rel = ResolvePathAlias(
        normalize(urlPath).replace(/^([/\\]|\.\.([/\\]|$))+/, '').split(sep).join('/'),
      );
      let filePath = rel ? join(rootResolved, rel) : rootResolved;
      if (!resolve(filePath).startsWith(rootResolved)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const authoring = rel && artCheckout && isAuthoringFile(rel);
      if (authoring) filePath = compositeSourcePath(rel, { root: rootResolved, assetRoot: artCheckout });
      const retainedDisplayMetadata = /^assets-display\/.*\.(?:json|md)$/i.test(rel)
        || /^assets\/studio-uploads\//i.test(rel)
        || /^music\/score\/.*\.m?js$/i.test(rel);
      const tree = checkout && !retainedDisplayMetadata ? packTreeOf(rel) : null;
      if (tree && !authoring) {
        try {
          filePath = artPath(rel, { root: rootResolved });
        } catch (err) {
          // The high tier, unfetched: its light twin (same id, smaller file).
          let twin = null;
          if (tree === HIGH_TREE) {
            try { twin = artPath(`assets-mobile/${rel.split(/[\\/]/g).join('/').slice(HIGH_TREE.length + 1)}`, { root: rootResolved }); } catch { /* the light pack is not fetched either */ }
          }
          if (!twin) {
            if (!notedMissing.has(tree)) { notedMissing.add(tree); console.error(`serve: ${err.message}`); }
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          if (!notedMissing.has('high-as-light')) { notedMissing.add('high-as-light'); console.error(`serve: ${err.message} — answering /assets/ with the light pack's twins meanwhile`); }
          filePath = twin;
        }
      }
      let s;
      try {
        s = await stat(filePath);
      } catch {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      if (s.isDirectory()) filePath = join(filePath, 'index.html');
      let body = await readFile(filePath);
      // THE BUILD STAMP ON THE PATH CONSTANTINE ACTUALLY PLAYS.
      //
      // run.bat / run.sh build the bundle and then serve THE SOURCE TREE, so
      // the screen he looks at is this server's output, not build/. If only
      // tools/bundle.mjs stamped the version, every screen he ever sees would
      // read `UNSTAMPED` and the whole feature would exist for a file he does
      // not open. So the digest is derived here too — same function, one home
      // (tools/buildversion.mjs), never a second copy of the arithmetic.
      //
      // It is derived PER REQUEST rather than once at boot: the dev server
      // stays up while the tree is edited, and a stamp that froze at boot would
      // name a source that is no longer there. That is the same "agreement that
      // drifts" this whole mechanism exists against, one process in.
      //
      // A FAILURE HERE IS VISIBLE, NOT SILENT. If the markers are gone the page
      // gets the unstamped module and the player reads `0.4.0+UNSTAMPED` on
      // three screens — loud, and honest about knowing nothing.
      //
      // AND THIS PATH NEVER BUMPS THE ORDINAL — it only READS it. A dev server
      // stays up across edits and re-derives per request; if it bumped, every
      // reload of an edited tree would burn a build number and rewrite a
      // committed file underneath whoever is working. So the ordinal is passed
      // on only when the recorded digest still matches the tree in front of us.
      // When it does not, nothing is passed and the page keeps `UNBUMPED`: the
      // version drops its tail rather than wearing an older build's number,
      // because a missing component is honest and a stale one that sorts is a
      // lie with a sort order. The digest beside it still names this exact tree.
      if (rel.split(/[\\/]/).join('/') === VERSION_MODULE) {
        try {
          const digest = sourceDigest(rootResolved).digest;
          // The ordinal and the date move together or not at all: both are
          // facts of the build that wrote buildordinal.json, so a tree that has
          // drifted from that record has neither, and half of a stale pair is
          // worse than none of it.
          let ordinal = null;
          let built = null;
          try {
            const rec = readOrdinal(rootResolved);
            if (rec.digest === digest) { ordinal = padOrdinal(rec.ordinal); built = rec.built; }
          } catch { /* no ordinal home: the page says UNBUMPED/UNDATED, which is true */ }
          // AND THIS PATH SAYS SO. Constantine plays the source tree through
          // this server; the bundle is a different artifact with different
          // bugs, and until now a screenshot could not tell them apart.
          body = Buffer.from(stampSource(body.toString('utf8'), digest, {
            ordinal, built, runPath: RUN_PATH_SERVE,
          }), 'utf8');
        } catch (err) {
          console.error(`serve: could not stamp ${VERSION_MODULE} — ${err.message}`);
          console.error('       the page will read UNSTAMPED, which is what it now knows.');
        }
      }
      // --watch only, and only the root's index.html: the live-reload listener.
      if (watch && resolve(filePath) === join(rootResolved, 'index.html')) {
        const html = body.toString('utf8');
        const at = html.toLowerCase().lastIndexOf('</body>');
        body = Buffer.from(at < 0 ? html + DEV_RELOAD_SCRIPT : html.slice(0, at) + DEV_RELOAD_SCRIPT + html.slice(at), 'utf8');
      }
      if (editorWrite && urlPath === '/tools/recipient-effects-runtime-preview.html'
          && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '')
          && /^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host || '')) {
        body = Buffer.from(body.toString('utf8').replace('<html ', '<html data-editor-write="on" '), 'utf8');
      }
      const type = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
      SendConditional(req, res, type, body, s.mtimeMs, rel.split(sep).join('/'));
    } catch {
      res.writeHead(500);
      res.end('Server error');
    }
  });

  return new Promise((done) => {
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`serve: port ${port} in use — trying ${port + 1}`);
        port += 1;
        listen();
      } else {
        throw err;
      }
    });
    const loopback = host === 'localhost';
    const listen = () => (host ? server.listen(port, loopback ? '127.0.0.1' : host) : server.listen(port));
    server.once('listening', async () => {
      // `port` 0 asks the OS for a free one; name the port it gave.
      port = server.address().port;
      if (loopback) {
        // Also answer on ::1, where localhost may resolve first; best-effort
        // (no IPv6, or the port taken there, leaves 127.0.0.1 alone).
        const v6 = createNetServer((socket) => server.emit('connection', socket));
        v6.on('error', () => {});
        v6.listen(port, '::1');
        server.on('close', () => v6.close());
      }
      const shown = !host || loopback || ['127.0.0.1', '::1', '0.0.0.0', '::'].includes(host) ? 'localhost' : host.includes(':') ? `[${host}]` : host;
      const url = `http://${shown}:${port}/`;
      const log = quiet ? () => {} : (line) => console.log(line);
      log(`\n  ▸ Ashen Spire is live at ${url}`);
      log(`    Serving ${rootResolved}`);
      if (watch) {
        const sendDev = (event, text) => { const msg = sseMessage(event, text); for (const c of devClients) c.write(msg); };
        const watcher = startWatch(rootResolved, sendDev);
        const beat = setInterval(() => { for (const c of devClients) c.write(': keep-alive\n\n'); }, 15000);
        beat.unref();
        const closeServer = server.close.bind(server);
        server.close = (cb) => { watcher.close(); clearInterval(beat); for (const c of devClients) c.end(); devClients.clear(); return closeServer(cb); };
        log('    Watching src, styles, content, games, engine and index.html: pages reload on change.');
      }
      log('    Press Ctrl+C to stop.\n');
      if (open) openBrowser(url);
      done({ server, url, port });
    });
    listen();
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2);
  const flag = (name, def) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : def;
  };
  serve({
    port: Number(flag('--port', 8080)),
    root: flag('--root', ROOT_DIR),
    assetRoot: flag('--asset-root', undefined),
    open: !args.includes('--no-open'),
    editorWrite: args.includes('--editor-write'),
    host: flag('--host', undefined),
    watch: args.includes('--watch'),
  });
}
