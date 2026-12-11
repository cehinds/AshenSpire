#!/usr/bin/env node
// tools/mechanics-generate.mjs — one mechanic folder per behaviour tag and per status.
//
// Contract: docs/ai/json-game-modules/MECHANICS-ARCHITECTURE.md. Reads the tag tree
// (games/ashenspire/content/nodes.csv), the node variables and bindings, and the status
// definitions (authored rows in games/ashenspire/content/statuses.json, expansion rows derived in
// src/content/combatStatusRules.js, joined by the src/content/statuses.js shim), and writes
// engine/mechanics/<slug>/. A status's legacy.file is always its JavaScript home (the shim, or
// the reader that runs it); legacy.source names the authored data file or the derived rules
// module that defines the row.
//
//   node tools/mechanics-generate.mjs          write what is missing or stale
//   node tools/mechanics-generate.mjs --check  exit 1 if anything would change
//
// Rules: a folder whose mechanic.json says "authored": true is never touched;
// service.json and cases.json are never overwritten once present; everything
// else is regenerated from the sources, so a re-run changes nothing.
// A feature folder (games/ashenspire/content/features/) is rewritten whole every run, cases and service
// included, and deleted when its feature is removed.

import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  rmSync,
} from 'node:fs';
import { LoadFeatureCatalog } from './lib/featureSources.mjs';
import { PlanFeatureFolders, IsFeatureManifest } from './lib/featureMechanicFolders.mjs';
import { normalizeLfText, sameLfCanonicalText } from './working-tree-text.mjs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CANONICAL_MECHANIC_DELEGATES, SPLIT_OWNER_SETTINGS, createMechanicReader } from './lib/mechanics-readers.mjs';
import { SplitOwner } from './lib/splitOwners.mjs';
import { ModuleFolders } from './lib/gamePaths.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'engine/mechanics');
const FAMILIES = new Set('fx damage lifecycle trait maneuver camp targeting school cost scaling delivery counter range utility technique classification equipment theme source from item internal'.split(' '));
const BARE_FALLBACK_SKIP = new Set(['fx', 'classification', 'from']);
const CLASSIFICATION_ATTACH = {
  class: 'character', relic: 'relic', flask: 'run', event: 'run', encounter: 'run', enemy: 'entity', armament: 'gear',
  armour: 'gear', basicCardProfile: 'card', slot: 'gear', startingKit: 'gear', unlock: 'run', companion: 'entity', sigil: 'gear', feat: 'character', enemyMove: 'entity',
};
const ATTACH_TO_MODEL = { card: 'card', status: 'entity', character: 'entity', entity: 'entity', gear: 'entity', relic: 'run', run: 'run', combat: 'combat', map: 'run', none: 'none' };

const TEXT_ENCODING = 'utf8';
const MANIFEST_FILE = 'mechanic.json';
const read = path => normalizeLfText(readFileSync(join(ROOT, path), TEXT_ENCODING));
const readManifest = path => JSON.parse(readFileSync(path, TEXT_ENCODING));
const json = value => JSON.stringify(value, null, 2) + '\n';
const ascii = text => String(text ?? '')
  .replace(/[‒-―−]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/×/g, 'x').replace(/…/g, '...')
  .replace(/[^\x20-\x7E]+/g, ' ').replace(/\s+/g, ' ').trim();

function parseCsv(path) {
  const text = read(path).split('\n').filter(line => !line.startsWith('#')).join('\n');
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); if (row.some(x => x !== '')) rows.push(row); }
  const [header, ...body] = rows;
  return body.map(r => Object.fromEntries(header.map((name, i) => [name, r[i] ?? ''])));
}

function listJs(dir) {
  const out = [];
  for (const name of readdirSync(join(ROOT, dir)).sort()) {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) out.push(...listJs(rel));
    else if (name.endsWith('.js')) out.push(rel);
  }
  return out;
}

// combatPower.js scores cards (it names statuses and traits as weight keys); card generators and the pool planner write tags onto
// generated cards. None of them runs a mechanic, so none is ever the "Lives in" reader.
const NOT_READERS = new Set(['src/model/combatPower.js', 'src/model/cardGenerator.js', 'src/model/subclassCardGenerator.js', 'src/model/cardPoolPlan.js', 'src/model/itemGenerator.js']);
const sources = ['src/engine', 'src/model'].flatMap(listJs).filter(file => !NOT_READERS.has(file)).map(file => ({ file, lines: read(file).split('\n') }));
// These are real ABI entrypoints, not aliases for arbitrary old metadata. Inject
// each implementation at its validated wrapper's source position, so extraction
// cannot let a later same-file reader or an earlier model file steal ownership.
const findReader = createMechanicReader(sources, CANONICAL_MECHANIC_DELEGATES);
// A reader that only moved into a split part keeps the committed owner when splitOwners.keep is on.
const splitOwnerSettings = {
  keep: SPLIT_OWNER_SETTINGS.keep,
  splitFrom: JSON.parse(read(SPLIT_OWNER_SETTINGS.splitFromConfig)).splitFrom,
};
const committedOwner = slug => {
  const path = join(OUT, slug, MANIFEST_FILE);
  return existsSync(path) ? readManifest(path).legacy : undefined;
};
const ownerFor = (tag, found) => SplitOwner(found, committedOwner(slugOf(tag)), splitOwnerSettings);
const esc = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const quotedPatterns = name => [new RegExp(`['"\`]${esc(name)}['"\`]`)];

const upFirst = text => text.replace(/^./, c => c.toUpperCase());
const titleCase = text => text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').replace(/^./, c => c.toUpperCase());
const slugOf = tag => tag.replace(/:/g, '_');

// ---- sources -----------------------------------------------------------------
const nodes = parseCsv('games/ashenspire/content/nodes.csv');
const variables = parseCsv('games/ashenspire/content/nodeVariables.csv');
const bindings = parseCsv('games/ashenspire/content/variableBindings.csv').filter(row => row.scope === 'default');
const { statuses } = await import(pathToFileURL(join(ROOT, 'src/content/statuses.js')));
const authoredStatusIds = new Set(JSON.parse(read('games/ashenspire/content/statuses.json')).map(row => row.id));
const { balance } = await import(pathToFileURL(join(ROOT, 'src/content/balance.js')));
const balanceAt = path => path.split('.').reduce((v, k) => (v == null ? v : v[k]), balance);

const moduleTexts = ModuleFolders(ROOT).map(({ id, path: folder }) => ({
  id, text: ['guide.md', 'defaults.json', 'module.json'].map(f => existsSync(join(ROOT, folder, f)) ? read(`${folder}/${f}`) : '').join('\n'),
}));
function modulesFor(tag, statusId) {
  const loose = new RegExp(`(?<![A-Za-z0-9_:.-])${esc(tag)}(?![A-Za-z0-9_:-]|\\.[A-Za-z0-9])`);
  const quoted = statusId ? new RegExp(`["'\`]${esc(statusId)}["'\`]`) : null;
  const ids = moduleTexts.filter(m => loose.test(m.text) || (quoted && quoted.test(m.text))).map(m => m.id);
  if (statusId) ids.push('statuses');
  if (tag === 'mechanic.stagger') ids.push('stagger');
  return [...new Set(ids)].sort();
}

// ---- planned mechanics -------------------------------------------------------
const planned = [];
for (const node of nodes) {
  const m = node.id.match(/^([A-Za-z]+)[:.]/);
  if (!m || !FAMILIES.has(m[1])) continue;
  planned.push({ tag: node.id, family: m[1], node });
}
for (const status of statuses) planned.push({ tag: `status.${status.id}`, family: 'status', status });

function describe(entry) {
  const { tag, family, node, status } = entry;
  const label = upFirst(ascii(status ? status.name : node.label || titleCase(tag.split(/[:.]/).pop())));
  const description = upFirst(ascii(status ? status.tooltip : node.blurb)) || `Tag ${tag} in the ${family} family.`;
  let attaches = ['card'];
  if (status) attaches = ['status'];
  else if (family === 'equipment' || family === 'item') attaches = ['gear'];
  else if (family === 'classification') attaches = [CLASSIFICATION_ATTACH[tag.split('.').pop()] || 'card'];
  const color = node && /^[0-9A-Fa-f]{6}$/.test(node.color) ? node.color : null;

  let portability, legacy;
  if (status) {
    portability = 'legacy';
    const reader = ownerFor(tag, findReader([...quotedPatterns(status.id), new RegExp(`\\bstatuses\\??\\.${esc(status.id)}\\b`)]));
    legacy = reader || { file: 'src/content/statuses.js', source: authoredStatusIds.has(status.id) ? 'games/ashenspire/content/statuses.json' : 'src/content/combatStatusRules.js' };
  } else if (family === 'classification' || family === 'fx' || /visual identity|presentation only/i.test(node.blurb)) {
    portability = 'data';
  } else {
    const bare = tag.split(/[:.]/).pop();
    const reader = ownerFor(tag, findReader(quotedPatterns(tag)) || (BARE_FALLBACK_SKIP.has(family) ? null : findReader(quotedPatterns(bare))));
    if (reader) { portability = 'legacy'; legacy = reader; } else portability = 'data';
  }

  const rows = variables.filter(row => row.nodeId === tag);
  const properties = {};
  if (status) properties.stacks = { type: 'integer', minimum: 0, default: 0, description: 'Current stacks (a meter status reports its build-up points).' };
  for (const row of rows) {
    const prop = { type: 'number', 'x-role': row.role };
    const bound = bindings.find(b => b.nodeId === tag && b.variable === row.variable);
    if (bound) { prop['x-balance'] = bound.balancePath; const value = balanceAt(bound.balancePath); if (typeof value === 'number') prop.default = value; }
    properties[row.variable] = prop;
  }
  const model = { type: 'object', properties, required: [], additionalProperties: false, 'x-attach': ATTACH_TO_MODEL[attaches[0]] };

  const manifest = {
    id: slugOf(tag), tag, version: '1.0.0', family, label, description, attaches,
    files: { model: 'model.schema.json', interface: 'interface.json', service: 'service.json', cases: 'cases.json', guide: 'guide.md' },
    presentation: { icon: slugOf(tag), ...(color ? { color: color.toUpperCase() } : {}) },
    portability, ...(legacy ? { legacy } : {}),
  };
  const carried = status ? 'statuses on any entity' : attaches.join(', ') + 's';
  const where = legacy ? `\`${legacy.file}\`${legacy.symbol ? ` (\`${legacy.symbol}\`)` : ''}` : 'data only; no JavaScript reads it';
  const guide = [
    `# ${label} (\`${tag}\`)`,
    description,
    `- Carried by: ${carried}.`,
    `- Lives in: ${where}.`,
    ...(legacy?.source ? [`- Defined in: \`${legacy.source}\`.`] : []),
    `- Portability: ${portability}${portability === 'legacy' ? ' (service.json is empty until the behaviour moves to catalog ops)' : portability === 'data' ? ' (classification or presentation only)' : ''}.`,
  ].join('\n') + '\n';
  const iface = { mechanic: manifest.id, commands: {}, events: {}, queries: {}, listens: [], requires: [] };
  return { manifest, model, iface, guide, service: { mechanic: manifest.id, handlers: [] }, cases: [] };
}

// ---- plan the writes ---------------------------------------------------------
const writes = new Map(); // absolute path -> content
const seen = new Map();
// A feature file (games/ashenspire/content/features/) owns its folder outright: every file is regenerated
// from it, and a folder whose feature is gone is deleted.
const featureFolders = PlanFeatureFolders(LoadFeatureCatalog(join(ROOT, 'games/ashenspire/content')));
const featureSlugs = new Set(featureFolders.map(folder => folder.slug));
for (const folder of featureFolders) {
  seen.set(folder.slug, `feature:${folder.featureId}`);
  for (const [name, content] of Object.entries(folder.files))
  {
    writes.set(join(OUT, folder.slug, name), content);
  }
}
function featureFolderGone(name)
{
  const manifestPath = join(OUT, name, MANIFEST_FILE);
  if (featureSlugs.has(name) || !existsSync(manifestPath))
  {
    return false;
  }
  return IsFeatureManifest(readManifest(manifestPath));
}
const removalCandidates = existsSync(OUT)
  ? readdirSync(OUT).filter(featureFolderGone)
  : [];
for (const entry of planned) {
  const slug = slugOf(entry.tag);
  if (featureSlugs.has(slug)) continue;
  if (seen.has(slug)) throw new Error(`slug collision: ${entry.tag} and ${seen.get(slug)}`);
  seen.set(slug, entry.tag);
  const dir = join(OUT, slug);
  const manifestPath = join(dir, MANIFEST_FILE);
  if (existsSync(manifestPath) && readManifest(manifestPath).authored === true) continue;
  const built = describe(entry);
  const always = { [MANIFEST_FILE]: json(built.manifest), 'model.schema.json': json(built.model), 'interface.json': json(built.iface), 'guide.md': built.guide };
  const once = { 'service.json': json(built.service), 'cases.json': json(built.cases) };
  for (const [name, content] of Object.entries(always)) writes.set(join(dir, name), content);
  for (const [name, content] of Object.entries(once)) if (!existsSync(join(dir, name))) writes.set(join(dir, name), content);
}

// A folder planned again this run (a status row of the same id) is kept, not deleted.
const removals = removalCandidates.filter(name => !seen.has(name));

// ---- index: every folder, including hand-authored ones -------------------------
function manifestOf(slug) {
  const planPath = join(OUT, slug, MANIFEST_FILE);
  return writes.has(planPath) ? JSON.parse(writes.get(planPath)) : readManifest(planPath);
}
const folders = new Set([...seen.keys()]);
if (existsSync(OUT))
{
  for (const name of readdirSync(OUT))
  {
    const kept = existsSync(join(OUT, name, MANIFEST_FILE)) && !removals.includes(name);
    if (kept)
    {
      folders.add(name);
    }
  }
}
const statusIds = new Set(statuses.map(s => s.id));
const index = {
  format: 'ashen.mechanics-index@1',
  mechanics: [...folders].sort().map(slug => {
    const m = manifestOf(slug);
    const statusId = m.tag.startsWith('status.') && statusIds.has(m.tag.slice(7)) ? m.tag.slice(7) : null;
    return { id: m.id, tag: m.tag, family: m.family, portability: m.portability, modules: modulesFor(m.tag, statusId) };
  }),
};
writes.set(join(OUT, 'index.json'), json(index));

// ---- apply ---------------------------------------------------------------------
const check = process.argv.includes('--check');
const changed = [...writes].filter(([path, content]) => !existsSync(path) || !sameLfCanonicalText(readFileSync(path, TEXT_ENCODING), content));
if (check) {
  if (changed.length || removals.length) {
    const changes = `${changed.length} file(s) would change`;
    const summary = `${changes}, ${removals.length} folder(s) would be deleted`;
    console.error(`mechanics-generate --check: ${summary}`);
    for (const [path] of changed.slice(0, 20)) console.error(`  ${relative(ROOT, path)}`);
    for (const name of removals) console.error(`  engine/mechanics/${name}/ (its feature is gone)`);
    process.exit(1);
  }
} else {
  for (const [path, content] of changed) { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, content); }
  for (const name of removals) rmSync(join(OUT, name), { recursive: true, force: true });
}
const counts = {};
for (const m of index.mechanics) counts[m.portability] = (counts[m.portability] || 0) + 1;
console.log(`mechanics: ${index.mechanics.length} total; ${Object.entries(counts).sort().map(([k, v]) => `${k} ${v}`).join(', ')}; ${check ? 'up to date' : `${changed.length} file(s) written`}`);
