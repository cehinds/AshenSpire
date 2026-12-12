#!/usr/bin/env node
// Compile source JSON to importable JS for the repository's import-only bundler.
import { readFileSync, existsSync, realpathSync, readdirSync } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdForCli } from './lib/build-lock.mjs';
import {
  AssertWritable,
  IsOverlayFlag,
  OverlayRootsFromArgs,
  SourceRootFor,
} from './lib/overlayRoots.mjs';
import {
  AllFeatureSourcePaths,
  LoadFeatureCatalog,
  ReadComposedSource,
} from './lib/featureSources.mjs';
import { ProjectFeatureParts } from '../src/model/features/featureCatalog.js';
import { EffectiveGame } from '../engine/core/features/featureGraph.js';
import { NormalizeRegistry } from '../engine/core/features/featureState.js';
import { gameFeatures } from '../src/content/generated/gameFeatures.js';
import { catalogJSONExpression } from './catalog-json.mjs';
import { compileBaseCards, BASE_CARD_OUTPUT } from './base-cards.mjs';
import { resolveGameAuthor, canonicalGameJSON, gameDigest, dataClone } from '../engine/kernel/gameConfig.js';
import { coreContentBundle } from '../src/content/index.js';
import { ChargedStaminaField, StaminaCostFields, StaminaCostOf } from '../src/model/chargedCost.js';
import { ResolveContentEntries } from './lib/content-templates.mjs';
import { SharedCardClass } from './lib/shared-card-class.mjs';
import {
  AdvanceRuntimeHistory,
  ParseBuildJSON,
  ParseRuntimeHistory,
  RUNTIME_HISTORY_MODULE,
  RUNTIME_HISTORY_PATH,
  RuntimeHistoryJSON,
  RuntimeHistoryModule,
  RuntimeHistoryProblems,
} from './lib/runtimeHistory.mjs';
import { WriteIfChanged } from './lib/writeIfChanged.mjs';
import { ModuleFolders } from './lib/gamePaths.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// An overlay build reads shadowed paths from a copy and writes under its own out folder.
const ROOTS = OverlayRootsFromArgs(process.argv, ROOT);
const GENERATED = 'src/content/generated/gameProfiles.js';
const LOCK = 'games/ashenspire/game.lock.json';
const KERNEL_PATH = 'engine/kernel/kernel.json';
const inside = (path,root=SourceRootFor(ROOTS,path)) => { const full = realpathSync(resolve(root,path)); if (!full.startsWith(realpathSync(root)+sep)) throw new Error(`Source reference escapes repository: ${path}`); return full; };
// Game files may hold {"$feature": id, "part": name} placeholders (Poise's switch in the Core bundle).
let featureCatalogCache = null;
function featureCatalog()
{
  featureCatalogCache ??= LoadFeatureCatalog(resolve(ROOTS.sourceRoot, COMPOSED_SOURCE_PREFIX));
  return featureCatalogCache;
}
function readJson(path)
{
  const data = JSON.parse(readFileSync(inside(path), 'utf8'));
  const loaded = featureCatalog();
  return loaded
    ? ProjectFeatureParts(data, loaded.catalog, path)
    : data;
}
const json = path => { try { return readJson(path); } catch(error) { throw new Error(`${path}: ${error.message}`); } };
// A games/ashenspire/content JSON file is hashed as the engine reads it, its feature placeholders filled.
const COMPOSED_SOURCE_PREFIX = 'games/ashenspire/content/';
const NUMBER_TYPE = 'number';
const FIXED_COST_RULE = 'fixed';
function artifactJson(path, text, root)
{
  if (!path.startsWith(COMPOSED_SOURCE_PREFIX))
  {
    return JSON.parse(text);
  }
  const sourceDir = resolve(root, COMPOSED_SOURCE_PREFIX);
  return ReadComposedSource(sourceDir, path.slice(COMPOSED_SOURCE_PREFIX.length));
}
function artifactText(path, text, root)
{
  return path.endsWith('.json')
    ? canonicalGameJSON(artifactJson(path, text, root))
    : text;
}
function artifact(path, id, version, root = SourceRootFor(ROOTS, path))
{
  const text = readFileSync(inside(path, root), 'utf8');
  return {
    path,
    id,
    version,
    hash: gameDigest(artifactText(path, text, root)),
  };
}
function referenced(base,path) { if (typeof path !== 'string') throw new Error(`${base}: expected file reference`); return relative(ROOT,resolve(ROOT,dirname(base),path)).split(sep).join('/'); }
// These source modules execute the authored mechanic definitions in the live
// browser. The generated data mirrors are derived from the canonical JSON.
// The rule vocabulary is executable data: its files and generated module choose the handlers.
const RULE_VOCAB_CONFIG_PATH = 'tools/rule-vocab.config.json';
function ruleVocabRuntimePaths(root)
{
  const config = JSON.parse(readFileSync(inside(RULE_VOCAB_CONFIG_PATH, root), 'utf8'));
  const vocabularyFiles = Object.values(config.vocabularies)
    .map((fileName) => `${config.gameDirectory}/${fileName}`);
  return [RULE_VOCAB_CONFIG_PATH, config.generatedModule, ...vocabularyFiles];
}
const MECHANIC_RUNTIME_SOURCES = Object.freeze([
  'games/ashenspire/content/fixCoreMechanics.json',
  'games/ashenspire/content/spellTraditions.json',
  'engine/runtime/bindings.mjs',
  'src/model/formulas.js',
  'src/model/formulaHandlers.js',
  'src/model/ruleVocab.js',
  'src/engine/conditionHandlers.js',
  'src/model/fixCoreMechanics.js',
  'src/model/retreatRuleFaces.js',
  'src/model/spellTraditions.js',
  'src/model/spellPoolPolicy.js',
  'games/ashenspire/content/spellTraditions.json',
]);
export const MECHANIC_RUNTIME_PATH = 'engine/mechanics/index.json + registered mechanic manifest/model/interface/service JSON + games/ashenspire/content/fixCoreMechanics.json + engine/runtime/bindings.mjs + src/model/{formulas,fixCoreMechanics,retreatRuleFaces}.js + games/ashenspire/content/features/**/*.json';

// Cases and guides are authoring/test evidence, not executable rules. Hash the
// registered definitions explicitly so a JSON-only tuning or attachment-policy
// change cannot reinterpret a saved run under the same compatibility pin.
export function collectMechanicsRuntimeArtifacts(root) {
  root = root === undefined ? undefined : realpathSync(resolve(root));
  const lexicalRoot = root ?? ROOT;
  // Feature files feed combat both through placeholders and directly (Bonus Poise per stack).
  const featurePaths = AllFeatureSourcePaths(resolve(root ?? ROOTS.sourceRoot, COMPOSED_SOURCE_PREFIX))
    .map(path => `${COMPOSED_SOURCE_PREFIX}${path}`);
  const paths=['engine/mechanics/index.json',...MECHANIC_RUNTIME_SOURCES,...ruleVocabRuntimePaths(root),...featurePaths];
  const index=JSON.parse(readFileSync(inside(paths[0],root),'utf8'));
  const seen=new Set();
  for(const entry of [...index.mechanics].sort((a,b)=>a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    if(seen.has(entry.id))throw new Error(`engine/mechanics/index.json: duplicate mechanic ${entry.id}`);
    seen.add(entry.id);
    const manifestPath=`engine/mechanics/${entry.id}/mechanic.json`;
    const manifest=JSON.parse(readFileSync(inside(manifestPath,root),'utf8'));
    if(manifest.id!==entry.id)throw new Error(`${manifestPath}: registry identity mismatch`);
    paths.push(manifestPath);
    for(const kind of ['model','interface','service']) {
      const file=manifest.files?.[kind];
      if(typeof file!=='string'||!file)throw new Error(`${manifestPath}: missing ${kind} reference`);
      paths.push(relative(lexicalRoot,resolve(lexicalRoot,dirname(manifestPath),file)).split(sep).join('/'));
    }
  }
  return [...new Set(paths)].sort().map(path=>artifact(path,'ashen.mechanics-runtime','1.0.0',root));
}

function sharedCardVariant(card, sp, mp) {
  const { upgrade, costGrowth } = card;
  const upgradeSp = !sp && StaminaCostOf(upgrade) > 0;
  // Sorted, so the generated profile catalogue keeps a stable key order.
  const freeStamina = Object.fromEntries(StaminaCostFields().toSorted().map((field) => [field, 0]));
  const upgradeMp = !mp && upgrade?.manaCost > 0;
  const growthSp = !sp && costGrowth?.stamina;
  const growthMp = !mp && costGrowth?.mana;
  return {
    ...(!sp && StaminaCostOf(card) > 0 && freeStamina),
    ...(!mp && card.manaCost > 0 && { manaCost: 0 }),
    ...((upgradeSp || upgradeMp) && {
      upgrade: {
        ...upgrade,
        ...(upgradeSp && freeStamina),
        ...(upgradeMp && { manaCost: 0 }),
      },
    }),
    ...((growthSp || growthMp) && { costGrowth: { ...costGrowth, ...(growthSp && { stamina: 0 }), ...(growthMp && { mana: 0 }) } }),
  };
}

// Every cost field a pack card must carry, filled with the card's resolved price.
// A variable (X) cost stays as authored.
function priceFields(def)
{
  const price = StaminaCostOf(def);
  return Object.fromEntries(StaminaCostFields().map((field) =>
  {
    const authored = def[field];
    const keep = authored !== undefined && typeof authored !== NUMBER_TYPE;
    return [
      field,
      keep
        ? authored
        : price,
    ];
  }));
}

// Core pins only explicitly admitted shared definitions, with tags and damage exposure from the normal content build.
function appendSharedCards(pack, content, packPath) {
  if (pack.sharedCardIds === undefined) return;
  if (!Array.isArray(pack.sharedCardIds) || !Array.isArray(content.cards) || !content.resourceVariants) {
    throw new Error(`${packPath}: sharedCardIds requires cards and resourceVariants`);
  }
  const source = new Map(coreContentBundle.cards.map(card => [card.id, card]));
  const used = new Set(content.cards.map(card => card.id));
  const chargedField = ChargedStaminaField();
  for (const id of pack.sharedCardIds) {
    if (used.has(id)) throw new Error(`${packPath}: duplicate shared card '${id}'`);
    const def = source.get(id);
    if (def?.minCombatExpansionVersion !== 2) throw new Error(`${packPath}: unknown expanded shared card '${id}'`);
    const tags = coreContentBundle.tagging.filter(row => row.family === 'card' && row.objectId === id).map(row => row.tagId);
    const card = {
      ...def,
      class: SharedCardClass(def, content),
      tags,
      costRule: FIXED_COST_RULE,
      ...priceFields(def),
      manaCost: def.manaCost ?? 0,
    };
    const upgradeCost = StaminaCostOf(def.upgrade);
    if (upgradeCost !== undefined)
    {
      card.upgrade = {
        ...def.upgrade,
        [chargedField]: upgradeCost,
      };
    }
    content.cards.push(card);
    const variants = {
      none: sharedCardVariant(card, false, false),
      sp: sharedCardVariant(card, true, false),
      mp: sharedCardVariant(card, false, true),
    };
    content.resourceVariants[id] = Object.fromEntries(Object.entries(variants).filter(([, override]) => Object.keys(override).length));
    used.add(id);
  }
}

// The profile's foundation block: the kernel's fallback descriptor plus the turns module's policy.
function loadFoundation()
{
    const kernel = json(KERNEL_PATH);
    const turnsPath = referenced(
        KERNEL_PATH,
        kernel.turnsDefaults,
    );

    return {
        ...kernel.foundation,
        ...json(turnsPath),
    };
}

export function loadGameProfileCatalog() {
  compileBaseCards(ROOTS.sourceRoot); // validate authored effect/opcode/reference contracts before locking source packs
  const contracts = json('engine/contracts/game-profile.json');
  const foundation = loadFoundation();
  const catalog = {contracts,foundation,modules:{},bundles:{},packs:{},runtimeArtifacts:[]};
  for(const path of ['engine/kernel/kernel.json','engine/kernel/gameConfig.js','engine/contracts/game-profile.json']) catalog.runtimeArtifacts.push(artifact(path,'ashen.runtime','1.0.0'));
  for(const { id, path: folder } of ModuleFolders(ROOTS.sourceRoot)) {
    const path=`${folder}/module.json`;
    const manifest=json(path); if(manifest.id!==id || !/^\d+\.\d+\.\d+$/.test(manifest.version)) throw new Error(`${path}: invalid module identity/version`);
    const defaultsPath=referenced(path,manifest.defaults), schemaPath=referenced(path,manifest.settingsSchema);
    catalog.modules[id]={manifest,defaults:json(defaultsPath),schema:json(schemaPath),artifacts:[path,defaultsPath,schemaPath].map(file=>artifact(file,id,manifest.version))};
  }
  // The save-compatibility hash covers what a saved profile is interpreted by: the engine kernel, the
  // runtime ops/formulas/interpreter and the game-profile contract. Docs (*.md), the UI/map/asset/build
  // contracts and unrelated app/UI code do not interpret saved mechanics and are not hashed.
  // The shared browser evaluator and canonical mechanics are pinned separately below.
  const kernelRuntime=[];
  const visitRuntime = dir => {
    for (const entry of readdirSync(resolve(SourceRootFor(ROOTS,dir),dir),{withFileTypes:true}).sort((a,b)=>a.name < b.name ? -1 : 1)) {
      const path=dir+'/'+entry.name;
      if(entry.isDirectory())visitRuntime(path);
      else if(!path.endsWith('.md'))kernelRuntime.push(artifact(path,'ashen.kernel-runtime','1.0.0'));
    }
  };
  for(const dir of ['engine/kernel','engine/runtime'])visitRuntime(dir);
  kernelRuntime.push(artifact('engine/contracts/game-profile.json','ashen.kernel-runtime','1.0.0'));
  catalog.runtimeArtifacts.push({id:'ashen.kernel-runtime',version:'1.0.0',path:'engine/{kernel,runtime}/** (no *.md) + engine/contracts/game-profile.json',hash:gameDigest(kernelRuntime)});
  catalog.runtimeArtifacts.push({id:'ashen.mechanics-runtime',version:'1.0.0',path:MECHANIC_RUNTIME_PATH,hash:gameDigest(collectMechanicsRuntimeArtifacts())});
  catalog.runtimeHash=gameDigest(catalog.runtimeArtifacts);
  for(const name of ['core']) {
    const path=`games/ashenspire/bundles/${name}/bundle.json`,manifest=json(path);
    if (catalog.bundles[`${manifest.id}@${manifest.version}`]) throw new Error(`${path}: duplicate bundle pin`);
    catalog.bundles[`${manifest.id}@${manifest.version}`]={manifest,artifacts:[artifact(path,manifest.id,manifest.version)]};
    for(const ref of manifest.packs) {
      const packPath=referenced(path,ref.path), pack=json(packPath),key=`${ref.id}@${ref.version}`;
      if(pack.id!==ref.id || pack.version!==ref.version) throw new Error(`${packPath}: exact pack identity/version mismatch`);
      const content={},artifacts=[artifact(packPath,pack.id,pack.version)];
      for(const [kind,file] of Object.entries(pack.content))
      {
        const source=referenced(packPath,file);
        content[kind]=ResolveContentEntries(source,json(source));
        artifacts.push(artifact(source,pack.id,pack.version));
      }
      appendSharedCards(pack, content, packPath);
      catalog.packs[key]={manifest:pack,content,artifacts};
    }
  }
  return catalog;
}
// Compact generated JS data keeps the standalone pack small; authored sources stay readable.
export function compileGameProfiles() {
  const catalog=loadGameProfileCatalog();
  // The game boots with its features applied: scenes, scene modules and module settings.
  const authors={default:EffectiveGame(NormalizeRegistry(gameFeatures),json('games/ashenspire/game.json')),core:json('games/ashenspire/presets/core.json')};
  const profiles=Object.fromEntries(Object.entries(authors).map(([id,author])=>[id,resolveGameAuthor(author,catalog)]));
  const packed = catalogJSONExpression(catalog);
  const generated=`// Generated by tools/game-config.mjs build; edit source JSON, never this file.\n${packed.encoded ? "import { DecodeCatalogJSON as decodeCatalogJSON } from '../../config/catalogJson.js';\n" : ""}export const gameProfileCatalog = ${packed.expression};\nexport const gameProfileAuthors = ${JSON.stringify(authors)};\n`;
  const lock=JSON.stringify({formatVersion:1,profiles:Object.fromEntries(Object.entries(profiles).map(([id,p])=>[id,{hash:p.hash,...p.lock}]))},null,2)+'\n';
  return {catalog,authors,profiles,outputs:{[GENERATED]:generated,[LOCK]:lock}};
}
function atomicWrite(path, text) {
  return WriteIfChanged(AssertWritable(ROOTS, resolve(ROOTS.outRoot, path)), text);
}
function readRepositoryText(path)
{
  const full = resolve(SourceRootFor(ROOTS, path), path);
  return existsSync(full)
    ? readFileSync(full, 'utf8')
    : null;
}
// The runtime hashes the lock pins now, read before the build overwrites it.
function lockRuntimes()
{
  const text = readRepositoryText(LOCK);
  if (text === null)
  {
    return [];
  }
  const lock = ParseBuildJSON(text, LOCK, featureCatalog()?.catalog);
  const profiles = Object.values(lock.profiles ?? {});
  return [...new Set(profiles.map(profile => profile.runtimeHash).filter(Boolean))];
}
function runtimeHistoryInputs(compiled)
{
  const catalog = featureCatalog()?.catalog;
  return {
    history: ParseRuntimeHistory(readRepositoryText(RUNTIME_HISTORY_PATH), catalog),
    currentRuntime: compiled.catalog.runtimeHash,
    featureCatalog: catalog,
  };
}
// Build: old saves keep loading; the build stops before writing when a saved model moved alone.
function builtHistoryOutputs(compiled)
{
  const history = AdvanceRuntimeHistory({
    ...runtimeHistoryInputs(compiled),
    lockRuntimes: lockRuntimes(),
  });
  return {
    [RUNTIME_HISTORY_PATH]: RuntimeHistoryJSON(history),
    [RUNTIME_HISTORY_MODULE]: RuntimeHistoryModule(history),
  };
}
function checkedHistoryOutputs(compiled)
{
  const inputs = runtimeHistoryInputs(compiled);
  const problems = RuntimeHistoryProblems(inputs);
  if (problems.length)
  {
    throw new Error(problems.join('\n'));
  }
  return {
    [RUNTIME_HISTORY_MODULE]: RuntimeHistoryModule(inputs.history),
  };
}
async function main(args) {
  const command=args.shift()||'validate',options={};
  while(args.length) { const arg=args.shift();if(arg==='--portable')options.portable=true;else if(['--input','--out'].includes(arg)){if(!args.length||args[0].startsWith('--'))throw new Error(`${arg} requires a path`);options[arg.slice(2)]=args.shift();}else if(IsOverlayFlag(arg))args.shift();else throw new Error(`Unknown argument ${arg}`); }
  if(!['validate','build','check','export','apply'].includes(command))throw new Error('Usage: game-config.mjs validate|build|check|export|apply [--input PATH] [--out PATH] [--portable]');
  if (command === 'build') {
    if (!ROOTS.overlay) await holdForCli(ROOT, 'game-config');
    atomicWrite(BASE_CARD_OUTPUT, compileBaseCards(ROOTS.sourceRoot));
  }
  const inputText=options.input?readFileSync(resolve(options.input),'utf8'):null;
  const author=inputText !== null ? JSON.parse(inputText) : json('games/ashenspire/game.json');
  const catalog=loadGameProfileCatalog();
  const profile=resolveGameAuthor(author,catalog);
  if(options.portable&&!profile.portability.portable)throw new Error(`Unsupported required capability: ${profile.portability.requiredCapabilities.join(', ')}`);
  if(command==='build'||command==='check') {
    const compiled=compileGameProfiles();
    const historyOutputs = command === 'build'
      ? builtHistoryOutputs(compiled)
      : checkedHistoryOutputs(compiled);
    const outputs = {
      ...compiled.outputs,
      ...historyOutputs,
    };
    for(const [path,value]of Object.entries(outputs)) {
      if(command==='build')atomicWrite(path,value);
      else if(!existsSync(resolve(ROOTS.outRoot,path))||readFileSync(resolve(ROOTS.outRoot,path),'utf8')!==value)throw new Error(`Stale generated game configuration: ${path}; run node tools/game-config.mjs build`);
    }
  }
  if(command==='apply') {if(!options.input)throw new Error('apply requires --input');atomicWrite(options.out||'games/ashenspire/game.json',JSON.stringify(JSON.parse(inputText),null,2)+'\n');}
  if(command==='export')atomicWrite(options.out||'build/game-config/ashenspire/resolved.json',JSON.stringify(profile,null,2)+'\n');
  return {valid:true,command,id:profile.id,hash:profile.hash,modules:Object.keys(profile.modules).filter(id=>profile.modules[id]),portability:profile.portability};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{process.stdout.write(JSON.stringify(await main(process.argv.slice(2)),null,2)+'\n');}catch(error){process.stderr.write(`${error.message}\n`);process.exitCode=1;}}
