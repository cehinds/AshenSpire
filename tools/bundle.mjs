#!/usr/bin/env node
import {readLayeredArt} from './layered-art.mjs';
// tools/bundle.mjs — produce the built game: the pack-shaped HTML at
// build/AshenSpire.html (its packs/ and objects/ beside it), or with
// --single-file the self-contained light single file at
// build/download/AshenSpire.html (docs/EXTERNAL-ASSETS-PLAN.md step 8e).
//
// Zero dependencies (Node core only). Reads index.html, inlines every
// stylesheet, statically walks the ES-module import graph from src/main.js,
// and rewrites each module into a per-module CommonJS-style closure so the
// whole game runs from one classic <script> under file:// with no bundler,
// no server, and no module/CORS constraints.
//
// Usage: node tools/bundle.mjs [--light] [--single-file] [--out <dir>]

import { ScoreSpriteFiles, ScoreSpritePath } from './score-sprite-files.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, rmSync } from 'node:fs';
import bundleSyntax from './bundle-syntax.json' with { type: 'json' };
import vm from 'node:vm';
import { scanDynamicImports, commentRanges } from './dynamic-imports.mjs';
import { stripModulePreamble } from './js-preamble.mjs';
import { cardCutoutAssets } from './card-cutout-assets.mjs';
import { danglingLiteralAssets } from './literal-asset-references.mjs';

import { createHash } from 'node:crypto';
import { readdirSortedSync } from './dirorder.mjs';
import { MIME, runtimeAsset } from './assetmime.mjs';
import { MOBILE_ASSET_DIR, distinctAssetId } from './mobileart-policy.mjs';
import { headMetaTags } from './head-meta.mjs';
import { writePacks, inBuildOrDist, objectPath } from './asset-pack.mjs';
import { artDir, artPath, treeOf } from './art-source.mjs';
import { stripCssComments } from './css-strip.mjs';
import { externalizeCss, newTemplate, templateValue, slotIds } from './asset-css.mjs';
import { sourceDigest, stampSource, bumpOrdinal, padOrdinal, ORDINAL_HOME, VERSION_MODULE, RUN_PATH_BUNDLE, EDITION_HIGH, EDITION_LIGHT } from './buildversion.mjs';
import { dirname, resolve, relative, posix, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// Shared by the CSS url() pass and the assets/ sweep, so it is declared up here
// rather than beside either of them (const is not hoisted).
//
// Audio is here BEFORE any audio exists, deliberately. Vira's finding: the sweep
// skips unknown extensions silently, so the first .ogg anyone adds would be
// dropped from the single-file build without a word — and we would rediscover
// the art-less-build bug in a new medium. sfx.js and music.js already document
// the hooks (SFX_MANIFEST / MUSIC_MANIFEST), so the day they get used is coming.
// The table moved to tools/assetmime.mjs so this bundler and
// tools/verify-external.mjs cannot disagree about what ships. The reasoning
// that used to sit here — including why audio is listed before any audio
// exists — moved with it.


function canonicalText(text) {
  return text.replace(/\r\n?/g, '\n');
}

function readText(absPath) {
  return canonicalText(readFileSync(absPath, 'utf8'));
}

// A text asset is repository content, not a record of the checkout policy that
// materialised it. Windows may write an SVG with CRLF while Linux writes the
// same Git blob with LF; base64 preserves that irrelevant difference and used
// to make otherwise identical builds disagree. Keep this at the one byte-read
// seam used by BOTH the asset-map sweep and CSS url() inlining. Binary assets
// remain byte-for-byte untouched.
const TEXT_ASSET_EXTS = new Set(['.svg']);
function readAssetBytes(absPath) {
  const bytes = readFileSync(absPath);
  if (!TEXT_ASSET_EXTS.has(extname(absPath).toLowerCase())) return bytes;
  return Buffer.from(canonicalText(bytes.toString('utf8')), 'utf8');
}

// Repo-relative POSIX id for a file (e.g. "src/main.js"), used as module key.
function idOf(absPath) {
  return relative(ROOT, absPath).split(/[\\/]/).join('/');
}

// ---------------------------------------------------------------------------
// REFUSAL — one home for the output path, one home for the page, and the write
// is bound to the EXIT CODE rather than to any particular refusal path.
//
// #77 shipped property 3 — "a refused write must not leave a stale bundle
// silently in place" — on the parse path ONLY. Measured at d51b8e0, SEVEN of
// eight refusal paths left the previous good bundle standing at the output,
// byte-identical (d7373dde…) before and after: the strictness assertions, the
// language probe, an unresolved import, a non-relative import, an unhandled
// export form, a missing stylesheet. And the dangling-literal-asset check —
// which runs AFTER the write — printed `bundle.mjs: OK`, wrote a full 1.9 MiB
// PLAYABLE game, and then exited 1. A refusal that ships is worse than a
// refusal that leaves yesterday's build, and both are worse than the blank
// screen #77 already fixed, because Constantine's edit reads as "nothing
// happened" instead of as something visibly broken.
//
// WHY THE EXIT CODE AND NOT fail(). The obvious collapse is "whatever refuses
// writes the page" — put the write inside fail(). That closes today's seven and
// still lets tomorrow's eighth forget, because it only binds paths that go
// through fail(): a bare `process.exit(2)`, a throw, an assertion library, a
// future author who writes his own error exit. Binding to a NON-ZERO EXIT binds
// to the one thing every refusal has in common and none of them can route
// around. fail() below records a reason; it does not write. There is exactly
// one writer of this page, it sits on the way out, and a new refusal path
// cannot forget it because it never has to remember it.
// ---------------------------------------------------------------------------
// TWO SHAPES OF THE SAME BUILD, AND WHY BOTH EXIST.
//
// THE FLIP (docs/EXTERNAL-ASSETS-PLAN.md step 8e, owner answers 2, 3 and 6).
// Two shapes, and the pack shape is the default:
//
// Default (no flags): THE PACK SHAPE — the game file with no media inside it.
// tools/asset-pack.mjs writes a content-addressed store
// (`objects/<xx>/<sha256>.<ext>`) and one index per pack
// (`packs/<pack>-<digest12>.json`, each with its `.js` twin for file://, plus
// the `packs/fonts-<digest12>.js` sidecar) beside the HTML: `high`, `light`
// and `common` without --light (the light pack is the high tier's fallback),
// `light` and `common` with it. This file stamps ASSET_PACKS in
// src/ui/assetPacks.js, in memory, with each index's sha256 and the default
// tier, and writes `asset-base.json` ({"base":"./"}) beside the HTML. At boot
// the loader checks each index against that pin and resolves ids to objects
// through setBuiltInSource(). The CSS assets (the fonts and backdrops) are
// ASSET_CSS slots the loader fills from the index it used, and the two SVG
// masks are inlined (step 3b, tools/asset-css.mjs). The map-detail tiles and
// the shipped score are common ids too (step 3c), so no map-detail/ or music/
// folder is copied beside the HTML. It opens by double-click too while its
// folder stays together (step 4: the `.js` twins and the font sidecar). The
// HTML is about 9.5 MB. `--external-art`, the flag that used to choose this
// shape, is still accepted (and changes nothing) for one release.
//
// `--light`: the default tier is light, and only the light and common packs
// are carried (owner, 2026-09-26: "light only on dev/test"). Without it the
// default tier is high and all three packs are carried (release/main).
//
// `--single-file`: THE LIGHT SINGLE FILE, the one shape that still inlines.
// Every module, stylesheet and image travels inside one HTML, so it runs from
// file:// with no folder beside it — the reason this bundler rewrites ES
// modules into closures. Its art payloads are the light tier's, under the same
// `assets/…` keys, read from the fetched light pack (.art-cache/<tag>/light/,
// tools/art-source.mjs; the tree left at step 13). It is held to no byte budget
// (see the note before the write below). It is written to build/download/ by
// default, the path the Pages site and the in-game Download name (owner
// answer 3: one light-art single file is kept as the download). It is always
// light; --light beside it changes nothing.
//
// RETIRED AT 8e: the full-art single file (~255 MB; owner answer 6, FINISH
// D24) and `--mobile`, the separate mobile single file (owner answer 2, FINISH
// D23). One HTML picks the light or high tier at runtime (Settings → Display →
// Art quality), and the light single file is the phone-sized download. A
// `--mobile` run is refused by name rather than quietly building something else.
const ARGV = process.argv.slice(2);
if (ARGV.includes('--mobile')) {
  console.error('bundle.mjs: --mobile is retired (docs/EXTERNAL-ASSETS-PLAN.md step 8e, owner answer 2): the mobile edition is dropped.');
  console.error('  The pack-shaped build picks its tier at runtime; the light single file is `--single-file`.');
  process.exit(2);
}
const SINGLE_FILE = ARGV.includes('--single-file');
// Every build that is not the light single file is the pack shape.
const EXTERNAL_ART = !SINGLE_FILE;
// The light single file is light by definition.
const LIGHT = SINGLE_FILE || ARGV.includes('--light');
// The light tier's payloads come from the twin tree; only the shape tells the
// light single file and the light pack build apart.
const TWIN_ART = LIGHT;
const OUT_FLAG = ARGV.indexOf('--out');
if (OUT_FLAG >= 0 && !ARGV[OUT_FLAG + 1]) {
  console.error('bundle.mjs: --out needs a directory');
  process.exit(2);
}
// ONE HOME still, and the invariant below depends on it: the success write and
// the refusal write must resolve to the same file. Both read OUT_PATH, so a
// flag that moves the output moves both or neither.
const OUT_DIR = resolve(ROOT, OUT_FLAG >= 0 ? ARGV[OUT_FLAG + 1] : (SINGLE_FILE ? 'build/download' : 'build'));
const OUT_NAME = 'AshenSpire.html';
const OUT_PATH = resolve(OUT_DIR, OUT_NAME);
// Where an `assets/…` URL resolves from, for the copy pass and the CSS rewrite.
const EXTERNAL_ASSET_DIR = resolve(OUT_DIR, 'assets');

// Reasons collected by fail(). May legitimately be empty — a throw or a bare
// exit has none — and the page says so rather than inventing one.
const refusals = [];

function refusalPage(items, code) {
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const body = items.length
    ? `<ul>${items
        .map((e) => `<li>${e.id ? `<code>${esc(e.id)}${e.line ? ':' + e.line : ''}</code> — ` : ''}${esc(e.message)}</li>`)
        .join('')}</ul>`
    : `<ul><li>The build exited <code>${esc(code)}</code> without naming a reason. Run
       <code>node tools/bundle.mjs</code> in a terminal and read what it printed.</li></ul>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Ashen Spire — build failed</title>
<style>
 body{background:#14110f;color:#e8dfd2;font:16px/1.5 ui-monospace,Menlo,Consolas,monospace;margin:0;padding:32px}
 h1{color:#c9a227;font-size:20px;margin:0 0 8px}
 p{margin:0 0 16px;max-width:60rem}
 li{margin:0 0 6px}
 code{color:#ff8f6b}
</style></head><body>
<h1>This build did not happen</h1>
<p>The build refused, so no game was written. <strong>This page is standing
where the game would be</strong> — you are not looking at an older build by mistake.
Fix what it names below and build again.</p>
${body}
<p>Built ${new Date().toISOString()}</p>
</body></html>
`;
}

process.on('exit', (code) => {
  if (code === 0) return;
  try {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(OUT_PATH, refusalPage(refusals, code), 'utf8');
    console.error('  ' + idOf(OUT_PATH) + ' now holds a build-failed page, not a game.');
  } catch (err) {
    // Never mask the original failure with the failure to report it.
    console.error('  bundle.mjs: could not replace ' + idOf(OUT_PATH) + ' (' + err.message + ')'
      + ' — whatever is there now is NOT this build.');
  }
  // dist/ is a committed artifact and this tool does not own it; say plainly
  // that it is now older than the sources rather than quietly corrupting it.
  if (existsSync(resolve(ROOT, 'dist/AshenSpire.html'))) {
    console.error('  NOTE: dist/AshenSpire.html is untouched and therefore OLDER than these sources — do not run it and do not ship it until this builds.');
  }
});

function fail(msg, items) {
  console.error('bundle.mjs: ERROR — ' + msg);
  refusals.push(...(items && items.length ? items : [{ message: msg }]));
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 1. Parse index.html: ordered stylesheet hrefs + module entry src.
// ---------------------------------------------------------------------------
// Defer a content-import error to the normal graph and parse diagnostics. Those
// name the broken module and write the refusal page instead of leaving a stale game.
let compiledCardComponents, writeCardObjects, cardCompileError;
try {
  const compiler = await import('./card-components.mjs');
  writeCardObjects = compiler.writeCardObjects;
  compiledCardComponents = compiler.generateCardComponents(ROOT);
} catch (error) { cardCompileError = error; }
const indexPath = resolve(ROOT, 'index.html');
if (!existsSync(indexPath)) fail('index.html not found at ' + indexPath);
const indexHtml = readText(indexPath);

const cssHrefs = [];
{
  const re = /<link\b[^>]*\brel=["']stylesheet["'][^>]*>/gi;
  let m;
  while ((m = re.exec(indexHtml)) !== null) {
    const hrefMatch = /\bhref=["']([^"']+)["']/i.exec(m[0]);
    if (hrefMatch) cssHrefs.push(hrefMatch[1]);
  }
}
if (cssHrefs.length === 0) fail('no <link rel="stylesheet"> found in index.html');

let entrySrc = null;
{
  const m = /<script\b[^>]*\btype=["']module["'][^>]*>/i.exec(indexHtml);
  if (m) {
    const srcMatch = /\bsrc=["']([^"']+)["']/i.exec(m[0]);
    if (srcMatch) entrySrc = srcMatch[1];
  }
}
if (!entrySrc) fail('no <script type="module" src="..."> entry found in index.html');

// ---------------------------------------------------------------------------
// 2. Statically walk the import graph from the entry module.
// ---------------------------------------------------------------------------

// Match an import statement anchored at line start (optional leading whitespace).
// Captures the whole statement including a possibly multi-line brace list.
// Forms handled:
//   import { a, b as c } from './x.js';
//   import { \n a, \n b, \n } from './x.js';
//   import * as N from './x.js';
//   import './x.js';                       (side-effect only)
// Trailing empty statements are legal module syntax (e.g. `import './x.js';;`).
// Match a side-effect import first so the multi-line `from` form cannot swallow
// it together with a later named import.
// A JSON module carries an import attribute: `import x from './y.json' with { type: 'json' }`
// (or the older `assert`). The clause sits between the specifier and the semicolon.
const IMPORT_STATEMENT = bundleSyntax.importStatement;
const IMPORT_RE = new RegExp(
  [
    IMPORT_STATEMENT.sideEffect,
    IMPORT_STATEMENT.namedOpen + bundleSyntax.importAttributes + IMPORT_STATEMENT.tail,
  ].join(IMPORT_STATEMENT.alternative),
  IMPORT_STATEMENT.flags
);
// A one-line re-export from another module: `export { a, b as c } from './x.js';`
const RE_EXPORT = bundleSyntax.reExport;
const RE_EXPORT_RE = new RegExp(RE_EXPORT.line);
const REEXPORT_ALIAS_RE = new RegExp(RE_EXPORT.alias);
const DEFAULT_BINDING = bundleSyntax.defaultImportBinding;
const DEFAULT_IMPORT_RE = new RegExp(bundleSyntax.defaultImport);
const JSON_MODULE = bundleSyntax.jsonModule;
const LINE_BREAK = bundleSyntax.lineBreak;

// A JSON module's source: validated at bundle time, then one line exporting the data as default.
// JSON.parse over the stringified raw JSON preserves own __proto__ keys, -0, and huge numbers,
// and keeps any embedded import/export text on one escaped string line.
function jsonModuleSource(absPath, text)
{
  try
  {
    JSON.parse(text);
  }
  catch (err)
  {
    fail(JSON_MODULE.invalidMessage + idOf(absPath) + JSON_MODULE.messageJoiner + err.message);
  }
  return JSON_MODULE.exportPrefix + JSON.stringify(text) + JSON_MODULE.exportSuffix;
}

// A dynamic import the bundler can follow: `import('<relative literal>')`, one
// string-literal argument. The target is bundled like any module but its factory
// is NOT run at boot; the call becomes a Promise over the loader's require(), so
// a dev-only module costs nothing until the code path that asks for it runs.
// Every other `import(` form (template, variable, non-relative) is refused.
// tools/dynamic-imports.mjs finds them in code only, never in comments or strings.

function resolveSpecifier(fromAbs, spec) {
  if (!spec.startsWith('.')) {
    fail(
      'non-relative import "' + spec + '" in ' + idOf(fromAbs) +
      ' — the bundler only supports relative imports'
    );
  }
  const abs = resolve(dirname(fromAbs), spec);
  if (!existsSync(abs)) {
    fail('unresolved import "' + spec + '" from ' + idOf(fromAbs) + ' (looked at ' + abs + ')');
  }
  return abs;
}

// Discover the dependency specifiers in a module source: { static, dynamic }.
function findImportSpecifiers(src, fromAbs) {
  const specs = [];
  IMPORT_RE.lastIndex = 0;
  let m;
  while ((m = IMPORT_RE.exec(src)) !== null) {
    const spec = m[1] !== undefined ? m[1] : m[2];
    specs.push(spec);
  }
  for (const line of src.split(LINE_BREAK)) {
    const reExport = RE_EXPORT_RE.exec(line);
    if (reExport) {
      const [, , , reExportSpec] = reExport;
      specs.push(reExportSpec);
    }
  }
  const dynamic = [];
  for (const call of scanDynamicImports(src)) {
    if (call.spec === null) {
      fail('dynamic import() found in ' + idOf(fromAbs) + " — only import('./relative/literal.js') is supported by this bundler");
    }
    dynamic.push(call.spec);
  }
  return { static: specs, dynamic };
}

const entryAbs = resolve(ROOT, entrySrc);
if (!existsSync(entryAbs)) fail('entry module not found: ' + entrySrc);

// Graph walk (DFS), collecting modules in a stable order and detecting the set.
const sources = new Map(); // id -> raw source
const depsById = new Map(); // id -> [resolved ids]
const order = []; // discovery order (not strictly needed, but stable)

function visit(absPath) {
  const id = idOf(absPath);
  if (sources.has(id)) return;
  // Normalize CRLF -> LF at read time so all anchored regexes (import & export
  // matching) behave identically regardless of the file's line endings.
  const text = readText(absPath);
  if (absPath.endsWith(JSON_MODULE.extension))
  {
    sources.set(id, jsonModuleSource(absPath, text));
    depsById.set(id, []);
    order.push(id);
    return;
  }
  const src = text;
  sources.set(id, src);
  const found = findImportSpecifiers(src, absPath);
  // Dynamic targets join the walk (they are bundled); the factory of a
  // dynamic-only module still runs only on first use, never at boot.
  const deps = [...found.static, ...found.dynamic].map((s) => resolveSpecifier(absPath, s));
  depsById.set(id, deps.map(idOf));
  order.push(id);
  for (const d of deps) visit(d);
}
visit(entryAbs);

// ---------------------------------------------------------------------------
// 2b. Carry the art inside the file.
//
// Rendered images are referenced by paths BUILT AT RUNTIME
// (`assets/equipment/weapon_${id}.webp`), so no amount of source reading finds
// them — which is exactly how the standalone build shipped for months with the
// sprites silently falling back to placeholder rectangles. So: sweep assets/
// wholesale and hand the result to src/ui/assetmap.js, whose assetUrl() prefers
// the map when it is populated.
//
// Every file under assets/ goes in. Being deliberate about which ones is how
// the last hole opened; a build that carries one asset too many is a kilobyte,
// a build that misses one is a bug nobody sees.
// ---------------------------------------------------------------------------
// The `assets/…` ids are resolved against this path (CSS url()s name it); no
// file is read from it since docs/EXTERNAL-ASSETS-PLAN.md step 13 removed the tree.
const ASSET_DIR = resolve(ROOT, 'assets');
// The tree the payloads are READ from. The keys stay `assets/…` whatever it is,
// because the runtime builds those paths and never learns which edition it is.
// BOTH TIERS COME FROM THE FETCHED RELEASE (steps 12 and 13), through
// tools/art-source.mjs: the light pack's assets-mobile/ for a light build and
// the light single file, the high pack's assets/ for a high-default pack build,
// each verified by tools/fetch-art.mjs against the pin and the manifest. A
// sandbox that copied the trees under its own root reads those copies instead
// (ASHEN_ART_SOURCE=trees). A pack that is not fetched stops the build here.
let artSource = null;
try { artSource = artDir(TWIN_ART ? MOBILE_ASSET_DIR : 'assets'); } catch (e) { fail(e.message); }
const lightSource = TWIN_ART ? artSource : null;
const ART_DIR = artSource.dir;
const ART_FROM = `${artSource.from === 'cache' ? `the fetched ${TWIN_ART ? 'light' : 'high'} pack` : `${TWIN_ART ? MOBILE_ASSET_DIR : 'assets'}/ under this root (ASHEN_ART_SOURCE=trees)`}`;
// The common pack's files (the fonts) are never part of an art tier's sweep:
// they reach the page through CSS only, read from the common pack below.
const sweptPath = (rel) => !treeOf(posix.join('assets', rel.split(/[\\/]/g).join('/')));
const ASSET_MAP_ID = 'src/ui/assetmap.js';
// art-manifest.json, read once: the light records the twin sweep is held to,
// and the ids the literal-reference check accepts.
let manifestCache = null;
function artManifest() {
  if (!manifestCache) {
    try { manifestCache = JSON.parse(readFileSync(resolve(ROOT, 'art-manifest.json'), 'utf8')); }
    catch (e) { fail(`art-manifest.json cannot be read (${e.message}) — node tools/art-manifest.mjs --write`); }
  }
  return manifestCache;
}
// A FETCHED FILE IS HELD TO ITS RECORD BEFORE ITS BYTES ARE EMBEDDED. The
// cache's .verified marker says the pack was whole when fetch-art wrote it,
// not that nobody touched a file since; a local build reuses the cache without
// --recheck. So every cache byte this file inlines is checked against
// art-manifest.json's size and sha256 for that path (light, high or common).
let manifestRecordMap = null;
function manifestRecord(path) {
  if (!manifestRecordMap) {
    manifestRecordMap = new Map();
    for (const entry of Object.values(artManifest().assets || {})) {
      for (const tier of ['light', 'high', 'common']) {
        const rec = entry && entry[tier];
        if (rec && typeof rec.path === 'string') manifestRecordMap.set(rec.path, rec);
      }
    }
  }
  return manifestRecordMap.get(path);
}
function checkCachedBytes(absPath, manifestPath) {
  const raw = readFileSync(absPath);
  const rec = manifestRecord(manifestPath);
  const fix = 'node tools/fetch-art.mjs --recheck --refetch';
  if (!rec) fail(`${manifestPath}: the fetched cache holds a file art-manifest.json has no record of — ${fix}`);
  const sha = createHash('sha256').update(raw).digest('hex');
  if (raw.length !== rec.bytes || sha !== rec.sha256) {
    fail(`${manifestPath}: the fetched cache's bytes disagree with art-manifest.json (${raw.length} bytes, sha256 ${sha.slice(0, 12)}; the record says ${rec.bytes}, ${String(rec.sha256).slice(0, 12)}) — ${fix}`);
  }
}
let manifestIdSet = null;
const manifestIds = () => (manifestIdSet = manifestIdSet || new Set(Object.keys(artManifest().assets || {})));

function walkAssets(dir) {
  const out = [];
  // Sorted, not raw: the filesystem's order is a property of the machine, and it
  // reached the shipped bundle. tools/dirorder.mjs carries the whole reason.
  for (const entry of readdirSortedSync(dir, { withFileTypes: true })) {
    const abs = resolve(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkAssets(abs));
    else out.push(abs);
  }
  return out;
}

let mapEntries = 0;
let mapBytes = 0;
let copiedAssets = 0;
let packedDetail = 0;
let packedMusic = 0;
const skipped = []; // files under assets/ with no MIME mapping — reported, not silent
let authoringBytes = 0;
if (TWIN_ART) {
  // THE TWIN TREE IS SWEPT, THE MANIFEST IS THE ORACLE. A mobile build that
  // swept the light files alone would ship whatever happened to be there — the
  // art-less-build bug with a new address. So they are compared file for file
  // with art-manifest.json's light records before a byte is inlined: every art
  // id must have its light file, and nothing without a record may ride along.
  // (Step 12: the oracle was the assets/ tree; the manifest is what
  // art-manifest.mjs --check holds to both tiers, and it outlives the trees.)
  if (!existsSync(ART_DIR)) fail(`${idOf(ART_DIR)}/ is missing — node tools/fetch-art.mjs --pack light`);
  const rel = (dir) => walkAssets(dir).map((abs) => relative(dir, abs).split(/[\\/]/g).join('/'))
    .filter((p) => runtimeAsset(p) && MIME[extname(p).toLowerCase()] && sweptPath(p));
  const lightPrefix = `${MOBILE_ASSET_DIR}/`;
  const artEntries = Object.entries(artManifest().assets || {}).filter(([, entry]) => entry && !entry.common);
  // An art id with no light record (buildManifest writes `light: null` for a
  // missing twin) is a missing file, not one to leave out of the comparison.
  const hasLight = ([, entry]) => Boolean(entry.light) && typeof entry.light.path === 'string' && entry.light.path.startsWith(lightPrefix);
  const noLight = artEntries.filter((e) => !hasLight(e)).map(([id]) => `${id} (art-manifest.json has no light record)`);
  const want = new Set(artEntries.filter(hasLight).map(([, entry]) => entry.light.path.slice(lightPrefix.length)));
  const have = new Set(rel(ART_DIR));
  const missing = [...noLight, ...[...want].filter((p) => !have.has(p))];
  const stray = [...have].filter((p) => !want.has(p));
  if (missing.length || stray.length) {
    fail(`${ART_FROM} does not hold the light records of art-manifest.json — ${missing.length} missing, ${stray.length} stray; node tools/fetch-art.mjs --pack light`,
      [...missing.slice(0, 5).map((p) => ({ message: `missing twin: ${MOBILE_ASSET_DIR}/${p}` })),
        ...stray.slice(0, 5).map((p) => ({ message: `stray twin with no source: ${MOBILE_ASSET_DIR}/${p}` }))]);
  }
}
if (existsSync(ART_DIR) && sources.has(ASSET_MAP_ID)) {
  const pairs = [];
  // ONE DATA URI PER DISTINCT IMAGE. ~50 images are byte-identical to another
  // path (an outfit's menu and detail plate, a portrait shared by two sets);
  // inlining each copy cost the mobile file ~410 KB. A repeat becomes an alias
  // line after the map, pointing at the first key with the same bytes.
  const firstKeyOf = new Map();
  const aliases = [];
  for (const abs of walkAssets(ART_DIR)) {
    const assetPath = relative(ART_DIR, abs);
    // The fonts are the common pack's (assets/fonts/), never an art tier's:
    // CSS inlines them below (the single files) or the common index carries
    // them (the pack shape). Not read here at all.
    if (!sweptPath(assetPath)) continue;
    if (!runtimeAsset(assetPath)) {
      authoringBytes += statSync(abs).size;
      continue;
    }
    const mime = MIME[extname(abs).toLowerCase()];
    if (!mime) {
      // A LOUD COUNTER beside a quiet fallback. Skipping unknown types is the
      // right behaviour — README.md and .blend files don't belong in the
      // bundle — but skipping them SILENTLY is how the art vanished for months.
      // The build now says what it left behind.
      skipped.push(idOf(abs));
      continue;
    }
    const buf = readAssetBytes(abs);
    const key = posix.join('assets', relative(ART_DIR, abs).split(/[\\/]/g).join('/'));
    if (EXTERNAL_ART) {
      // THE SAME SWEEP, COUNTED, NOT COPIED. The pack shape carries the art as
      // objects named by their bytes (tools/asset-pack.mjs, written below from
      // art-manifest.json), so nothing is copied here; the sweep still runs so
      // the summary and the empty-sweep warning mean the same in both shapes.
      // verify-external C holds the packs to the manifest, and the manifest
      // test holds the manifest to these trees.
      copiedAssets += 1;
    } else {
      if (TWIN_ART && lightSource.from === 'cache') checkCachedBytes(abs, `${MOBILE_ASSET_DIR}/${relative(ART_DIR, abs).split(/[\\/]/g).join('/')}`);
      // (FONTS REACH THE PAGE THROUGH CSS ONLY, and are skipped above.
      // styles/kit.css names each face in an @font-face url(), which
      // inlineCssUrls turns into a data: URI; nothing asks the asset map for a
      // font. Mapping them too shipped every face twice, ~535 KB.)
      const id = distinctAssetId(buf, extname(abs));
      if (firstKeyOf.has(id)) {
        aliases.push([key, firstKeyOf.get(id)]);
        mapEntries += 1;
        continue;
      }
      firstKeyOf.set(id, key);
      pairs.push(`  ${JSON.stringify(key)}: "data:${mime};base64,${buf.toString('base64')}"`);
    }
    mapEntries += 1;
    mapBytes += buf.length;
  }
  const src = sources.get(ASSET_MAP_ID);
  if (!/\/\* ASSET_MAP_START \*\/[\s\S]*?\/\* ASSET_MAP_END \*\//.test(src)) {
    fail(`${ASSET_MAP_ID} has lost its ASSET_MAP markers — the bundler anchors on them`);
  }
  // The markers are checked in BOTH modes on purpose. External art leaves the
  // map empty rather than not caring about it: if the anchors ever vanish the
  // single-file build breaks, and finding that out only on the other build's
  // run is a worse day than finding it here.
  //
  // THE SINGLE FILES ARE UNTOUCHED by the pack shape: ASSET_PACKS stays null
  // in them, and the loader does nothing while ASSET_MAP is filled.
  if (!EXTERNAL_ART) sources.set(
    ASSET_MAP_ID,
    // A replacer FUNCTION: a string replacement would read `$&`, `$1`… in an
    // asset path as a pattern.
    src.replace(
      /\/\* ASSET_MAP_START \*\/[\s\S]*?\/\* ASSET_MAP_END \*\//,
      () => `/* ASSET_MAP_START */\nexport const ASSET_MAP = {\n${pairs.join(',\n')}\n};\n`
        + (aliases.length ? `for (const [alias, key] of ${JSON.stringify(aliases)}) ASSET_MAP[alias] = ASSET_MAP[key];\n` : '')
        + '/* ASSET_MAP_END */'
    )
  );
}

// ---------------------------------------------------------------------------
// 2b. THE PACKS (the pack shape: every build but --single-file) — docs/EXTERNAL-ASSETS-PLAN.md §3, step 3a.
//
// Written BEFORE the HTML, because the HTML pins what was written: each index's
// sha256 goes into ASSET_PACKS. tools/asset-pack.mjs reads every file from the
// fetched release (each pack's verified .art-cache, step 12; the trees only
// under tools/art-source.mjs's fallback), checks it against art-manifest.json,
// and refuses (writing nothing)
// when they disagree, so a stale manifest stops this build rather than
// shipping bytes the index does not describe. Its output guard holds here too:
// packs/ and objects/ are only ever written under build/ or dist/ (ignored) or
// outside the checkout.
// ---------------------------------------------------------------------------
// Portable builds inline branch-owned artwork. Web builds resolve the same
// IDs through the common pack, including Pages' shared content-addressed store.
const alternativeId = 'src/ui/alternativeArt.js';
if (!EXTERNAL_ART && sources.has(alternativeId)) {
  const map = {};
  const firstPathOf = new Map();
  const aliases = [];
  const catalogSource = sources.get('src/ui/alternativeArtCatalog.js');
  const catalog = JSON.parse(catalogSource.match(/^export const alternativeArtCatalog = (.+);$/m)[1]);
  catalog.filePaths ||= {};
  const cardSource = sources.get('src/content/alternativeCardAnimations.js');
  if (cardSource) {
    const cards = JSON.parse(cardSource.match(/^export const alternativeCardAnimations = (.+);$/m)[1]);
    for (const [file, hash] of Object.entries(cards.hashes)) {
      if (Object.hasOwn(catalog.hashes, file)) fail(`Duplicate alternative art: ${file}`);
      catalog.hashes[file] = hash;
      if (cards.filePaths?.[file]) catalog.filePaths[file] = cards.filePaths[file];
    }
  }
  const stanceSource = sources.get('src/content/alternativeSelectedStances.js');
  if (stanceSource) {
    const stances = JSON.parse(stanceSource.match(/^export const alternativeSelectedStances = (.+);$/m)[1]);
    for (const [file, hash] of Object.entries(stances.hashes)) {
      if (Object.hasOwn(catalog.hashes, file)) fail(`Duplicate alternative art: ${file}`);
      catalog.hashes[file] = hash;
      if (stances.filePaths?.[file]) catalog.filePaths[file] = stances.filePaths[file];
    }
  }
  const smashSource = sources.get('src/content/classSmashAnimations.js');
  if (smashSource) {
    const smash = JSON.parse(smashSource.match(/^export const classSmashAnimations = (.+);$/m)[1]);
    for (const [file, hash] of Object.entries(smash.hashes)) {
      if (Object.hasOwn(catalog.hashes, file)) fail(`Duplicate alternative art: ${file}`);
      catalog.hashes[file] = hash;catalog.filePaths[file] = smash.filePaths[file];
    }
  }
  const webp = bytes => 'data:image/webp;base64,' + bytes.toString('base64');
  for (const [file, expectedHash] of Object.entries(catalog.hashes)) {
    if (!/^(?:stances\/[a-z]+\/)?[a-zA-Z0-9-]+\.webp$/.test(file)) fail(`Invalid alternative art filename: ${file}`);
    const path = catalog.filePaths[file] || `assets-display/alternative/${file}`;
    if (!/^assets-display\/(alternative|shared)\/(?:stances\/[a-z]+\/)?[a-zA-Z0-9-]+\.webp$/.test(path) || !path.endsWith('/' + file)) fail(`Invalid display art path: ${path}`);
    const bytes = readFileSync(artPath(path));
    if (createHash('sha256').update(bytes).digest('hex') !== expectedHash) {
      fail(`Alternative art changed: ${file}. Run python tools/alternative-art-build.py to refresh its source identity.`);
    }
    if (firstPathOf.has(expectedHash)) aliases.push([path, firstPathOf.get(expectedHash)]);
    else {
      firstPathOf.set(expectedHash, path);
      map[path] = webp(bytes);
    }
  }
  for (const id of ScoreSpriteFiles(ROOT))
  {
    map[id] = webp(readFileSync(ScoreSpritePath(ROOT, id)));
  }
  sources.set(alternativeId, sources.get(alternativeId).replace(
    /\/\* ALTERNATIVE_ART_START \*\/[\s\S]*?\/\* ALTERNATIVE_ART_END \*\//,
    () => `/* ALTERNATIVE_ART_START */\nconst alternativeArtMap = ${JSON.stringify(map)};\n`
      + (aliases.length ? `for (const [alias, key] of ${JSON.stringify(aliases)}) alternativeArtMap[alias] = alternativeArtMap[key];\n` : '')
      + '/* ALTERNATIVE_ART_END */'));
}
const layeredArtId='src/ui/layeredArt.js';
if(!EXTERNAL_ART&&sources.has(layeredArtId)){
 const map=Object.fromEntries(readLayeredArt(ROOT).map(({id,bytes})=>[id,'data:image/webp;base64,'+bytes.toString('base64')]));
 const markers=/\/\* LAYERED_ART_START \*\/[\s\S]*?\/\* LAYERED_ART_END \*\//;
 if(!markers.test(sources.get(layeredArtId)))fail('Layered art markers missing');
 sources.set(layeredArtId,sources.get(layeredArtId).replace(markers,()=>`/* LAYERED_ART_START */\nconst layeredArtMap = ${JSON.stringify(map)};\n/* LAYERED_ART_END */`));
}
// The same PNG components ship through the common pack on web and inline in
// the portable game; neither build depends on proposal pages being hosted.
const cutoutModule = 'src/ui/layeredCardArt.js';
if (!EXTERNAL_ART && sources.has(cutoutModule)) {
  const map = Object.fromEntries(cardCutoutAssets(ROOT).map(a => [a.id, 'data:image/png;base64,' + a.bytes.toString('base64')]));
  sources.set(cutoutModule, sources.get(cutoutModule).replace(
    /\/\* CARD_CUTOUTS_START \*\/[\s\S]*?\/\* CARD_CUTOUTS_END \*\//,
    () => '/* CARD_CUTOUTS_START */\nconst cardCutoutMap = ' + JSON.stringify(map) + ';\n/* CARD_CUTOUTS_END */'));
}
const ASSET_PACKS_ID = 'src/ui/assetPacks.js';
const ASSET_PACKS_MARKERS = /\/\* ASSET_PACKS_START \*\/[\s\S]*?\/\* ASSET_PACKS_END \*\//;
const ASSET_CSS_MARKERS = /\/\* ASSET_CSS_START \*\/[\s\S]*?\/\* ASSET_CSS_END \*\//;
const DEFAULT_TIER = LIGHT ? 'light' : 'high';
const WEB_PACKS = LIGHT ? ['light', 'common'] : ['high', 'light', 'common'];
let packSummary = null;
const cssObjects = new Map(); // `assets/…` id → objects/… path: the default tier's and common's, for the inlined masks
if (sources.has(ASSET_PACKS_ID) && !ASSET_PACKS_MARKERS.test(sources.get(ASSET_PACKS_ID))) {
  fail(`${ASSET_PACKS_ID} has lost its ASSET_PACKS markers — the bundler anchors on them`);
}
if (sources.has(ASSET_PACKS_ID) && !ASSET_CSS_MARKERS.test(sources.get(ASSET_PACKS_ID))) {
  fail(`${ASSET_PACKS_ID} has lost its ASSET_CSS markers — the bundler anchors on them`);
}
// The web edition's stylesheets, href → CSS to inline, written in 2b (step 3b);
// the single files never fill it and inline through inlineCssUrls below.
const externalStyles = new Map();
let assetCss = null;
let cssSlotUrls = 0;
let cssMasksInlined = 0;
if (EXTERNAL_ART) {
  if (!sources.has(ASSET_PACKS_ID)) fail(`${ASSET_PACKS_ID} is not in the import graph — the web edition would pin packs nothing loads`);
  try {
    packSummary = writePacks({ root: ROOT, out: OUT_DIR, packs: WEB_PACKS, source: 'auto' });
  } catch (e) {
    fail(`the asset packs could not be written to ${idOf(OUT_DIR)}: ${e.message}`,
      (e.problems || []).slice(0, 8).map((message) => ({ message })));
  }
  if (packSummary) {
    // The masks are inlined from the default tier's objects (2b's CSS pass below).
    for (const pack of ['common', DEFAULT_TIER]) {
      const entries = JSON.parse(readFileSync(resolve(OUT_DIR, packSummary.packs[pack].index), 'utf8'));
      for (const [id, [sha]] of Object.entries(entries)) cssObjects.set(id, objectPath(sha, id));
    }
    const pin = {
      schema: 1,
      tier: DEFAULT_TIER,
      packs: Object.fromEntries(Object.entries(packSummary.packs).map(([pack, p]) => [pack,
        { index: p.index, sha256: p.sha256, ids: p.ids, objects: p.objects, bytes: p.bytes }])),
      fonts: packSummary.fonts ? { file: packSummary.fonts.file, sha256: packSummary.fonts.sha256, faces: packSummary.fonts.faces } : null,
    };
    // A replacer FUNCTION, for the reason the ASSET_MAP one gives.
    sources.set(ASSET_PACKS_ID, sources.get(ASSET_PACKS_ID).replace(ASSET_PACKS_MARKERS,
      () => `/* ASSET_PACKS_START */\nexport const ASSET_PACKS = ${JSON.stringify(pin)};\n/* ASSET_PACKS_END */`));

    // THE CSS ASSETS (step 3b; tools/asset-css.mjs says the shape). Here, not
    // in section 4, because the template is stamped into a MODULE, and the
    // modules are transformed before the HTML is assembled. The fonts' and
    // backdrops' url()s become ASSET_CSS slots, which the loader fills from
    // the index it actually used; the two SVG masks are inlined from their
    // objects. Every slot must name an id the loader can find whichever tier
    // it ends on: the common pack (the fonts), or EVERY art tier this build
    // carries (high and light on a high-default build), so the high → light
    // fallback has a light backdrop to show.
    const template = newTemplate();
    const lists = Object.fromEntries(WEB_PACKS.map((pack) => [pack,
      new Set(Object.keys(JSON.parse(readFileSync(resolve(OUT_DIR, packSummary.packs[pack].index), 'utf8'))))]));
    const idFor = (cssAbs) => (ref) => {
      const fromAssets = relative(ASSET_DIR, resolve(dirname(cssAbs), ref.split('?')[0].split('#')[0]));
      // The packs carry assets/ ids only. A url naming anything else is not
      // shipped by this mode at all, so it would be a guaranteed 404.
      if (fromAssets.startsWith('..')) fail(`CSS url outside assets/ cannot ship in the pack shape: ${ref}`);
      return posix.join('assets', fromAssets.split(/[\\/]/g).join('/'));
    };
    const inlineData = (id) => {
      const rel = cssObjects.get(id);
      if (!rel) fail(`CSS url names ${id}, which no ${DEFAULT_TIER} or common pack index lists`);
      return `data:${MIME[extname(id).toLowerCase()]};base64,${readAssetBytes(resolve(OUT_DIR, rel)).toString('base64')}`;
    };
    for (const href of cssHrefs) {
      const cssAbs = resolve(ROOT, href);
      if (!existsSync(cssAbs)) fail('stylesheet not found: ' + href);
      try {
        externalStyles.set(href, externalizeCss(stripCssComments(readText(cssAbs)), { idFor: idFor(cssAbs), inlineData, template }));
      } catch (e) {
        fail(`${href}: ${e.message}`);
      }
    }
    assetCss = templateValue(template);
    const artTiers = WEB_PACKS.filter((pack) => pack !== 'common');
    for (const id of slotIds(assetCss)) {
      if (lists.common.has(id)) continue;
      const missing = artTiers.filter((pack) => !lists[pack].has(id));
      if (missing.length) fail(`CSS url names ${id}, which the ${missing.join(' and ')} pack index${missing.length > 1 ? 'es do' : ' does'} not list — the loader could not fill its ASSET_CSS slot on that tier`);
    }
    cssSlotUrls = template.urls - template.inlined;
    cssMasksInlined = template.inlined;
    sources.set(ASSET_PACKS_ID, sources.get(ASSET_PACKS_ID).replace(ASSET_CSS_MARKERS,
      () => `/* ASSET_CSS_START */\nexport const ASSET_CSS = ${JSON.stringify(assetCss)};\n/* ASSET_CSS_END */`));
  }
}

// ---------------------------------------------------------------------------
// 2c. THE BUILD VERSION — DERIVED HERE, NEVER TYPED IN THE TREE.
//
// Constantine asked for the build version on three screens. The reasoning for
// the scheme lives in src/buildversion.js; the two facts this file needs are:
//
//   · the digest is a function of the SOURCE ON DISK, so a rebuild from the
//     same tree produces the same bytes and tools/rebuild-matches.mjs stays
//     GREEN. A ref-derived stamp would make that check red forever, and it is
//     the only generative one in the tree.
//   · the injection is IN MEMORY, exactly like ASSET_MAP above. Nothing is
//     written back to src/, so the file the digest covers never moves because
//     of the digest, and there is no second-order commit to chase.
//   · THE ORDINAL IS THE ONE EXCEPTION AND IT IS WRITTEN, NOT INJECTED FROM
//     THIN AIR. It cannot be re-derived on the spot, because it is a fact of
//     HISTORY and history advances by exactly the commit that carries this
//     bundle. So it is computed once, here, and COMMITTED — which turns it into
//     a fact of the source tree, the only kind this bundle may carry. The write
//     is conditional on the digest having moved, which is what keeps
//     rebuild-matches green; see bumpOrdinal().
//
// It refuses rather than skips. A bundler that quietly ships `UNSTAMPED`
// because a marker got renamed hands a player a version that says nothing,
// and says nothing about saying nothing.
// ---------------------------------------------------------------------------
if (!sources.has(VERSION_MODULE)) {
  fail(`${VERSION_MODULE} is not in the import graph — no screen in this build could say which build drew it`);
}
let buildDigest = null;
try {
  // THE ONE PLACE THE ORDINAL IS EVER WRITTEN — Constantine's "auto bump on
  // build", taken at its word. It rewrites buildordinal.json only when the
  // digest has moved, so a rebuild of an unchanged tree writes nothing and
  // reproduces the committed bundle byte for byte (tools/rebuild-matches.mjs).
  // tools/serve.mjs deliberately does NOT do this: a dev server that bumped
  // would burn an ordinal per reload and dirty the tree doing it.
  const ord = bumpOrdinal(ROOT);
  buildDigest = ord.digest;
  if (ord.bumped) console.log(`bundle: build ordinal → ${padOrdinal(ord.ordinal)} (the source moved; ${ORDINAL_HOME} rewritten)`);
  // THE RUN PATH IS SAID HERE BECAUSE ONLY HERE KNOWS IT. What this function
  // produces is one HTML file a player opens on its own; tools/serve.mjs says
  // the other thing in its own words. Neither infers, and there is no third
  // site that could disagree with both.
  sources.set(VERSION_MODULE, stampSource(sources.get(VERSION_MODULE), buildDigest, {
    ordinal: padOrdinal(ord.ordinal),
    built: ord.built,
    runPath: RUN_PATH_BUNDLE,
    // The edition is the build's DEFAULT TIER (step 8e): `light` or `high` for
    // the pack shape, always `light` for the light single file. Same digest,
    // same ordinal, different art, so Settings → About says which.
    edition: LIGHT ? EDITION_LIGHT : EDITION_HIGH,
  }));
} catch (err) {
  fail(`could not derive the build version: ${err.message}`);
}

// ---------------------------------------------------------------------------
// 3. Transform each module source: imports -> require, strip exports, and
//    append Object.assign(module.exports, {...}) for the collected names.
// ---------------------------------------------------------------------------

// Rewrite a single import statement (already isolated as `stmt`) into a require.
// Returns the replacement string.
// Keep the rewritten statement on the same number of lines as the original.
// A multi-line `import { a,\n b } from '...'` collapsing to one line shifts
// every line below it, and then a parse error's reported line points at the
// wrong place — a check that names the wrong line is worse than one that names
// none (#77 property 2).
function padLines(original, replacement) {
  const lost = original.split('\n').length - replacement.split('\n').length;
  return lost > 0 ? replacement + '\n'.repeat(lost) : replacement;
}

function rewriteImport(stmt, fromAbs) {
  // Namespace import:  import * as N from '...'
  let m = /^([ \t]*)import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s*['"]([^'"]+)['"](?:[ \t]*;)*[ \t]*$/.exec(stmt);
  if (m) {
    const [, indent, name, spec] = m;
    const id = idOf(resolveSpecifier(fromAbs, spec));
    return padLines(stmt, `${indent}const ${name} = require(${JSON.stringify(id)});`);
  }

  // Default import (JSON modules and default-exporting modules):  import x from '...'
  m = DEFAULT_IMPORT_RE.exec(stmt);
  if (m) {
    const [, indent, name, spec] = m;
    const id = idOf(resolveSpecifier(fromAbs, spec));
    return padLines(stmt, indent + DEFAULT_BINDING.open + name + DEFAULT_BINDING.middle
      + JSON.stringify(id) + DEFAULT_BINDING.close);
  }

  // Named import (possibly multi-line):  import { a, b as c } from '...'
  m = /^([ \t]*)import\s*\{([\s\S]*)\}\s*from\s*['"]([^'"]+)['"](?:[ \t]*;)*[ \t]*$/.exec(stmt);
  if (m) {
    const [, indent, body, spec] = m;
    const id = idOf(resolveSpecifier(fromAbs, spec));
    const parts = body
      .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const am = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(s);
        if (am) return `${am[1]}: ${am[2]}`; // { a as c } -> { a: c }
        return s;
      });
    return padLines(stmt, `${indent}const { ${parts.join(', ')} } = require(${JSON.stringify(id)});`);
  }

  // Side-effect-only import:  import '...'
  m = /^([ \t]*)import\s*['"]([^'"]+)['"](?:[ \t]*;)*[ \t]*$/.exec(stmt);
  if (m) {
    const [, indent, spec] = m;
    const id = idOf(resolveSpecifier(fromAbs, spec));
    return padLines(stmt, `${indent}require(${JSON.stringify(id)});`);
  }

  fail('could not parse import statement in ' + idOf(fromAbs) + ':\n' + stmt);
}

// Transform export declarations/statements line-anchored, and gather names.
function transformModule(id, src, absPath) {
  const exportedNames = new Set();

  // First, rewrite import statements (may span multiple lines). We do this by
  // matching whole import statements with the same anchored regex used for
  // discovery, and replacing each with its require() form.
  let out = src.replace(IMPORT_RE, (stmt) => rewriteImport(stmt, absPath));
  // import('./x.js') -> require.dyn("src/x.js"): a Promise of the same exports
  // object a static `import * as N` gets, factory run on first call. The promise
  // is cached per target (assembleRuntime), so a module whose evaluation threw
  // rejects the same way every time, as native import() does.
  for (const call of scanDynamicImports(out).reverse()) {
    out = out.slice(0, call.start)
      + `require.dyn(${JSON.stringify(idOf(resolveSpecifier(absPath, call.spec)))})`
      + out.slice(call.end);
  }

  // Now process exports, line by line, anchored at line start. Normalize CRLF
  // to LF so anchored per-line regexes (which use `$`, and `.` that excludes
  // \r) match cleanly regardless of the source file's line endings.
  const lines = out.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // export { a, b as c } from './x.js';   (re-export: bind each name, then export it)
    let m = RE_EXPORT_RE.exec(line);
    if (m) {
      const [, indent, body, spec] = m;
      const id = idOf(resolveSpecifier(absPath, spec));
      const parts = body.split(RE_EXPORT.nameSeparator).map((s) => s.trim()).filter(Boolean).map((s) => {
        const alias = REEXPORT_ALIAS_RE.exec(s);
        if (!alias) {
          exportedNames.add(s);
          return s;
        }
        const [, original, renamed] = alias;
        exportedNames.add(renamed);
        return original + RE_EXPORT.aliasJoiner + renamed;
      });
      lines[i] = indent + RE_EXPORT.bindingOpen + parts.join(RE_EXPORT.bindingSeparator)
        + RE_EXPORT.bindingMiddle + JSON.stringify(id) + RE_EXPORT.bindingClose;
      continue;
    }

    // export { a, b as c };   (re-export of local bindings; no `from`)
    m = /^([ \t]*)export\s*\{([^}]*)\}\s*;?[ \t]*$/.exec(line);
    if (m) {
      const body = m[2];
      body
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => {
          const am = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(s);
          exportedNames.add(am ? am[2] : s); // exported-as name is what's public
        });
      lines[i] = ''; // drop the statement; assignment appended at end of module
      continue;
    }

    // export function NAME / export class NAME
    m = /^([ \t]*)export\s+(async\s+)?(function\*?|class)\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (m) {
      exportedNames.add(m[4]);
      lines[i] = line.replace(/^([ \t]*)export\s+/, '$1');
      continue;
    }

    // export const/let/var NAME (possibly multiple declarators on the line)
    m = /^([ \t]*)export\s+(const|let|var)\s+(.*)$/.exec(line);
    if (m) {
      // Collect the leading identifier of each top-level declarator on this line.
      // Sources here declare one name per `export const` line, but handle the
      // simple `a = ..., b = ...` case defensively by taking each declarator's head.
      const declHead = m[3];
      // Grab the first identifier (the binding name). Destructuring is not used
      // in any `export const` in this codebase; take the leading identifier.
      const nameMatch = /^([A-Za-z_$][\w$]*)/.exec(declHead.trim());
      if (nameMatch) exportedNames.add(nameMatch[1]);
      lines[i] = line.replace(/^([ \t]*)export\s+/, '$1');
      continue;
    }

    // Any other `export ...` we did not anticipate — fail loudly.
    if (/^[ \t]*export\b/.test(line)) {
      fail('unhandled export form in ' + id + ' at line ' + (i + 1) + ':\n' + line);
    }
  }

  let body = lines.join('\n');

  // Append the exports assignment (only if there is something to export).
  if (exportedNames.size > 0) {
    const names = [...exportedNames];
    body += `\n\nObject.assign(module.exports, { ${names.join(', ')} });\n`;
  }

  return { body, exportedNames: [...exportedNames] };
}

// BACKSTOP. A native import() must never reach the shipped script (it would
// fetch over file:// and fail at runtime). Every literal call was rewritten
// above, so any `import(` text left in a body is one the scanner missed, or a
// string that spells it. Fail loudly, naming file and line. Only a match that
// lies inside a comment is exempt (commentRanges: a mask with no regex-vs-division
// guess, so when it is unsure the text is code and the build fails).
function assertNoNativeImport(id, body) {
  const lines = body.split('\n');
  const re = /\bimport(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*\(/g;
  const comments = commentRanges(body);
  let m;
  while ((m = re.exec(body)) !== null) {
    if (comments.some(([a, b]) => m.index >= a && m.index < b)) continue;
    const line = body.slice(0, m.index).split('\n').length;
    fail('native import( left in ' + id + ' at line ' + line + ' after transform — the bundler could not follow it:\n' + lines[line - 1].trim());
  }
}

const transformed = new Map(); // id -> body
for (const id of order) {
  const absPath = resolve(ROOT, id);
  const { body } = transformModule(id, sources.get(id), absPath);
  // Post-condition: no stray top-level import/export keywords remain.
  if (/^[ \t]*(import|export)\b/m.test(body)) {
    const badLine = body.split('\n').find((l) => /^[ \t]*(import|export)\b/.test(l));
    fail('module ' + id + ' still has a top-level import/export after transform:\n' + badLine);
  }
  assertNoNativeImport(id, body);
  // Keep authored documentation in source, but omit non-license leading
  // comments from the shipped factory. Stop at its first code token: this is
  // deliberately not a JavaScript lexer or an in-body comment minifier.
  transformed.set(id, stripModulePreamble(body));
}

// ---------------------------------------------------------------------------
// 4. Emit build/AshenSpire.html
// ---------------------------------------------------------------------------

// Assets referenced from CSS url(...) must travel INSIDE the single file, or
// the standalone build silently loses them (the act backdrops, and anything
// added later). Rewrite each url() to a base64 data: URI, resolved relative to
// the stylesheet. Absolute/remote/data: urls are left alone; a missing file is
// a hard fail rather than a silently blank background.
//
// The pack shape (every build but --single-file) does not come through here: its url()s
// became ASSET_CSS slots and inlined masks in section 2b (tools/asset-css.mjs).
// Left alone they would be wrong twice over: authored relative to the
// STYLESHEET (`../assets/bg/bg_act1.webp` from styles/), they resolve against
// the DOCUMENT once inlined into a <style> and climb out of the output folder;
// and a url() that names one tier's object directly bypasses the loader, so a
// high-default build whose high index failed would still ask for high objects.
let inlinedAssets = 0;
let inlinedAssetBytes = 0;

function inlineCssUrls(css, cssAbs) {
  return stripCssComments(css).replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, _q, ref) => {
    if (/^(data:|https?:|\/\/)/i.test(ref)) return whole;
    const assetAbs = resolve(dirname(cssAbs), ref.split('?')[0].split('#')[0]);
    const ext = extname(assetAbs).toLowerCase();
    const mime = MIME[ext];
    // A file of a tree the art packs carry (the fonts, assets/fonts/) is read
    // from its fetched pack (tools/art-source.mjs; step 12), in every edition.
    const fromRoot = idOf(assetAbs);
    if (treeOf(fromRoot)) {
      let payload;
      try { payload = artPath(fromRoot); } catch (e) { fail(`${ref}: ${e.message}`); }
      if (!existsSync(payload)) fail(`asset referenced from CSS not found: ${ref} (${idOf(payload)})`);
      if (!mime) fail(`unsupported CSS asset type '${ext}' for ${ref}`);
      if (resolve(payload) !== resolve(ROOT, fromRoot)) checkCachedBytes(payload, fromRoot);
      const buf = readAssetBytes(payload);
      inlinedAssets += 1;
      inlinedAssetBytes += buf.length;
      return `url("data:${mime};base64,${buf.toString('base64')}")`;
    }
    if (!TWIN_ART && !existsSync(assetAbs)) fail(`asset referenced from CSS not found: ${ref}`);
    if (!mime) fail(`unsupported CSS asset type '${ext}' for ${ref}`);
    if (TWIN_ART && !EXTERNAL_ART) {
      // Same rule as the sweep: the stylesheet names the source, the payload
      // comes from the twin. A url() that points outside assets/ has no twin
      // and is refused, exactly as the pack shape refuses it.
      const fromAssets = relative(ASSET_DIR, assetAbs);
      if (fromAssets.startsWith('..')) fail(`CSS url outside assets/ has no mobile twin: ${ref}`);
      const twin = resolve(ART_DIR, fromAssets);
      if (!existsSync(twin)) fail(`CSS asset has no light file in ${ART_FROM}: ${ref} — node tools/fetch-art.mjs --pack light`);
      if (lightSource.from === 'cache') checkCachedBytes(twin, `${MOBILE_ASSET_DIR}/${fromAssets.split(/[\\/]/g).join('/')}`);
      const buf = readAssetBytes(twin);
      inlinedAssets += 1;
      inlinedAssetBytes += buf.length;
      return `url("data:${mime};base64,${buf.toString('base64')}")`;
    }
    const buf = readAssetBytes(assetAbs);
    inlinedAssets += 1;
    inlinedAssetBytes += buf.length;
    return `url("data:${mime};base64,${buf.toString('base64')}")`;
  });
}

// Inline CSS in index.html order.
const styleBlocks = cssHrefs.map((href) => {
  const cssAbs = resolve(ROOT, href);
  if (!existsSync(cssAbs)) fail('stylesheet not found: ' + href);
  const css = EXTERNAL_ART ? externalStyles.get(href) : inlineCssUrls(readText(cssAbs), cssAbs);
  return `  <style data-src="${href}">\n${css}\n  </style>`;
});

// Build the module registry. Guard the closing script tag inside sources by
// splitting any literal "</script" occurrence (none expected, but be safe).
function guardScript(s) {
  return s.replace(/<\/script/gi, '<\\/script');
}

// ---------------------------------------------------------------------------
// PARSE GATE (#77) — refuse to write a bundle we could not parse.
//
// Law 1 clause 5 already named this failure in its own words: "a syntax error
// that dies before the validator runs and hands Constantine a blank screen
// violates this clause even while the validator is perfect." It was not a new
// finding, it was an unpaid one. Reproduced on dev before this was written: one
// dropped brace in src/content/statuses.js gave `bundle.mjs: OK`, exit 0,
// `verify-shipped: OK — 4 checks passed`, and a game whose #app had ZERO
// children. Only tests/run-node.mjs caught it, and the edit-and-run path does
// not go through the suite.
//
// This file already reads every module; all it lacked was the nerve to check
// what it read. Each transformed body is compiled — not executed — and a
// failure names the FILE and the LINE, because clause 5's whole demand is that
// bad data names the entry. Line numbers are exact because rewriteImport pads
// its replacements to the original line count (see padLines).
// ONE HOME for the module wrapper. Bjorn's defect: the comment below used to
// claim each body was "compiled inside the same wrapper the runtime uses" while
// the gate and the runtime were TWO COPIES with nothing checking they agree —
// and they disagreed on the thing that matters. The runtime's factories sit
// inside `"use strict"` (the IIFE below); the gate's did not. So the gate
// parsed sloppy and the browser parsed strict, and a whole class walked
// through: `energy: 010` built clean, exit 0, and handed over a blank screen
// with only `Octal literals are not allowed in strict mode` in the console.
// Duplicate parameter names, `with`, and `delete x` passed the same way.
//
// The hole was invisible for a specific reason worth keeping: src/ is ESM and
// therefore ALREADY STRICT — and the transform strips the import/export that
// made it so. The gate was the one place the strictness had to be restored by
// hand, and it was the one place nobody did.
//
// This is Law 0's fourth clause pointed at the gate that enforces Law 1
// clause 5, so the fix is not just "add the words": the signature has ONE home
// and the runtime's strictness is ASSERTED below rather than assumed.
//
// #77 left two more copies of exactly this shape behind, and both are closed
// here. They are one class, not two bugs: a second copy IS an instrument that
// cannot fail, because nothing is checking the copies against each other.
//
//   1. The runtime-strictness guard below was a REGEX over `runtime` — and
//      `runtime` is this template AFTER all 93 module bodies are interpolated
//      into it. So any content file containing the most ordinary preamble in
//      JavaScript, `(function () { "use strict"; … })()`, satisfied it.
//      Reproduced at 18aab6f: runtime directive removed plus one such preamble
//      in src/content/balance.js gave `bundle.mjs: OK`, exit 0, and a shipped
//      runtime whose IIFE was not strict. The regex is DELETED, not tightened:
//      a regex that "looks right" is an instrument that cannot fail, and no
//      amount of tightening changes where it looks. The wrapper's opening text
//      is a named constant and the assertion is `startsWith` against it —
//      content lives after position 0 and can never satisfy that.
//   2. The loader's `factory(module, module.exports, require)` call was a
//      second copy of MODULE_FN's parameter list. Reproduced at 18aab6f: give
//      MODULE_FN a fourth parameter the way Bjorn did and the emitted bundle
//      declares four and is called with three, exit 0, nothing said so. The
//      parameters and the arguments now come from ONE table.
//
// STRICT_DIRECTIVE is one home for a THIRD copy, and it is load-bearing rather
// than tidy: `startsWith(RUNTIME_OPEN)` cannot see a hand that edits
// RUNTIME_OPEN itself, so hoisting alone would have traded the regex's
// false-pass for a blind spot the regex did not have. With the gate's prologue
// and the runtime's opening built from the same token, gate-sloppy /
// browser-strict — #77's whole defect — is not expressible.
const STRICT_DIRECTIVE = '"use strict";';

// The module factory's signature, one home: [parameter name, the argument the
// loader passes for it]. Both the declaration and the call site are derived
// from this, so an added parameter reaches both or neither.
const MODULE_SIGNATURE = [
  ['module', 'module'],
  ['exports', 'module.exports'],
  ['require', 'require'],
];
const MODULE_FN = `function (${MODULE_SIGNATURE.map(([param]) => param).join(', ')}) {`;
const MODULE_CALL = `factory(${MODULE_SIGNATURE.map(([, arg]) => arg).join(', ')});`;

// The runtime IIFE's opening — the text the strictness assertion checks, and
// the reason it can be checked at all.
const RUNTIME_OPEN = `(function () {\n  ${STRICT_DIRECTIVE}\n`;

const parseErrors = [];
for (const id of order) {
  const body = transformed.get(id);
  try {
    // Same signature as the runtime (MODULE_FN, one home) and — the part that
    // was missing — the same STRICTNESS, now from the same token the runtime
    // opens with (STRICT_DIRECTIVE, one home). The directive shares the
    // wrapper's opening line so the body still starts on line 2 and the -1
    // offset below stays exact. Compiling never runs it.
    new vm.Script(`${STRICT_DIRECTIVE} (${MODULE_FN}\n${body}\n})`, { filename: id });
  } catch (err) {
    // vm reports the line within the wrapper; subtract the line we added.
    const at = /:(\d+)\n/.exec(err.stack || '');
    const line = at ? Math.max(1, Number(at[1]) - 1) : null;
    parseErrors.push({ id, line, message: (err.message || String(err)).split('\n')[0] });
  }
}

if (parseErrors.length) {
  // PROPERTY 3, and it is no longer this path's private business. The page,
  // the output path and the dist/ note used to be written HERE, which is why
  // the other seven refusal paths did not have them. They live at the one home
  // above now; this path only supplies the rows, which is the one thing it
  // knows that the exit hook does not.
  const rows = parseErrors
    .map((e) => `  ${e.id}${e.line ? ':' + e.line : ''}  ${e.message}`)
    .join('\n');
  fail('refusing to write a bundle that does not parse:\n' + rows, parseErrors);
}

if (cardCompileError) fail('Card component generation failed: ' + (cardCompileError.stack || cardCompileError));

const entryId = idOf(entryAbs);
const moduleEntries = order
  .map((id) => {
    const body = guardScript(transformed.get(id));
    return `${JSON.stringify(id)}: ${MODULE_FN}\n${body}\n}`;
  })
  .join(',\n');

// ONE HOME for the loader. The real runtime and the signature probe below are
// the SAME code with a different registry — a probe against a re-typed copy of
// the loader would be a check on my transcription, not on what ships.
function assembleRuntime(entries, rootId) {
  // Present only when some module has a dynamic import, so a bundle without one
  // is byte-identical to what it was before dynamic imports were supported.
  const hasDynamicImports = entries.includes('require.dyn(');
  const DYN_HELPER = `
  var __dyn = {};
  require.dyn = function (id) {
    return __dyn[id] || (__dyn[id] = Promise.resolve().then(function () { return require(id); }));
  };`;
  return `${RUNTIME_OPEN}  var __modules = {
${entries}
  };
  var __cache = {};${hasDynamicImports ? '\n  var __errors = Object.create(null);' : ''}
  function require(id) {${hasDynamicImports ? '\n    if (Object.prototype.hasOwnProperty.call(__errors, id)) throw __errors[id];' : ''}
    if (Object.prototype.hasOwnProperty.call(__cache, id)) return __cache[id].exports;
    var factory = __modules[id];
    if (!factory) throw new Error("Module not found: " + id);
    var module = { exports: {} };
    __cache[id] = module;
    ${hasDynamicImports ? `try { ${MODULE_CALL} } catch (error) { __errors[id] = error; throw error; }` : MODULE_CALL}
    return module.exports;
  }${hasDynamicImports ? DYN_HELPER : ''}
  require(${JSON.stringify(rootId)});
})();`;
}

const runtime = assembleRuntime(moduleEntries, entryId);

const title = (/<title>([\s\S]*?)<\/title>/i.exec(indexHtml) || [, 'AshenSpire'])[1].trim();
// Web/share metadata (description, og:*, icon, theme-color) — copied from index.html.
let headMeta;
try { headMeta = headMetaTags(indexHtml); } catch (e) { fail(e.message); }
// First-paint splash (style + element), copied from index.html like the head
// meta so the two cannot drift. The style goes BEFORE the big stylesheets and the
// element sits before the 13 MB script, so the browser can paint it while the
// script is still parsing. #app:not(:empty)~#boot-splash hides it once the game mounts.
const splashStyle = /<style\b[^>]*\bid=["']boot-splash-style["'][^>]*>[\s\S]*?<\/style>/i.exec(indexHtml);
const splashEl = /<div\b[^>]*\bid=["']boot-splash["'][^>]*>[\s\S]*?<\/div>\s*<\/div>/i.exec(indexHtml);
if (!splashStyle || !splashEl) fail('index.html is missing the #boot-splash element or its #boot-splash-style block');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, viewport-fit=cover" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="mobile-web-app-capable" content="yes" />
  <title>${title}</title>
${headMeta.map((tag) => '  ' + tag).join('\n')}
  ${splashStyle[0]}
${styleBlocks.join('\n')}
</head>
<body>
  <main id="app" aria-live="polite"></main>
  ${splashEl[0]}
  <script>
${runtime}
  </script>
</body>
</html>
`;

// The gate above compiles bodies as STRICT because the runtime runs them
// strict. That is an assumption about a string built further up this same file,
// and an unchecked assumption between two places is exactly what let the octal
// class through. So it is checked — twice, because the two ways this can rot
// are not the same failure and one assertion catches only one of them.
//
// (1) POSITION. The assembled runtime must OPEN with the wrapper, not merely
//     contain it somewhere. This is where the previous regex could not fail:
//     it searched all of `runtime`, which by this line holds every module body
//     in the game, so one `(function () { "use strict"; })()` in any content
//     file answered a question about the wrapper. `startsWith` asks about
//     position 0, and content is never at position 0.
if (!runtime.startsWith(RUNTIME_OPEN)) {
  fail(
    'the runtime no longer opens with RUNTIME_OPEN, so the parse gate (which\n'
    + '  compiles every module as strict) would now be checking a different language\n'
    + '  than the one the browser runs. The runtime must be assembled from\n'
    + '  RUNTIME_OPEN — do not re-type its opening lines.'
  );
}

// (2) LANGUAGE. `startsWith` is blind to a hand that edits RUNTIME_OPEN
//     itself — it would agree with any opening, including a sloppy one. So ask
//     the parser, not the text: put a strict-only fault where a module body
//     goes and require it to be REJECTED. Nothing in the bundle can satisfy
//     this one, because the probe is synthesised here rather than read.
let runtimeIsStrict = false;
try {
  new vm.Script(`${RUNTIME_OPEN}var __strictProbe = 010;\n})();`);
} catch {
  runtimeIsStrict = true;
}
if (!runtimeIsStrict) {
  fail(
    'RUNTIME_OPEN does not put module bodies in strict mode — an octal literal was\n'
    + '  accepted where a module body goes. The gate compiles every module as strict,\n'
    + '  so it would now be checking a different language than the one the browser\n'
    + '  runs. Restore the strict directive in RUNTIME_OPEN.'
  );
}

// (3) ARGUMENTS. MODULE_SIGNATURE gives the declaration and the call site one
//     home, so they cannot disagree about the COUNT. They can still agree on a
//     wrong answer: Bjorn planted ['exports', 'module'] at the one home, the
//     build exited 0, it shipped `factory(module, module, require);`, and all
//     44 cases stayed green. It is latent only because no module body reads
//     bare `exports` today (94 of 95 occurrences are `module.exports`; the
//     95th is the parameter list) — which is what makes it the silent kind.
//     His own sentence, turned on my fix: a consistency check is not a
//     correctness check.
//
//     So ask the loader to DO ITS JOB rather than to look right. A synthetic
//     module is run through the real loader — assembleRuntime, one home, so
//     this is the code that ships — and it writes an export under each of the
//     two names a body may use, then requires itself back. If `exports` is not
//     `module.exports`, one of the two writes lands on an object nobody will
//     ever read, and that is precisely the silent breakage. The probe is
//     synthesised here, never read from the tree, so no content file can
//     satisfy it. It executes only this synthetic module — no game code runs.
const SIGNATURE_PROBE_ID = '__signature_probe__';
const probeEntries = `${JSON.stringify(SIGNATURE_PROBE_ID)}: ${MODULE_FN}
  if (typeof require !== 'function') throw new Error('the loader did not pass a callable require');
  if (!module || typeof module !== 'object') throw new Error('the loader did not pass a module object');
  if (!module.exports || typeof module.exports !== 'object') throw new Error('module.exports is not an object');
  exports.viaExports = 'e';
  module.exports.viaModule = 'm';
  var back = require(${JSON.stringify(SIGNATURE_PROBE_ID)});
  if (back.viaModule !== 'm') throw new Error('require() did not return module.exports');
  if (back.viaExports !== 'e') throw new Error('exports is not module.exports — a body assigning to bare exports would be dropped');
  globalThis.__signatureProbeOK = true;
}`;
{
  const probeScope = { __signatureProbeOK: false };
  let why = null;
  try {
    vm.runInNewContext(assembleRuntime(probeEntries, SIGNATURE_PROBE_ID), probeScope,
      { filename: 'module-signature-probe' });
  } catch (err) {
    why = (err && err.message) || String(err);
  }
  if (probeScope.__signatureProbeOK !== true) {
    fail(
      'the module signature does not deliver what its parameter names promise:\n'
      + '    ' + (why || 'the probe did not finish, and did not say why') + '\n'
      + '  MODULE_SIGNATURE gives the declaration and the call site one home, which proves\n'
      + '  they AGREE — not that they are RIGHT. Each pair is [parameter, argument]; check\n'
      + '  that the argument really is the thing the parameter is named after.'
    );
  }
}

// ---------------------------------------------------------------------------
// Dangling literal asset references.
//
// The check that would have caught the art-less build, and Bjorn's shape: a
// content check whose scope stops one step short. Runtime-CONSTRUCTED paths
// (`assets/equipment/weapon_${id}.webp`) can't be verified statically — Vira
// audited those against the CSVs and found both directions clean. But a LITERAL
// path in shipped source can be, and it costs nothing.
//
// Comment lines are excluded: music.js documents `assets/sfx/card.ogg` as an
// example of a hook that is deliberately unused. Counting a documented example
// as a dangling reference is the same error as counting an unfired branch as a
// missing key — which is exactly the false positive Vira caught in her own audit
// an hour ago.
//
// MOVED ABOVE THE WRITE (2026-08-07). It used to run after it, so a dangling
// reference printed `bundle.mjs: OK`, wrote a full 1.9 MiB playable game, and
// THEN exited 1. Both "the build refused" and "the build wrote the game" were
// true of the same run. The exit hook now replaces that file, so the property
// held either way — but a refusal should not first do the thing it is refusing
// to do, and `OK` above an error is a line that lies to whoever reads it.
// It reads only `sources`, so it never needed to be down there.
// ---------------------------------------------------------------------------
{
  const recipientConfig = JSON.parse(readText(resolve(ROOT, 'content/config/ui/presentation/recipientEffects.json')));
  const dangling = danglingLiteralAssets(sources, manifestIds(), recipientConfig);
  if (dangling.length) {
    fail(
      'literal asset reference(s) point at files that do not exist:\n    ' +
      dangling.join('\n    ') +
      '\n  Either add the art (an art-manifest.json id) or remove the reference — a path the code states and the ' +
      'manifest lacks fails silently at runtime.'
    );
  }
}

// NO BYTE BUDGET HERE, AND THAT IS STATED RATHER THAN FORGOTTEN. The 30 MB
// refusal belonged to the retired mobile file (`--mobile`). The plan moves that
// budget to the light single file (docs/EXTERNAL-ASSETS-PLAN.md §5), but at
// step 8e the light single file measured 31.1 MB on dev, already over it, and
// it has never been held to it (owner, 2026-09-26: the single file is exempt
// from the build cap). Refusing here would stop every build; the number is an
// open owner question (plan, *Step 8e as built*), and verify-shipped prints the
// file's size against it so the drift is seen.

// The success write and the refusal write must aim at the same file or the
// whole property is a second copy of a path. OUT_DIR / OUT_PATH, one home.
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_PATH, html, 'utf8');
writeCardObjects(compiledCardComponents, OUT_DIR);

// THE SIBLING DIRECTORIES THE WEB EDITION NO LONGER CARRIES (step 3c).
//
// src/ui/components/mapDetail.js: "Detail files are never bundled into the
// single HTML." The light single file ships without them: under file:// it
// keeps the low-detail map and the synth score, and since step 8e nothing
// writes those folders beside it (tools/launch.mjs stopped copying them).
// The web edition used to carry copies of both too; since step 3c its tiles
// and its score are common-pack ids (`map-detail/<hash>/<edge>/<x>-<y>.webp`,
// `music/manifest.json`, `music/<context>/<track>.mp3`) that the page
// resolves through assetUrl() to objects/. A copy left beside it by an
// earlier build is removed below with the old assets/ tree, for the same
// reason: it would quietly serve a tile or a track the index misses.
let staleTree = '';
if (EXTERNAL_ART) {
  // Where packs/ and objects/ are, for src/ui/assetPacks.js: beside the HTML.
  // The Pages site writes its own per page (§4); a page with none falls back
  // to `./` too, but writing it means the loader's first request is never a 404.
  writeFileSync(resolve(OUT_DIR, 'asset-base.json'), '{"base":"./"}\n', 'utf8');
  // The assets/ tree an earlier (pre-pack) external-art build copied here is
  // retired: left in place it would quietly serve any id the index misses, the
  // very failure the pins exist to show. Removed only under this checkout's
  // build/ or dist/ (the asset-pack guard above already refused anything else
  // inside it), so a mistyped --out can never name the source tree, and a
  // folder outside the checkout keeps whatever its owner put there.
  // Since step 8e build/ and dist/ themselves hold the pack shape, so they are
  // cleared too (inBuildOrDist); before it they carried the map-detail/ and
  // music/ the single files read beside them (review of #1454).
  const underBuild = inBuildOrDist(OUT_DIR, ROOT);
  const retired = [];
  for (const dir of [EXTERNAL_ASSET_DIR, resolve(OUT_DIR, 'map-detail'), resolve(OUT_DIR, 'music')]) {
    if (underBuild && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
      retired.push(idOf(dir) + '/');
    }
  }
  staleTree = retired.join(', ');
  // What the common index carries of the two, for the summary.
  try {
    const commonIds = Object.keys(JSON.parse(readFileSync(resolve(OUT_DIR, packSummary.packs.common.index), 'utf8')));
    packedDetail = commonIds.filter((id) => id.startsWith('map-detail/')).length;
    packedMusic = commonIds.filter((id) => id.startsWith('music/')).length;
  } catch { /* no common pack: reported as 0 below */ }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
const bytes = Buffer.byteLength(html, 'utf8');
const kib = (bytes / 1024).toFixed(1);
console.log('bundle.mjs: OK');
console.log('  entry            : ' + entryId);
console.log('  build version    : ' + buildDigest + ' (derived from this source; node tools/buildversion.mjs --which ' + buildDigest + ')');
console.log('  modules bundled  : ' + order.length);
console.log('  stylesheets      : ' + cssHrefs.length + ' (' + cssHrefs.join(', ') + ')');
console.log('  authoring omitted: ' + Math.round(authoringBytes / 1024) + ' KiB (equipment component experiments)');
console.log('  shape            : ' + (EXTERNAL_ART ? `pack shape (packs/ and objects/ beside the HTML; served, or by double-click while the folder stays together; default tier ${DEFAULT_TIER})`
  : `the light single file (art from ${ART_FROM}, inline; runs from file://; no byte budget)`));
if (EXTERNAL_ART) {
  console.log('  art swept        : ' + copiedAssets + ' files (' + Math.round(mapBytes / 1024) + ' KiB) — carried as packs, not copied');
  for (const [pack, p] of Object.entries(packSummary.packs)) {
    console.log(`  pack ${pack.padEnd(12)}: ${p.ids} ids, ${p.objects} objects, ${p.bytes} bytes → ${p.index} (pinned ${p.sha256.slice(0, 12)})`);
  }
  if (packSummary.fonts) console.log(`  font sidecar     : ${packSummary.fonts.faces} faces → ${packSummary.fonts.file}`);
  console.log('  default tier     : ' + DEFAULT_TIER + (DEFAULT_TIER === 'high' ? ' (falls back to light)' : ''));
  console.log('  css assets       : ' + cssSlotUrls + ' url()s → ' + (assetCss ? assetCss.rules.length : 0) + ' ASSET_CSS rules, filled from the index the loader uses; ' + cssMasksInlined + ' SVG mask url()s inlined');
  if (staleTree) console.log('  retired          : ' + staleTree + ' (copies an earlier build left beside the HTML)');
  console.log('  map detail       : ' + packedDetail + ' tiles in the common pack'
    + (packedDetail ? '' : ' (none — the map falls back to low detail)'));
  console.log('  shipped score    : ' + packedMusic + ' files in the common pack (music/manifest.json and its tracks)');
} else {
  console.log('  css assets inlined: ' + inlinedAssets + ' (' + Math.round(inlinedAssetBytes / 1024) + ' KiB raw)');
  console.log('  art inlined      : ' + mapEntries + ' files (' + Math.round(mapBytes / 1024) + ' KiB raw)');
}
if (skipped.length) {
  console.log('  skipped (no MIME): ' + skipped.length + ' — ' + skipped.slice(0, 4).join(', ') + (skipped.length > 4 ? ' …' : ''));
}
if (mapEntries === 0) {
  // The wording still says "standalone" because that is the build it is about.
  // In external mode zero swept files means zero COPIED files, which is the
  // same defect wearing different clothes, so the same line covers both — but
  // it names what is actually broken rather than the shape it was broken in.
  console.log(`  WARNING          : the art sweep (${ART_FROM}) found nothing — this build will show fallbacks`);
}
if (EXTERNAL_ART) {
  // The counter this mode cannot afford to be quiet about. verify-shipped.mjs
  // guards the single file's art by looking for data: URIs in it; nothing can
  // do that here, because correctness now means "the file is on disk beside
  // the HTML" — which is tools/verify-external.mjs, and it is a gate, not a
  // print.
  console.log('  NOT CHECKED HERE : that the pinned packs and every object they list are beside the HTML — node tools/verify-external.mjs');
}

console.log('  literal refs     : required references resolve; declared optional recipient art may use fallback');
console.log('  output           : ' + idOf(OUT_PATH));
console.log('  output size      : ' + bytes + ' bytes (' + kib + ' KiB)');

// ---------------------------------------------------------------------------
// What this OK does not cover. SPEC §8 clause 5, and it was unpaid in the tool
// we just spent two commits hardening: nine lines of what the build did and
// nothing on what it did not. A boundary in a file header is read by whoever
// edits the tool; a boundary in the run's output is read by whoever is about
// to trust the green — and that is the person who needs it.
// ---------------------------------------------------------------------------
console.log('BOUNDARY: every module was COMPILED, never RUN. A file that parses and throws');
console.log('          on load builds clean here — that is node tests/run-node.mjs and the');
console.log('          browser. Strictness and the module signature are asserted through');
console.log('          node\'s parser and node\'s vm, so no browser has seen this bundle.');
console.log('          Only LITERAL asset paths were resolved; paths built at runtime');
console.log('          (`assets/x_${id}.webp`) are unchecked here — Vira audits those');
console.log('          against the CSVs. dist/ is not this tool\'s to check: that is');
console.log('          node tools/verify-shipped.mjs. Nothing above says the game plays.');
process.exit(0);
