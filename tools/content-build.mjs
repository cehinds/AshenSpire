// tools/content-build.mjs — compile authored JSON/CSV content into ES modules,
// and the Law 1 clause-6 content smoke (#43).
//
// WHY a compile step rather than fetching JSON at runtime: the game has to run
// from file:// and ship as one self-contained HTML. fetch() breaks both, and
// import assertions aren't portable enough to rely on. So content is AUTHORED
// as spreadsheet-friendly CSV (flat tables) and JSON (nested defs), and this
// compiles it into src/content/generated/*.js — plain data modules the existing
// bundler, validator and tests already understand. You edit a spreadsheet; the
// game keeps working offline with no runtime cost.
//
//   node tools/content-build.mjs            compile + report
//   node tools/content-build.mjs --check    verify generated files are current
//                                           (CI/test use — no writes)
//   node tools/content-build.mjs --selftest the clause-6 corpus: both edges +
//                                           every known-bad observed red BY NAME
//   node tools/content-build.mjs --mutate   reinstate each defect in a copy of
//                                           the REAL tree; each must be CAUGHT
//
// WHY THE SMOKE LIVES HERE (#43): Law 1 clause 5 — bad data fails loud and
// names the entry — failed silent three independent ways in one evening
// (floorRules `opt(any)` + `|| {}`, five audio modes, a dropped comma dying
// upstream of every validator). Clause 6 is the standing check that clause 5
// holds, stated in its own words: one entry added by table + asset alone
// appears and plays; one deliberately broken entry fails WITH ITS NAME PRINTED.
// The test is never "cleanly architected" — it is "Constantine can extend it
// without us." Same --selftest/--mutate contract as dirorder, shotguard-probe,
// mapreach, verify-shipped, quicknav-reach, zoomunits: a corpus nobody has
// watched go red is unknown, not green (the instrument rule, development.md).
//
// THE MATRIX (Vega's amendment on #43): five failure modes × three surfaces is
// fifteen claims. Every cell either RUNS against a planted known-bad or says
// N/A BY NAME with the reason — an undefined cell is how a corpus lies by
// completeness. Modes: m1 id typo · m2 unknown key · m3 malformed file ·
// m4 missing file · m5 wrong folder. Surfaces: S1 bundle-schema
// (validateContent over the assembled bundle) · S2 source-pipeline
// (games/ashenspire/content → generated, this tool's own parse) · S3 asset-binding
// (ID → filename convention, src/ui/assets.js:42).
//
// A GREEN HERE DOES NOT CLOSE #42 (Vega's second line, binding): audio's
// failures are partly runtime — a track 404s mid-play, masked in-channel —
// and no boot-time check reaches live play. This smoke proves content LOADS,
// VALIDATES and PLAYS headlessly; it proves nothing about what is HEARD.
//
// REMOVAL CONDITION (SOP 1's corollary): the corpus is deleted with the checks
// it exercises, never separately. A case drops out only when the defect it
// reinstates becomes impossible to write — not when it has passed a long time.
// A --mutate that stops catching things is the alarm, not the cleanup.
//
// CSV rules: '#' comment lines and blank lines are skipped; the first data row
// is the header. Values are coerced — integers/floats become numbers, 'true'/
// 'false' become booleans, empty stays '', and a value containing '|' becomes
// an array. Quoted fields may contain commas.

import { DebugConfigModules } from './debug-config.mjs';
import { WithPlayerSourceAvailability } from './lib/player-source-availability.mjs';
import { CheckPlayerCalibrationTable } from './lib/player-calibration-validation.mjs';
import {
    readFileSync,
    writeFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    cpSync,
    rmSync,
    readdirSync,
    renameSync,
} from 'node:fs';
import { readdirSortedSync } from './dirorder.mjs';
import { ReadSettingsSources, SETTINGS_SUBFOLDER } from './lib/gameSettings.mjs';
import { AssertFeatureCatalog, LoadFeatureCatalog } from './lib/featureSources.mjs';
import { ProjectFeatureParts } from '../src/model/features/featureCatalog.js';
import { catalogJSONExpression } from './catalog-json.mjs';
import { dirname, resolve, join, basename, extname, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { configSourceErrors } from './config-build.mjs';
import { FORM_FACTORS as HUD_FORM_FACTORS } from './hud-layout-tokens.mjs';
import { manifestIds } from './art-source.mjs';
import { holdForCli } from './lib/build-lock.mjs';
import { LoadDeployConfig } from './deploy-lists-io.mjs';
import { WriteLocalGenerated } from './deploy-overlay.mjs';
import {
    CONTENT_TEMPLATES_PATH,
    ResolveContentEntries,
} from './lib/content-templates.mjs';
import { CustomTagNodes } from './custom-tag-nodes.mjs';
import { RANGES as WEAPON_RANGES } from '../src/model/combatRanges.js';
import {
    StudioSaveDir,
    StudioSaveDirFileNames,
    StudioSaveFiles,
    StudioRetiredCardsFileName,
    StudioRetiredCardsWarning,
} from './score-studio/studioSaveFiles.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import { GameContentPath, GameIdFromArgs } from './lib/gamePaths.mjs';
import { AssertWritable, OverlayRootsFromArgs, SourceRootFor } from './lib/overlayRoots.mjs';
import { RunOverlayCompile } from './lib/overlayBuildRun.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// An overlay build reads its shadowed paths from a copy and writes under its own folder.
const ROOTS = OverlayRootsFromArgs(process.argv, ROOT);
const GAME_CONTENT_PATH = GameContentPath(GameIdFromArgs(process.argv));
// Content templates resolve against the overlay copy so its own entries find their kind.
const TEMPLATE_ROOT = ROOTS.overlay ? ROOTS.sourceRoot : ROOT;
const SRC = join(SourceRootFor(ROOTS, GAME_CONTENT_PATH), ...GAME_CONTENT_PATH.split('/'));
// Tests point the rule vocabulary step at a temp copy of its files; a normal build leaves it unset.
const RULE_VOCAB_ROOT_ENV = 'ASHEN_RULE_VOCAB_ROOT';
const FEATURE_CATALOG_NAME = 'featureCatalog';
const CONTENT_TEMPLATES_NAME = 'contentTemplates';
const OUT = join(ROOTS.outRoot, 'src', 'content', 'generated');
// The tree's variable bindings name balance rows; the framework derivation
// resolves them at build (deriveFrameworkFromTree says why), so the one
// authored tuning home is read here too.
const { balance: BALANCE } = await import('../src/content/balance.js');
function balanceAt(path)
{
    let node = BALANCE;
    for (const part of String(path).split('.'))
    {
        node = node && typeof node === 'object' ? node[part] : undefined;
    }
    return node;
}

const CHECK = process.argv.includes('--check');
const SELFTEST = process.argv.includes('--selftest');
const MUTATE = process.argv.includes('--mutate');
const DEPLOY_CONFIG = LoadDeployConfig();
const LOCAL_DEPLOY = process.argv.includes(DEPLOY_CONFIG.localDeployFlag);

// The Studio's own Save files live in games/ashenspire/content/studio/ but are not game content.
// Only these exact names pass the sweep; anything else there is stray.
const contentSourceFolder = 'source';
const studioSaveFolder = basename(StudioSaveDir);
const studioSaveFileNames = Object.freeze(
    StudioSaveDirFileNames.map((name) => basename(StudioSaveFiles[name].path)),
);
const studioSelftestFixture = Object.freeze({
    contentFolder: 'content-studio',
    outFolder: 'out-studio',
    subfolder: 'sub',
    gameSourceName: 'ok',
    gameSourceCsv: 'a,b\n1,2\n',
    emptyJson: '{}\n',
    strayFiles: Object.freeze([
        'extra.json',
        'cards.csv',
        'sub/cards.json',
    ]),
});

// Parse/verify failures inside probe runs must be CATCHABLE (the corpus feeds
// this tool known-bad files and asserts on the message); the CLI paths keep
// the exact same stderr line and exit(1) they always had.
class BuildError extends Error
{}
function bthrow(msg)
{
    throw new BuildError(msg);
}
function assertMechanicKeys(value, path, seen = new WeakSet())
{
    if (!value || typeof value !== 'object' || seen.has(value))
    {
        return;
    }
    seen.add(value);
    for (const [key, child] of Object.entries(value))
    {
        if (key === '__proto__')
        {
            bthrow(path + ': unsupported own __proto__ key');
        }
        assertMechanicKeys(child, path + '.' + key, seen);
    }
}
function fail(msg)
{
    console.error('content-build: ' + msg);
    process.exit(1);
}

/** Split one CSV line, honouring "quoted, fields", "" escapes, and \n inside
 *  a quoted field as a line break (multi-paragraph card lore; rows stay one line). */
function splitCsvLine(line)
{
    const out = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++)
    {
        const ch = line[i];
        if (quoted)
        {
            if (ch === '"')
            {
                if (line[i + 1] === '"')
                {
                    cur += '"';
                    i++;
                }
                else
                {
                    quoted = false;
                }
            }
            else if (ch === '\\' && line[i + 1] === 'n')
            {
                cur += '\n';
                i++;
            }
            else
            {
                cur += ch;
            }
        }
        else if (ch === '"')
        {
            quoted = true;
        }
        else if (ch === ',')
        {
            out.push(cur);
            cur = '';
        }
        else
        {
            cur += ch;
        }
    }
    out.push(cur);
    return out.map((s) => s.trim());
}

/** '12' → 12, 'true' → true, 'a|b' → ['a','b'], '' → ''. */
function coerce(raw)
{
    if (raw === '')
    {
        return '';
    }
    if (raw === 'true')
    {
        return true;
    }
    if (raw === 'false')
    {
        return false;
    }
    if (raw.includes('|'))
    {
        return raw.split('|').map((s) => coerce(s.trim()));
    }
    // Only plain decimals — ids like '0E0A08' or '3d' must stay strings.
    if (/^-?\d+$/.test(raw))
    {
        return Number(raw);
    }
    if (/^-?\d*\.\d+$/.test(raw))
    {
        return Number(raw);
    }
    return raw;
}

function parseCsv(text, file)
{
    const lines = text.split(/\r?\n/).filter((l) =>
        l.trim() !== '' && !l.trimStart().startsWith('#')
    );
    if (!lines.length)
    {
        bthrow(`${file}: no data rows`);
    }
    const header = splitCsvLine(lines[0]);
    const dupe = header.find((h, i) => header.indexOf(h) !== i);
    if (dupe)
    {
        bthrow(`${file}: duplicate column '${dupe}'`);
    }
    return lines.slice(1).map((line, n) =>
    {
        const cells = splitCsvLine(line);
        if (cells.length !== header.length)
        {
            bthrow(`${file}: row ${n + 2} has ${cells.length} cells, header has ${header.length}`);
        }
        const row = {};
        header.forEach((h, i) =>
        {
            row[h] = coerce(cells[i]);
        });
        return row;
    });
}

// Every generated module is a plain export of one array/object, so the bundler
// and the tests treat it exactly like a hand-written content file.
// Compact generated JS data keeps the standalone pack small; authored sources stay readable.
// A source that writes a "$note" key anywhere (src/content/noteKeys.js) is
// wrapped in withNotes(), which turns each back into the [NOTE] symbol; one
// without keeps the plain shape. noteDepth is how far below src/content the
// output folder sits (generated/ is 1, generated/cards/ is 2).
function hasNoteKey(value)
{
    if (Array.isArray(value))
    {
        return value.some(hasNoteKey);
    }
    if (value === null || typeof value !== 'object')
    {
        return false;
    }
    return Object.entries(value).some(([k, v]) => k === '$note' || hasNoteKey(v));
}
function emit(name, data, sourceFile, noteDepth = 1)
{
    const compact = ['tagging', 'nodes', 'uiStrings', 'scoring', 'sharedOutfitArt'].includes(name)
        && !hasNoteKey(data);
    const packed = compact
        ? catalogJSONExpression(data)
        : { expression: JSON.stringify(data), encoded: false };
    const noted = !packed.encoded && hasNoteKey(data);
    return (
        `// GENERATED by tools/content-build.mjs from games/ashenspire/content/${sourceFile}\n`
        + `// Do not edit by hand — edit the source file and re-run the build.\n\n`
        + (packed.encoded
            ? "import { DecodeCatalogJSON as decodeCatalogJSON } from '../../config/catalogJson.js';\n"
            : '')
        + (noted ? `import { withNotes } from '${'../'.repeat(noteDepth)}noteKeys.js';\n` : '')
        + `export const ${name} = ${
            noted ? `withNotes(${packed.expression})` : packed.expression
        };\n`
    );
}

// Every armament states its default range (games/ashenspire/content/weapons.csv). The
// vocabulary (src/model/combatRanges.js) is closed so a typo fails the build by file and row, not at
// runtime as a silent undefined.
function checkWeaponRanges(rows, file)
{
    rows.forEach((row, n) =>
    {
        if (!WEAPON_RANGES.includes(row.range))
        {
            bthrow(
                `${file}: row ${n + 2} ('${row.id}') has range '${
                    row.range ?? ''
                }' — every armament names one of ${WEAPON_RANGES.join('|')}`,
            );
        }
    });
}

function assertPlainObject(value, file, label)
{
    if (!value || typeof value !== 'object' || Array.isArray(value))
    {
        bthrow(`${file}: ${label} must be a JSON object`);
    }
}

function assertFiniteNumbers(obj, keys, file)
{
    for (const key of keys)
    {
        if (!Number.isFinite(obj[key]))
        {
            bthrow(`${file}: '${key}' must be a finite number`);
        }
    }
}

function assertNonEmptyStrings(obj, keys, file)
{
    for (const key of keys)
    {
        if (typeof obj[key] !== 'string' || !obj[key].length)
        {
            bthrow(`${file}: '${key}' must be a non-empty string`);
        }
    }
}

function checkLevelsConfig(data, file)
{
    assertPlainObject(data, file, 'root');
    if (
        !Array.isArray(data.allowedLevelFields)
        || !data.allowedLevelFields.length
        || data.allowedLevelFields.some(field => typeof field !== 'string' || !field.length)
    )
    {
        bthrow(`${file}: 'allowedLevelFields' must be a non-empty array of strings`);
    }
    assertFiniteNumbers(
        data,
        [
            'defaultAct',
            'defaultActCount',
            'defaultFloor',
            'defaultLevel',
            'defaultSeed',
            'defaultHpMult',
            'defaultDamageMult',
            'minEnemyCountFallback',
            'maxEnemyCountFallback',
            'stepIncrement',
            'zero',
            'percentScale',
            'roundTenths',
            'roundHundredths',
            'minFightsPerPoint',
            'maxFightsPerPoint',
        ],
        file,
    );
    assertNonEmptyStrings(
        data,
        ['defaultPool', 'elitePool', 'bossPool', 'reactionDeclineChoice'],
        file,
    );
    for (const section of [
        'progressionModes',
        'fallbackStats',
        'fallbackPerLevel',
        'moveOps',
        'crBreakdownLabels',
        'statusIds',
        'compositionStrategies',
        'curveFloors',
        'outcomes',
        'intents',
        'reasons',
    ])
    {
        assertPlainObject(data[section], file, section);
    }
    if (!Array.isArray(data.crBands) || !data.crBands.length)
    {
        bthrow(`${file}: 'crBands' must be a non-empty array`);
    }
    if (!Array.isArray(data.largeSizes) || !data.largeSizes.length)
    {
        bthrow(`${file}: 'largeSizes' must be a non-empty array`);
    }
}

function checkAttributeMigrationConfig(data, file)
{
    assertPlainObject(data, file, 'root');
    assertNonEmptyStrings(
        data,
        [
            'planName',
            'defaultPolicy',
            'disclosure',
            'icon',
            'idSanitizePattern',
            'senseTemplate',
            'senseIdToken',
            'newRowIdPrefix',
            'newRowLabelPrefix',
            'newRowShortPrefix',
        ],
        file,
    );
    assertFiniteNumbers(
        data,
        [
            'startingValue',
            'initialOrder',
            'orderStep',
            'shortLabelLength',
            'firstSliceIndex',
            'capitalizeIndex',
            'capitalizeTailIndex',
            'minMappingRows',
            'spliceDeleteCount',
        ],
        file,
    );
    for (const patternKey of ['idSanitizePattern'])
    {
        try
        {
            new RegExp(data[patternKey]);
        }
        catch (err)
        {
            bthrow(`${file}: invalid regex in '${patternKey}': ${err.message}`);
        }
    }
    if (
        !Array.isArray(data.mergePolicies)
        || !data.mergePolicies.length
        || data.mergePolicies.some(policy => typeof policy !== 'string' || !policy.length)
    )
    {
        bthrow(`${file}: 'mergePolicies' must be a non-empty array of strings`);
    }
    assertPlainObject(data.policyIds, file, 'policyIds');
    assertPlainObject(data.defaultFiveToFourMigration, file, 'defaultFiveToFourMigration');
    if (
        !Array.isArray(data.derivedNonAttrKeys)
        || !data.derivedNonAttrKeys.length
        || data.derivedNonAttrKeys.some(key => typeof key !== 'string' || !key.length)
    )
    {
        bthrow(`${file}: 'derivedNonAttrKeys' must be a non-empty array of strings`);
    }
    if (
        !Array.isArray(data.palette)
        || !data.palette.length
        || data.palette.some(color => typeof color !== 'string' || !color.length)
    )
    {
        bthrow(`${file}: 'palette' must be a non-empty array of color strings`);
    }
}

function checkRewardSettlementConfig(data, file)
{
    assertPlainObject(data, file, 'root');
    assertNonEmptyStrings(
        data,
        [
            'dynamicInstancePrefix',
            'instanceDelimiter',
            'instanceKindSegment',
            'flaskChargeSuffix',
            'summarySeparator',
            'spoilsTag',
            'spoilsLineClass',
        ],
        file,
    );
    assertFiniteNumbers(
        data,
        [
            'chargeStep',
            'minCount',
            'defaultStampAct',
            'defaultStampFloor',
            'defaultFightsWon',
            'defaultFlaskAmount',
            'defaultXpAmount',
            'defaultFeatAmount',
        ],
        file,
    );
    assertPlainObject(data.spoilKinds, file, 'spoilKinds');
    assertPlainObject(data.stringKeys, file, 'stringKeys');
    assertNonEmptyStrings(data.spoilKinds, Object.keys(data.spoilKinds), file);
    assertNonEmptyStrings(data.stringKeys, Object.keys(data.stringKeys), file);
}

function checkSpellTraditions(data, file, attributeIds = null)
{
    const allowed = [
        'version',
        'traditions',
        'schools',
        'classTraditions',
        'roles',
        'offensiveStatuses',
    ];
    if (!data || data.version !== 1 || Object.keys(data).some(key => !allowed.includes(key)))
    {
        bthrow(`${file}: invalid version or unknown policy field`);
    }
    if (
        !Array.isArray(data.offensiveStatuses) || !data.offensiveStatuses.length
        || new Set(data.offensiveStatuses).size !== data.offensiveStatuses.length
        || data.offensiveStatuses.some(id => typeof id !== 'string' || !/^[a-z][a-zA-Z]*$/.test(id))
    )
    {
        bthrow(`${file}: invalid offensive status list`);
    }
    const ids = ['arcane', 'divine'];
    if (!data.traditions || Object.keys(data.traditions).length !== ids.length)
    {
        bthrow(`${file}: expected Arcane and Divine traditions`);
    }
    for (const id of ids)
    {
        const row = data.traditions[id];
        if (
            !row
            || Object.keys(row).some(key =>
                !['label', 'attribute', 'offense', 'support'].includes(key)
            )
            || typeof row.label !== 'string' || !row.label.trim()
            || typeof row.attribute !== 'string' || !row.attribute.trim()
            || (Array.isArray(attributeIds) && attributeIds.length > 0 && !attributeIds.includes(row.attribute))
            || ![row.offense, row.support].every(value => Number.isInteger(value) && value > 0)
        )
        {
            bthrow(`${file}: invalid tradition '${id}'`);
        }
    }
    if (Object.keys(data.traditions).some(id => !ids.includes(id)))
    {
        bthrow(`${file}: unknown tradition`);
    }
    if (!data.schools || typeof data.schools !== 'object' || Array.isArray(data.schools))
    {
        bthrow(`${file}: missing spell schools`);
    }
    for (const [school, traditions] of Object.entries(data.schools))
    {
        if (
            !Array.isArray(traditions) || !traditions.length
            || new Set(traditions).size !== traditions.length
            || traditions.some(id => !ids.includes(id))
        )
        {
            bthrow(`${file}: invalid school '${school}'`);
        }
    }
    for (const school of ['arcane', 'fire', 'earth', 'lightning', 'frost'])
    {
        if (!ids.every(id => data.schools[school]?.includes(id)))
        {
            bthrow(`${file}: shared school '${school}' must carry both traditions`);
        }
    }
    for (const [id, tradition] of Object.entries(data.classTraditions || {}))
    {
        if (!ids.includes(tradition))
        {
            bthrow(`${file}: invalid class tradition '${id}'`);
        }
    }
    for (const [id, role] of Object.entries(data.roles || {}))
    {
        if (!['offense', 'support'].includes(role))
        {
            bthrow(`${file}: invalid card role '${id}'`);
        }
    }
}

// The feature catalog for srcDir, or null without one; any mistake fails the build by name.
function loadFeatures(srcDir)
{
    try
    {
        const loaded = LoadFeatureCatalog(srcDir);
        if (loaded)
        {
            AssertFeatureCatalog(loaded);
        }
        return loaded;
    }
    catch (error)
    {
        bthrow(error.message);
    }
}

// The settings under srcDir, or a build failure naming the file that is wrong.
function readSettings(srcDir)
{
    try
    {
        return ReadSettingsSources(ROOTS.sourceRoot, srcDir);
    }
    catch (error)
    {
        return bthrow(error.message);
    }
}

/**
 * compileDir(srcDir, outDir, { write }) → { results, stale, orphans }
 *
 * The compile, as a callable check: throws BuildError naming the file (and
 * row, for CSV) on bad input. `orphans` are generated *.js files in outDir
 * that no current source file produces — a second copy nothing syncs: the
 * source was deleted or renamed and the stale module kept shipping (the
 * m4/S2 cell of the matrix). Reported here, ruled on by the caller.
 */
function compileDir(srcDir, outDir, { write } = {})
{
    if (!existsSync(srcDir))
    {
        bthrow(`no ${srcDir} directory`);
    }
    if (write)
    {
        mkdirSync(AssertWritable(ROOTS, outDir), { recursive: true });
    }
    const results = [];
    const produced = new Set();
    const parsed = new Map();
    let stale = 0;
    // games/ashenspire/content/features/ holds one file per feature; {"$feature": id, "part": name} in any
    // source file is replaced by that feature's part, so the engine keeps reading the old shapes.
    const features = loadFeatures(srcDir);
    const project = (data, file) =>
    {
        return features
            ? ProjectFeatureParts(data, features.catalog, file)
            : data;
    };
    // The module settings files hold what the balance*.json files held; each key builds exactly
    // as that file did, and before the flat files so the tables that read them find them parsed.
    for (const source of readSettings(srcDir))
    {
        const { name, file } = source;
        const projected = project(source.data, file);
        const data = ResolveContentEntries(join(srcDir, file), projected, TEMPLATE_ROOT);
        parsed.set(name, data);
        stale += place(outDir, name, emit(name, data, file), write, produced);
        results.push({
            file,
            name,
            rows: Array.isArray(data) ? data.length : Object.keys(data).length,
        });
    }
    for (const file of readdirSortedSync(srcDir))
    {
        const ext = extname(file).toLowerCase();
        if (ext !== '.csv' && ext !== '.json')
        {
            continue;
        }
        const name = basename(file, ext);
        const text = readFileSync(join(srcDir, file), 'utf8');
        let data;
        if (ext === '.csv')
        {
            data = parseCsv(text, file);
        }
        else
        {
            try
            {
                data = project(JSON.parse(text), file);
            }
            catch (e)
            {
                bthrow(`${file}: ${e.message}`);
            }
        }
        // Entries that extend a content template build as full entries.
        if (ext === '.json')
        {
            data = ResolveContentEntries(join(srcDir, file), data, TEMPLATE_ROOT);
        }
        if (name === 'weapons')
        {
            checkWeaponRanges(data, file);
        }
        if (name === 'levelsConfig')
        {
            checkLevelsConfig(data, file);
        }
        if (name === 'attributeMigrationConfig')
        {
            checkAttributeMigrationConfig(data, file);
        }
        if (name === 'rewardSettlementConfig')
        {
            checkRewardSettlementConfig(data, file);
        }
        if (name === 'spellTraditions')
        {
            const attrRows = parsed.get('attributes');
            const attrIds = Array.isArray(attrRows) ? attrRows.map(row => row?.id).filter(Boolean) : null;
            checkSpellTraditions(data, file, attrIds);
        }
        if (name === 'nodes')
        {
            data = [...data, ...CustomTagNodes(parsed.get('balanceCustomTags'), data)];
        }
        CheckPlayerCalibrationTable(name, data);
        data = WithPlayerSourceAvailability(ROOT, name, data, parsed);
        parsed.set(name, data);
        stale += place(outDir, name, emit(name, data, file), write, produced);
        results.push({
            file,
            name,
            rows: Array.isArray(data) ? data.length : Object.keys(data).length,
        });
    }
    // games/ashenspire/content/cards/<exportName>.json → <outDir>/cards/<exportName>.js. The
    // plain-data card pools (a file per class pool) live one level down so the
    // card rows are not mixed with the flat tables; the file name IS the export
    // name (heraldCards.json → export const heraldCards). JSON only.
    const cardsSrc = join(srcDir, 'cards');
    const cardsOut = join(outDir, 'cards');
    const cardsProduced = new Set();
    if (existsSync(cardsSrc))
    {
        if (write)
        {
            mkdirSync(AssertWritable(ROOTS, cardsOut), { recursive: true });
        }
        for (const file of readdirSortedSync(cardsSrc))
        {
            if (extname(file).toLowerCase() !== '.json')
            {
                continue;
            }
            const name = basename(file, '.json');
            let data;
            try
            {
                data = JSON.parse(readFileSync(join(cardsSrc, file), 'utf8'));
            }
            catch (e)
            {
                bthrow(`cards/${file}: ${e.message}`);
            }
            if (!Array.isArray(data))
            {
                bthrow(`cards/${file}: a card pool is a JSON array of card rows`);
            }
            stale += place(
                cardsOut,
                name,
                emit(name, data, `cards/${file}`, 2),
                write,
                cardsProduced,
            );
            results.push({ file: `cards/${file}`, name: `cards/${name}`, rows: data.length });
        }
    }
    // games/ashenspire/content/mechanics/*.json → <outDir>/combatMechanics.js.
    // Each JSON file declares one or more mechanic entries `{ [id]: { extends?, ...fields } }`.
    // Parent -> child inheritance is resolved at build time with cycle and unknown-parent refusal.
    const mechanicsSrc = join(srcDir, 'mechanics');
    if (existsSync(mechanicsSrc))
    {
        const rawEntries = {};
        const owners = {};
        const mechFiles = readdirSortedSync(mechanicsSrc).filter((f) =>
            extname(f).toLowerCase() === '.json'
        );
        for (const file of mechFiles)
        {
            let data;
            try
            {
                data = project(
                    JSON.parse(readFileSync(join(mechanicsSrc, file), 'utf8')),
                    `mechanics/${file}`,
                );
            }
            catch (e)
            {
                bthrow(`mechanics/${file}: ${e.message}`);
            }
            if (!data || typeof data !== 'object' || Array.isArray(data))
            {
                bthrow(
                    `mechanics/${file}: a mechanics file must be a JSON object of mechanic entries`,
                );
            }
            assertMechanicKeys(data, 'mechanics/' + file);
            for (const [id, entry] of Object.entries(data))
            {
                if (Object.hasOwn(rawEntries, id))
                {
                    bthrow(
                        `mechanics/${file}: duplicate mechanic id '${id}' (already defined in mechanics/${
                            owners[id]
                        })`,
                    );
                }
                if (!entry || typeof entry !== 'object' || Array.isArray(entry))
                {
                    bthrow(`mechanics/${file}: mechanic '${id}' must be a JSON object`);
                }
                if (
                    entry.extends !== undefined && entry.extends !== null
                    && (typeof entry.extends !== 'string' || !entry.extends.trim())
                )
                {
                    bthrow(`mechanics/${file}: mechanic '${id}' has invalid 'extends'`);
                }
                rawEntries[id] = entry;
                owners[id] = file;
            }
        }
        const resolved = {};
        const inheritedFrom = {};
        const parents = {};
        const visiting = new Set();
        for (const [id, entry] of Object.entries(rawEntries))
        {
            parents[id] = entry.extends || null;
        }
        const resolveMechanic = (id) =>
        {
            if (Object.hasOwn(resolved, id))
            {
                return resolved[id];
            }
            if (visiting.has(id))
            {
                bthrow(`mechanics/${owners[id]}: inheritance cycle involving '${id}'`);
            }
            const parentId = parents[id];
            if (parentId && !Object.hasOwn(rawEntries, parentId))
            {
                bthrow(
                    `mechanics/${
                        owners[id]
                    }: mechanic '${id}' extends unknown parent '${parentId}'`,
                );
            }
            visiting.add(id);
            const pRes = parentId ? resolveMechanic(parentId) : null;
            const pFrom = parentId ? inheritedFrom[parentId] : null;
            visiting.delete(id);
            const out = {};
            const from = {};
            if (pRes)
            {
                for (const [k, v] of Object.entries(pRes))
                {
                    out[k] = structuredClone(v);
                    from[k] = pFrom && Object.hasOwn(pFrom, k) ? pFrom[k] : parentId;
                }
            }
            for (const [k, v] of Object.entries(rawEntries[id]))
            {
                if (k === 'extends')
                {
                    continue;
                }
                out[k] = structuredClone(v);
                delete from[k];
            }
            resolved[id] = out;
            inheritedFrom[id] = from;
            return out;
        };
        for (const id of Object.keys(rawEntries))
        {
            resolveMechanic(id);
        }
        const compiled = { resolved, authored: rawEntries, inheritedFrom, parents };
        stale += place(
            outDir,
            'combatMechanics',
            emit('combatMechanics', compiled, 'mechanics/*.json'),
            write,
            produced,
        );
        results.push({
            file: 'mechanics/*.json',
            name: 'combatMechanics',
            rows: Object.keys(resolved).length,
        });
    }
    if (features)
    {
        const featureSource = 'features/**/*.json';
        const featureCode = emit(FEATURE_CATALOG_NAME, features.catalog, featureSource);
        stale += place(outDir, FEATURE_CATALOG_NAME, featureCode, write, produced);
        results.push({
            file: featureSource,
            name: FEATURE_CATALOG_NAME,
            rows: Object.keys(features.catalog.features).length,
        });
    }
    const templatesAbs = join(ROOT, CONTENT_TEMPLATES_PATH);
    if (resolve(outDir) === OUT && existsSync(templatesAbs))
    {
        let templatesData;
        try
        {
            templatesData = JSON.parse(readFileSync(templatesAbs, 'utf8'));
        }
        catch (e)
        {
            bthrow(`${CONTENT_TEMPLATES_PATH}: ${e.message}`);
        }
        const templatesCode = emit(
            CONTENT_TEMPLATES_NAME,
            templatesData,
            `../../${CONTENT_TEMPLATES_PATH}`,
        );
        stale += place(outDir, CONTENT_TEMPLATES_NAME, templatesCode, write, produced);
        results.push({
            file: CONTENT_TEMPLATES_PATH,
            name: CONTENT_TEMPLATES_NAME,
            rows: Object.keys(templatesData.kinds || {}).length,
        });
    }
    // THE TREE'S DERIVATIONS. Seven modules used to have sources of their own
    // (tags/tagDomains/tagFamilyDomains/propertyRules/propertyRuleEffects under
    // games/ashenspire/content, properties/relations under content/framework). They are
    // views of the node tables now, emitted here so every reader of the old
    // shape keeps reading it while the authored home is one tree.
    if (parsed.has('nodes'))
    {
        for (const [name, data, source] of deriveFromTree(parsed))
        {
            stale += place(outDir, name, emit(name, data, source), write, produced);
            results.push({
                file: `(${source})`,
                name,
                rows: Array.isArray(data) ? data.length : Object.keys(data).length,
            });
        }
        for (const [name, data, source] of deriveFrameworkFromTree(parsed))
        {
            const fwOut = join(outDir, '..', '..', 'framework', 'data');
            if (write)
            {
                mkdirSync(AssertWritable(ROOTS, fwOut), { recursive: true });
            }
            stale += place(fwOut, name, emitFramework(name, data, source), write, new Set());
            results.push({
                file: `(${source})`,
                name: `../../framework/data/${name}`,
                rows: Object.keys(data).length,
            });
        }
    }
    const orphans = existsSync(outDir)
        ? readdirSortedSync(outDir).filter((f) =>
            f.endsWith('.js') && !produced.has(f)
            // combatPower.js belongs to tools/combat-power-report.mjs (npm run combat-power:check), levelLists.js to tools/level-lists.mjs (npm run level-lists:check). gameProfiles.js etc. belong to tools/game-config.mjs; its separate check
            // validates source JSON, runtime pins and freshness before the HTML bundler.
            // Do not exempt the filename in arbitrary output trees or other JS files.
            && !(resolve(outDir) === OUT
                && [
                    'gameProfiles.js',
                    'runtimeHistory.js',
                    'baseCards.js',
                    'fixCoreProtection.js',
                    'combatPower.js',
                    'levelLists.js',
                    'ruleVocab.js',
                    ...DebugConfigModules(),
                ].includes(f))
        )
        : [];
    if (existsSync(cardsOut))
    {
        for (const f of readdirSortedSync(cardsOut))
        {
            if (f.endsWith('.js') && !cardsProduced.has(f))
            {
                orphans.push(`cards/${f}`);
            }
        }
    }
    return { results, stale, orphans, parsed };
}

/** Write one generated module if it changed; 1 when stale, 0 when current. */
function place(outDir, name, code, write, produced)
{
    produced.add(`${name}.js`);
    const dest = join(outDir, `${name}.js`);
    const prev = existsSync(dest) ? readFileSync(dest, 'utf8') : null;
    // Git's Windows checkout may materialize the generated module with CRLF
    // while emit() is deliberately platform-neutral LF. That is not stale
    // content: compare one canonical newline form so --check still measures
    // authored data drift rather than the machine that checked it out.
    const comparable = prev == null ? null : prev.replace(/\r\n/g, '\n');
    if (comparable === code)
    {
        return 0;
    }
    if (write)
    {
        writeFileSync(AssertWritable(ROOTS, dest), code);
    }
    return 1;
}

function emitFramework(name, data, sourceFile)
{
    return (
        `// GENERATED by tools/content-build.mjs from games/ashenspire/content/${sourceFile}\n`
        + `// Do not edit by hand — edit the source file and re-run the build.\n\n`
        + `export const ${name} = ${JSON.stringify(data)};\n`
    );
}

// ---------------------------------------------------------------------------
// The tree → its views
// ---------------------------------------------------------------------------

/** parentId chain from a node up to its root, root last. */
function rootOf(byId, id)
{
    let node = byId.get(id);
    const seen = new Set();
    while (node && node.parentId)
    {
        if (seen.has(node.id))
        {
            bthrow(`nodes.csv: '${id}' sits on a parent cycle`);
        }
        seen.add(node.id);
        node = byId.get(node.parentId);
    }
    return node || null;
}

/**
 * deriveFromTree(parsed) → [[name, data, source], …] for content/generated.
 *
 * tags        every non-root node, domain = its root's id
 * tagDomains  every root
 * tagFamilyDomains  familyNodes rows, nodeId lifted to its root — the family
 *             may carry the ROOT's whole domain in the old model, so a row
 *             naming a branch widens to the root here and validate.js keeps
 *             the narrower branch rule itself
 * propertyRules / propertyRuleEffects  the conferring nodes — every node with
 *             an effects entry — with requires/excludes read off the relations
 *             and every {variable} replaced by the balance path its default
 *             binding names, which is the shape src/content/propertyRules.js
 *             resolves at load exactly as before
 */
function deriveFromTree(parsed)
{
    const nodes = parsed.get('nodes') || [];
    const relations = parsed.get('nodeRelations') || [];
    const familyNodes = parsed.get('familyNodes') || [];
    const terms = parsed.get('nodeTerms') || [];
    const bindings = parsed.get('variableBindings') || [];
    const effects = parsed.get('nodeEffects') || {};
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const str = (v) => (v == null ? '' : String(v));

    const tagDomains = nodes.filter((n) => !n.parentId).map((n) => ({
        id: n.id,
        label: str(n.label),
        aside: n.aside === true || n.aside === 'true',
        blurb: str(n.blurb),
    }));
    const tags = nodes.filter((n) => n.parentId).map((n) =>
    {
        const root = rootOf(byId, n.id);
        if (!root)
        {
            bthrow(`nodes.csv: '${n.id}' names parent '${n.parentId}', which is not a node`);
        }
        // `visibility` rides along so model/tags.js can tell a chip from a
        // framework node: a node with a visibility is shown through the framework's
        // terms, never as a chip, so it owes no colour or glyph.
        return {
            id: n.id,
            domain: root.id,
            label: str(n.label),
            color: str(n.color),
            glyph: str(n.glyph),
            visibility: str(n.visibility),
            blurb: str(n.blurb),
        };
    });
    const seenPair = new Set();
    const tagFamilyDomains = [];
    for (const row of familyNodes)
    {
        const root = rootOf(byId, row.nodeId);
        if (!root)
        {
            bthrow(
                `familyNodes.csv: '${row.family}' names node '${row.nodeId}', which is not a node`,
            );
        }
        const key = `${row.family}\u0000${root.id}`;
        if (seenPair.has(key))
        {
            continue;
        }
        seenPair.add(key);
        tagFamilyDomains.push({ family: row.family, domain: root.id });
    }

    const templateOf = new Map(
        terms.filter((t) => str(t.template)).map((t) => [t.nodeId, str(t.template)]),
    );
    const bindingOf = new Map(
        bindings.filter((b) => b.scope === 'default').map((
            b,
        ) => [`${b.nodeId}\u0000${b.variable}`, str(b.balancePath)]),
    );
    const substitute = (nodeId, v) =>
    {
        if (Array.isArray(v))
        {
            return v.map((x) => substitute(nodeId, x));
        }
        if (v && typeof v === 'object')
        {
            if (Object.keys(v).length === 1 && typeof v.variable === 'string')
            {
                const path = bindingOf.get(`${nodeId}\u0000${v.variable}`);
                if (!path)
                {
                    bthrow(
                        `nodeEffects.json: '${nodeId}' reads variable '${v.variable}', which has no default binding in variableBindings.csv`,
                    );
                }
                return { balance: path };
            }
            return Object.fromEntries(
                Object.entries(v).map(([k, x]) => [k, substitute(nodeId, x)]),
            );
        }
        return v;
    };
    // A rule for EVERY node under the property root — the ones with effects and
    // the ones with only a sentence (or nothing yet) — so a property node always
    // has its one rule and the old "property tag with no rule" refusal cannot
    // fire on tree content. Effects on a node outside property are refused by
    // name (model/tree.js); here they are simply not a rule.
    const propertyNodes = nodes.filter((n) => n.parentId && rootOf(byId, n.id)?.id === 'property')
        .map((n) => n.id);
    const propertyRules = [];
    const propertyRuleEffects = {};
    for (
        const nodeId of [
            ...new Set([
                ...propertyNodes,
                ...Object.keys(effects).filter((id) =>
                    byId.has(id) && rootOf(byId, id)?.id === 'property'
                ),
            ]),
        ]
    )
    {
        if (!byId.has(nodeId))
        {
            bthrow(`nodeEffects.json: '${nodeId}' is not a node`);
        }
        const requires = relations.filter((r) => r.sourceId === nodeId && r.relation === 'REQUIRES')
            .map((r) => r.targetId);
        const excludes = relations.filter((r) =>
            r.sourceId === nodeId && r.relation === 'CONFLICTS_WITH'
        ).map((r) => r.targetId);
        propertyRules.push({
            tag: nodeId,
            requires: requires.length ? requires : '',
            excludes: excludes.length ? excludes : '',
            textTemplate: templateOf.get(nodeId) || '',
        });
        if (effects[nodeId])
        {
            propertyRuleEffects[nodeId] = substitute(nodeId, effects[nodeId]);
        }
    }
    return [
        ['tagDomains', tagDomains, 'nodes.csv'],
        ['tags', tags, 'nodes.csv'],
        ['tagFamilyDomains', tagFamilyDomains, 'familyNodes.csv'],
        ['propertyRules', propertyRules, 'nodes.csv + nodeRelations.csv + nodeTerms.csv'],
        ['propertyRuleEffects', propertyRuleEffects, 'nodeEffects.json + variableBindings.csv'],
    ];
}

/**
 * deriveFrameworkFromTree(parsed) → the two src/framework/data modules the
 * framework bridge builds its PropertyRegistry from. A node belongs to the
 * framework iff it carries a visibility; its domain is its root's `domain`.
 */
function deriveFrameworkFromTree(parsed)
{
    const nodes = parsed.get('nodes') || [];
    const relations = parsed.get('nodeRelations') || [];
    const terms = parsed.get('nodeTerms') || [];
    const bindings = parsed.get('variableBindings') || [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const termOf = new Map(terms.map((t) => [t.nodeId, t]));
    // A framework node's defaultParameters are its default-scope bindings,
    // RESOLVED HERE: the PropertyRegistry spreads them under every instance as
    // numbers, so the generated module carries the number and --check goes stale
    // when the balance row moves. The node itself names only the variable.
    const defaults = new Map();
    for (const b of bindings)
    {
        if (b.scope !== 'default' || !byId.has(b.nodeId) || !byId.get(b.nodeId).visibility)
        {
            continue;
        }
        const value = balanceAt(String(b.balancePath));
        if (!Number.isFinite(value))
        {
            bthrow(
                `variableBindings.csv: '${b.nodeId}.${b.variable}' names balance row '${b.balancePath}', which is not a number in src/content/balance.js`,
            );
        }
        if (!defaults.has(b.nodeId))
        {
            defaults.set(b.nodeId, {});
        }
        defaults.get(b.nodeId)[String(b.variable)] = value;
    }
    const properties = [];
    for (const n of nodes)
    {
        if (!n.visibility)
        {
            continue;
        }
        const root = rootOf(byId, n.id);
        if (!root || !root.domain)
        {
            bthrow(
                `nodes.csv: '${n.id}' carries a visibility but its root '${
                    root && root.id
                }' names no framework domain`,
            );
        }
        const row = { id: n.id };
        if (n.parentId)
        {
            row.parentId = n.parentId;
        }
        row.domain = String(root.domain);
        row.visibility = String(n.visibility);
        const t = termOf.get(n.id);
        if (t && t.playerTermId)
        {
            row.playerTermId = String(t.playerTermId);
        }
        if (t && t.tooltipTermId)
        {
            row.tooltipTermId = String(t.tooltipTermId);
        }
        row.priority = Number(n.priority);
        if (defaults.has(n.id))
        {
            row.defaultParameters = defaults.get(n.id);
        }
        properties.push(row);
    }
    const frameworkIds = new Set(properties.map((p) => p.id));
    const rels = relations
        .filter((r) => frameworkIds.has(r.sourceId) && frameworkIds.has(r.targetId))
        .map((r) => ({
            sourcePropertyId: r.sourceId,
            relation: r.relation,
            targetPropertyId: r.targetId,
            precedence: Number(r.precedence),
        }));
    return [
        ['properties', {
            comment:
                "DERIVED from games/ashenspire/content/nodes.csv — every node with a visibility, its domain read off its root. The framework contract's canonical PropertyDefinition rows; edit the tree, not this.",
            properties,
        }, 'nodes.csv + nodeTerms.csv'],
        ['relations', {
            comment:
                'DERIVED from games/ashenspire/content/nodeRelations.csv — every edge whose two ends are framework nodes. CONFLICTS_WITH is symmetric; the rest read source->target. PERMITS rows from classification properties to family roots ARE the inheritance allowlist.',
            relations: rels,
        }, 'nodeRelations.csv'],
    ];
}

/**
 * manifestAssetsTree(dir) → dir, filled with one placeholder file per `assets/…`
 * id art-manifest.json lists, at its path under assets/. The real art left this
 * repository at docs/EXTERNAL-ASSETS-PLAN.md step 13 (ART-REPO-PLAN's row for
 * --mutate M6/M7: "builds its fixture tree from the manifest's ids"); the sweep
 * reads names, never bytes, so the shipped names are the whole of its input.
 */
function manifestAssetsTree(dir)
{
    for (const id of manifestIds(ROOT))
    {
        if (!id.startsWith('assets/'))
        {
            continue;
        }
        const file = join(dir, ...id.slice('assets/'.length).split('/'));
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, 'x');
    }
    return dir;
}

/**
 * sweepAssets(assetsRoot, bundle) → { errors, bound, artless }
 *
 * The asset-binding surface (S3), headless: the one measured convention is
 * assets/sprites/enemy_<id>.webp (src/ui/assets.js:42), consumed with no
 * registration list, exactly as Law 1 clause 4 orders. Two ways a supplied
 * file silently never plays: it names no enemy (id typo — m1), or it sits
 * where the convention never looks (wrong folder — m5). Both fail BY NAME.
 * A MISSING sprite is not an error: clause 4 licenses the placeholder
 * fallback ("degrades visibly but gracefully"), so absence is counted and
 * printed, never red.
 */
function sweepAssets(assetsRoot, bundle)
{
    const ids = new Set((bundle.enemies || []).map((e) => e && e.id).filter(Boolean));
    const errors = [];
    let bound = 0;
    const files = [];
    (function walk(dir)
    {
        if (!existsSync(dir))
        {
            return;
        }
        for (
            const ent of readdirSync(dir, { withFileTypes: true }).sort((
                a,
                b,
            ) => (a.name < b.name ? -1 : 1))
        )
        {
            const abs = join(dir, ent.name);
            if (ent.isDirectory())
            {
                walk(abs);
            }
            else
            {
                files.push({ rel: relative(assetsRoot, abs).split(sep).join('/'), base: ent.name });
            }
        }
    })(assetsRoot);
    for (const f of files)
    {
        const m = /^enemy_(.+)\.webp$/.exec(f.base);
        if (!m)
        {
            continue; // outside the swept convention — named in the boundary
        }
        // Exact-flat, not startsWith (Vira's D2): the convention fetches
        // assets/sprites/enemy_<id>.webp with no subfolders (src/ui/assets.js:42),
        // so a sprite nested at sprites/nested/ is as unfetchable as one in bg/ —
        // the old startsWith counted it BOUND while artless listed the same enemy.
        if (f.rel !== `sprites/${f.base}`)
        {
            errors.push(
                `${f.rel}: conventionally-named sprite in the WRONG FOLDER — the convention reads assets/sprites/ FLAT, no subfolders (src/ui/assets.js:42); this file will never be fetched`,
            );
        }
        else if (!ids.has(m[1]))
        {
            errors.push(
                `${f.rel}: NAMES NO ENEMY — id '${
                    m[1]
                }' is not in the bundle; the file will never be fetched (id typo, or art for a deleted entry)`,
            );
        }
        else
        {
            bound += 1;
        }
    }
    const artless = [...ids].filter((id) =>
        !existsSync(join(assetsRoot, 'sprites', `enemy_${id}.webp`))
    ).sort();
    return { errors, bound, artless };
}

// An old Studio cards file only warns: its edits must be redone and saved to the game.
function warnRetiredStudioCards()
{
    const path = `${StudioSaveDir}/${StudioRetiredCardsFileName}`;
    console.warn(FillTemplate(StudioRetiredCardsWarning, { path }));
}

function studioSaveDirIn(sourceDir)
{
    return join(
        sourceDir,
        studioSaveFolder,
    );
}

/**
 * The game's source folder a sweep judges: the game content home, or source/ inside a selftest tree.
 * @param {string} contentRoot
 * @returns {string}
 */
function defaultSourceDir(contentRoot)
{
    return join(
        contentRoot,
        contentSourceFolder,
    );
}

/**
 * sweepStraySources(contentRoot, sourceDir) → errors
 *
 * The m5/S2 cell, made a check instead of a boundary (Vega's gate finding on
 * #43: the old cell DESCRIBED the blindness — "the pipeline reads
 * games/ashenspire/content only; a stray source file elsewhere is invisible" — without
 * licensing it, and the person it bites is exactly the spreadsheet editor
 * clause 5 protects: content/weapons.csv saved one level up compiles clean,
 * ships nothing, caught nowhere). Same pattern as sweepAssets: walk, and fail
 * BY NAME anything the compile will never read. compileDir reads exactly the
 * TOP LEVEL of games/ashenspire/content (plus *.json one level down in games/ashenspire/content/cards,
 * the plain-data card pools) — so both edges are stray: a *.csv/*.json one
 * level UP (beside source/) and one level DEEP (a subfolder inside source/).
 * The game's source folder may sit outside contentRoot (games/<id>/content); both are walked.
 */
function sweepStraySources(contentRoot, sourceDir = defaultSourceDir(contentRoot))
{
    const errors = [];
    // content/framework/ is the SECOND authored tree, owned by
    // tools/framework-data-build.mjs (its --check drift gate runs in
    // tools/framework-gate.mjs). The protection stays real here: a framework
    // JSON is stray unless its generated mirror src/framework/data/<name>.js
    // exists — an authored file that compiles to nothing still fails by name.
    const frameworkDir = join(contentRoot, 'framework');
    const frameworkGeneratedDir = join(contentRoot, '..', 'src', 'framework', 'data');
    // content/config/ is the THIRD authored tree, owned by tools/config-build.mjs
    // (its --check drift gate runs in tests/run-node.mjs). Its JSON is judged
    // below by configSourceErrors: stray, by name, unless the generated module
    // src/config/generated/ui.js was compiled from exactly that file's bytes.
    const configDir = join(contentRoot, 'config');
    // content/hud-layout/ is the FOURTH authored tree, owned by
    // tools/hud-layout-css.mjs (its --check drift gate runs in tests/run-node.mjs;
    // docs/hud-layout-tokens.md). That compiler reads exactly one file per form
    // factor, so any other JSON there is stray, by name.
    const hudLayoutDir = join(contentRoot, 'hud-layout');
    const featuresDir = join(sourceDir, 'features');
    const studioDir = studioSaveDirIn(sourceDir);
    const walkRoots = sourceDir.startsWith(contentRoot + sep)
        ? [contentRoot]
        : [
            contentRoot,
            sourceDir,
        ];
    const label = (abs) => (abs.startsWith(sourceDir + sep)
        ? `${GAME_CONTENT_PATH}/${relative(sourceDir, abs).split(sep).join('/')}`
        : `content/${relative(contentRoot, abs).split(sep).join('/')}`);
    function walk(dir)
    {
        if (!existsSync(dir))
        {
            return;
        }
        for (
            const ent of readdirSync(dir, { withFileTypes: true }).sort((
                a,
                b,
            ) => (a.name < b.name ? -1 : 1))
        )
        {
            const abs = join(dir, ent.name);
            if (ent.isDirectory())
            {
                walk(abs);
            }
            else if (/\.json$/i.test(ent.name) && abs.startsWith(configDir + sep))
            {
                continue;
            }
            else if (/\.json$/i.test(ent.name) && dir === join(sourceDir, 'cards'))
            {
                continue;
            }
            else if (/\.json$/i.test(ent.name) && dir === join(sourceDir, 'mechanics'))
            {
                continue;
            }
            else if (/\.json$/i.test(ent.name) && dir === join(sourceDir, SETTINGS_SUBFOLDER))
            {
                continue;
            }
            else if (/\.json$/i.test(ent.name) && abs.startsWith(featuresDir + sep))
            {
                continue;
            }
            else if (dir === studioDir && studioSaveFileNames.includes(ent.name))
            {
                continue;
            }
            else if (
                dir === studioDir && ent.name === StudioRetiredCardsFileName
            )
            {
                warnRetiredStudioCards();
                continue;
            }
            else if (/\.json$/i.test(ent.name) && dir === hudLayoutDir)
            {
                if (!HUD_FORM_FACTORS.includes(ent.name.replace(/\.json$/i, '')))
                {
                    errors.push(
                        `content/hud-layout/${ent.name}: STRAY SOURCE FILE — tools/hud-layout-css.mjs reads only ${
                            HUD_FORM_FACTORS.map((name) => `${name}.json`).join(', ')
                        }; this file compiles to nothing`,
                    );
                }
            }
            else if (/\.json$/i.test(ent.name) && dir === frameworkDir)
            {
                const mirror = join(frameworkGeneratedDir, ent.name.replace(/\.json$/i, '.js'));
                if (!existsSync(mirror))
                {
                    errors.push(
                        `content/framework/${ent.name}: STRAY SOURCE FILE — no generated mirror at src/framework/data/; run node tools/framework-data-build.mjs`,
                    );
                }
            }
            else if (/\.(csv|json)$/i.test(ent.name) && dir !== sourceDir)
            {
                errors.push(
                    `${label(abs)}: STRAY SOURCE FILE — the compile reads only the top level of ${GAME_CONTENT_PATH}/; this file compiles to nothing and ships nowhere. Move it to ${GAME_CONTENT_PATH}/${ent.name}`,
                );
            }
        }
    }
    for (const walkRoot of walkRoots)
    {
        walk(walkRoot);
    }
    errors.push(...configSourceErrors(contentRoot));
    return errors;
}

/** Remove comments while preserving strings/templates and line positions. */
function withoutJsComments(source)
{
    let out = '';
    let quote = null;
    let escaped = false;
    for (let i = 0; i < source.length; i++)
    {
        const ch = source[i];
        const next = source[i + 1];
        if (quote)
        {
            out += ch;
            if (escaped)
            {
                escaped = false;
            }
            else if (ch === '\\')
            {
                escaped = true;
            }
            else if (ch === quote)
            {
                quote = null;
            }
            continue;
        }
        if (ch === '"' || ch === "'" || ch === '`')
        {
            quote = ch;
            out += ch;
            continue;
        }
        if (ch === '/' && next === '/')
        {
            while (i < source.length && source[i] !== '\n')
            {
                out += ' ';
                i++;
            }
            out += '\n';
            continue;
        }
        if (ch === '/' && next === '*')
        {
            out += '  ';
            i += 2;
            while (i < source.length && !(source[i] === '*' && source[i + 1] === '/'))
            {
                out += source[i] === '\n' ? '\n' : ' ';
                i++;
            }
            out += ' ';
            continue;
        }
        out += ch;
    }
    return out;
}

function sfxSourceFiles(srcRoot)
{
    const files = [];
    (function walk(dir)
    {
        for (
            const ent of readdirSync(dir, { withFileTypes: true }).sort((
                a,
                b,
            ) => (a.name < b.name ? -1 : 1))
        )
        {
            const abs = join(dir, ent.name);
            if (ent.isDirectory())
            {
                walk(abs);
            }
            else if (ent.name.endsWith('.js'))
            {
                files.push(abs);
            }
        }
    })(srcRoot);
    return files;
}

function closingCallParen(source, open)
{
    let depth = 1;
    let quote = null;
    let escaped = false;
    for (let i = open + 1; i < source.length; i++)
    {
        const ch = source[i];
        if (quote)
        {
            if (escaped)
            {
                escaped = false;
            }
            else if (ch === '\\')
            {
                escaped = true;
            }
            else if (ch === quote)
            {
                quote = null;
            }
            continue;
        }
        if (ch === '"' || ch === "'" || ch === '`')
        {
            quote = ch;
            continue;
        }
        if (ch === '(')
        {
            depth += 1;
        }
        else if (ch === ')' && --depth === 0)
        {
            return i;
        }
    }
    return -1;
}

// The end of a call's first argument: the first comma outside quotes and nested brackets, else `close`.
function firstArgumentEnd(source, open, close)
{
    let depth = 0;
    let quote = null;
    for (let i = open + 1; i < close; i++)
    {
        const ch = source[i];
        if (quote)
        {
            quote = ch === quote
                ? null
                : quote;
        }
        else if (/["'`]/.test(ch))
        {
            quote = ch;
        }
        else if (/[([{]/.test(ch))
        {
            depth += 1;
        }
        else if (/[)\]}]/.test(ch))
        {
            depth -= 1;
        }
        else if (/,/.test(ch) && depth === 0)
        {
            return i;
        }
    }
    return close;
}

const quotedIds = (text) => [...text.matchAll(/(['"])([A-Za-z_$][\w$]*)\1/g)].map((m) => m[2]);
const templateFamily = (text) =>
{
    const m = /^`([^`]*)\$\{/.exec(text.trim());
    if (!m)
    {
        return null;
    }
    return m[1].endsWith('_') ? m[1].slice(0, -1) : m[1];
};

/**
 * Compare ids reachable from sfx.play() with authored rows in both directions.
 * `sourceOverrides` exists only for --selftest plants; production always walks
 * the real src tree. Identifier-only forwarding calls are reported but are not
 * invented into ids: this gate owns literal, conditional-literal and composed
 * template callers, the exact boundary of #67.
 */
function sweepSfxAuthority(srcRoot, recipes, familyIds, sourceOverrides = null)
{
    const families = new Set(familyIds);
    const literals = new Set();
    const composed = new Set();
    let callerSites = 0;
    let forwardedSites = 0;
    const sources = sourceOverrides
        || new Map(sfxSourceFiles(srcRoot).map((file) => [file, readFileSync(file, 'utf8')]));

    for (const [file, raw] of sources)
    {
        const source = withoutJsComments(raw);
        const call = /\bsfx\.play\s*\(/g;
        let match;
        while ((match = call.exec(source)))
        {
            const open = source.indexOf('(', match.index);
            const close = closingCallParen(source, open);
            if (close < 0)
            {
                continue;
            }
            const arg = source.slice(open + 1, firstArgumentEnd(source, open, close)).trim();
            callerSites += 1;
            const directFamily = templateFamily(arg);
            if (directFamily)
            {
                composed.add(directFamily);
            }
            else if (/^(['"])[A-Za-z_$][\w$]*\1$/.test(arg))
            {
                quotedIds(arg).forEach((id) => literals.add(id));
            }
            else if (arg.includes('?'))
            {
                quotedIds(arg).forEach((id) => literals.add(id));
            }
            else if (/^[A-Za-z_$][\w$]*$/.test(arg))
            {
                const aliasPattern = '(?:const|let|var)\\s+' + arg + '\\s*=\\s*(`[^`]*`)';
                const assignments = [
                    ...source.slice(0, match.index).matchAll(new RegExp(aliasPattern, 'g')),
                ];
                const aliasFamily = assignments.length
                    ? templateFamily(assignments.at(-1)[1])
                    : null;
                if (aliasFamily)
                {
                    composed.add(aliasFamily);
                }
                else
                {
                    forwardedSites += 1;
                }
            }
            call.lastIndex = close + 1;
        }
        // holdbeat's injectable `play` defaults to sfx.play and receives composed
        // ids from idFor(). Keep that dependency visible without pretending every
        // HTMLMediaElement.play() in the tree is an SFX caller.
        for (
            const m of source.matchAll(
                /\bplay\s*\(\s*idFor\([^)]*,\s*(['"])([A-Za-z_$][\w$]*)\1\s*\)/g,
            )
        )
        {
            composed.add(m[2]);
            callerSites += 1;
        }
    }

    const errors = [];
    if (families.size !== familyIds.length)
    {
        errors.push('SFX family ids contain a duplicate');
    }
    for (const family of families)
    {
        if (!Object.prototype.hasOwnProperty.call(recipes, family))
        {
            errors.push(`SFX family '${family}' has no recipe row`);
        }
        if (!composed.has(family))
        {
            errors.push(`SFX family recipe '${family}' has no composed caller`);
        }
    }
    const resolve = (id) =>
    {
        if (Object.prototype.hasOwnProperty.call(recipes, id))
        {
            return id;
        }
        const cut = id.indexOf('_');
        const family = cut > 0 ? id.slice(0, cut) : null;
        return family && Object.prototype.hasOwnProperty.call(recipes, family) ? family : 'default';
    };
    for (const id of literals)
    {
        if (resolve(id) === 'default')
        {
            errors.push(`SFX caller without recipe '${id}'`);
        }
    }
    for (const family of composed)
    {
        if (!families.has(family) || !Object.prototype.hasOwnProperty.call(recipes, family))
        {
            errors.push(
                `SFX composed caller '${family}_…' has no registered family recipe '${family}'`,
            );
        }
    }
    for (const id of Object.keys(recipes))
    {
        if (id === 'default' || families.has(id))
        {
            continue;
        }
        const exact = literals.has(id);
        const viaComposed = [...composed].some((family) => id.startsWith(`${family}_`));
        if (!exact && !viaComposed)
        {
            errors.push(`SFX recipe without caller '${id}'`);
        }
    }
    return {
        errors,
        callerSites,
        literalIds: literals.size,
        composedFamilies: composed.size,
        forwardedSites,
    };
}

// ---------------------------------------------------------------------------
// The smoke — shared plumbing
// ---------------------------------------------------------------------------

// The game modules load only inside the smoke: a plain compile run must not
// import the engine (this tool runs before the tree is necessarily healthy).
async function loadGame()
{
    const [
        { validateContent },
        { contentBundle },
        { SFX_RECIPES, SFX_FAMILY_IDS },
        { createRegistries, resolveCard },
        { createCombat, dispatch },
        { createRng },
    ] = await Promise.all([
        import('../src/model/validate.js'),
        import('../src/content/index.js'),
        import('../src/content/sfx.js'),
        import('../src/model/registries.js'),
        import('../src/engine/combat.js'),
        import('../src/engine/rng.js'),
    ]);
    return {
        validateContent,
        contentBundle,
        SFX_RECIPES,
        SFX_FAMILY_IDS,
        createRegistries,
        resolveCard,
        createCombat,
        dispatch,
        createRng,
    };
}

const jclone = (v) => JSON.parse(JSON.stringify(v));

// The eight bundle doors and their current fail-closed owners. validateContent
// owns balance and equipment, and — since the tag tree gave every object a
// kind row — events, flasks and unlocks too: with rows in tagging.csv depending
// on each of those collections, model/tags.js refuses the missing source BY
// NAME (`tagFamilies.event.source: source 'events' is not a collection…`), so
// the door is named inside validateContent before this tool's guard is reached.
// version, mapConfigs and sfx still validate GREEN when absent and remain
// guarded here. K15 plants every missing key and proves the expected owner
// causally, so a responsibility change is loud and must update this matrix
// rather than silently weakening either layer — which is what this edit is.
const BUNDLE_DOOR_MATRIX = [
    { key: 'version', owner: 'content-build' },
    { key: 'events', owner: 'validateContent' },
    { key: 'flasks', owner: 'validateContent' },
    { key: 'mapConfigs', owner: 'content-build' },
    { key: 'sfx', owner: 'content-build' },
    { key: 'unlocks', owner: 'validateContent' },
    { key: 'balance', owner: 'validateContent' },
    { key: 'equipment', owner: 'validateContent' },
];
const BUNDLE_DOORS = BUNDLE_DOOR_MATRIX.map(({ key }) => key);
const openDoors = (bundle) => BUNDLE_DOORS.filter((k) => bundle[k] == null);

// The Add edge's two probe entries — table rows and one conventionally-named
// file, no code. Since the tag tree, an object is its row PLUS its kind row in
// tagging.csv (every object states what it is; model/tree.js refuses one that
// does not), so the probe plants both. If either needs anything beyond these
// literals, clause 1 of Law 1 has regressed and this smoke should say so.
const PROBE_CARD = {
    id: 'smokeProbeCard',
    name: 'Smoke Probe',
    class: 'colorless',
    rarity: 'special',
    cost: 1,
    type: 'skill',
    keywords: [],
    effects: [{ op: 'block', target: 'self', amount: 8 }],
    textTemplate: 'Gain {block} Block.',
};
const PROBE_ENEMY = {
    id: 'smokeProbeFoe',
    name: 'Smoke Probe Foe',
    hp: [10, 10],
    poiseMax: 5,
    levelProfile: { min: 1, max: 4 }, // required since enemy level content landed
    moves: { wait: { intent: 'block', block: 1, weight: 100 } },
};

function printBoundary()
{
    console.log(`
BOUNDARY — what this green does NOT cover (SOP 3, CI expectation 4):
  - nothing rendered, nothing heard: "appears and plays" is registries + engine
    truth (resolveCard found it, the played card's effect landed); no browser,
    no screen, no ear. The render half of "appears" is unverified here.
  - a green here does NOT close #42: runtime audio failure — a track 404ing
    mid-play, masking in-channel — is live-play truth no boot smoke reaches.
  - the asset sweep rules on the enemy-sprite convention only
    (assets/sprites/enemy_<id>.webp); bg/ and equipment/ families are unswept,
    and file CONTENTS are opaque — a corrupt webp binds and still won't render.
  - legal is not tuned: this proves entries load, validate and play, never that
    they are balanced — runsim owns that claim.
  - three bundle doors are held outside validate.js by this tool (version,
    mapConfigs, sfx); validate.js owns balance, equipment, and — through the
    tag family source check, now that every object has a kind row — events,
    flasks and unlocks. K15's eight-row matrix plants every missing key and
    proves its expected fail-closed owner. A responsibility change must update
    the matrix; neither layer is silently weakened.
  - not every syntax error names its file, and the shape is PLATFORM-SHAPED
    (re-measured for Vira's D3 — node v22.22.2, no package.json in this tree):
    a ',,' in mapconfig.js IS caught by name here, because .js under no
    package.json takes node's CJS translator, whose error names
    './mapconfig.js'. The no-file shape is real but reproduces only under
    forced ESM (the same ',,' in a .mjs → "Unexpected token ','", file named
    nowhere in message or stack). M1's file-naming claim therefore leans on
    the CJS-translator path: if this tree gains a package.json with
    "type": "module", or content moves to .mjs, re-measure it — do not trust
    it. The boot surface (browser console names file:line, but clause 5's
    reader has no devtools open) still owes this either way.`);
}

// ---------------------------------------------------------------------------
// --selftest: baseline greens + the known-bad corpus, every case red BY NAME
// ---------------------------------------------------------------------------

// K14-studio: only the Studio Save file names pass the sweep in games/ashenspire/content/studio/;
// any other file there is still stray by name, and the compile reads none of them.
function writeStudioSelftestTree(contentRoot)
{
    const studioDir = studioSaveDirIn(defaultSourceDir(contentRoot));
    const gameSourcePath = join(
        contentRoot,
        contentSourceFolder,
        `${studioSelftestFixture.gameSourceName}.csv`,
    );
    mkdirSync(join(studioDir, studioSelftestFixture.subfolder), { recursive: true });
    writeFileSync(gameSourcePath, studioSelftestFixture.gameSourceCsv);
    const writtenFiles = [
        ...studioSaveFileNames,
        StudioRetiredCardsFileName,
        ...studioSelftestFixture.strayFiles,
    ];
    for (const fileName of writtenFiles)
    {
        writeFileSync(join(studioDir, fileName), studioSelftestFixture.emptyJson);
    }
}

function selftestStudioSaveSweep(contentRoot, ok)
{
    const strayFiles = studioSelftestFixture.strayFiles;
    const studioSourcePath = `games/ashenspire/content/${studioSaveFolder}`;
    const sweepErrors = sweepStraySources(contentRoot);
    const mentions = (fileName) =>
    {
        const filePath = `${studioSourcePath}/${fileName}`;
        return sweepErrors.some((message) => message.includes(filePath));
    };
    const swept = sweepErrors.length === strayFiles.length
        && strayFiles.every(mentions)
        && !studioSaveFileNames.some(mentions)
        && !mentions(StudioRetiredCardsFileName);
    const sweepDetail = swept
        ? ''
        : ` (got ${sweepErrors.length}: ${sweepErrors.join(' | ') || 'none'})`;
    const passing = [
        ...studioSaveFileNames,
        StudioRetiredCardsFileName,
    ].join(', ');
    const stray = strayFiles.join(', ');
    const label = `K14-studio [S2 m5] games/ashenspire/content/studio/: ${passing} pass;`
        + ` ${stray} each red by name${sweepDetail}`;
    ok(swept, label);
}

function selftestStudioSaveCompile(
    contentRoot,
    outDir,
    ok,
)
{
    const compiled = compileDir(
        join(contentRoot, contentSourceFolder),
        outDir,
        { write: true },
    );
    const parsedKeys = [...compiled.parsed.keys()];
    const readsStudioRow = compiled.results.some((row) => row.file.includes(studioSaveFolder));
    const readsStudioKey = parsedKeys.some((key) => key.includes(studioSaveFolder));
    const emitted = readdirSync(outDir, { recursive: true }).map(String);
    const gameSourceOutput = `${studioSelftestFixture.gameSourceName}.js`;
    const emittedOnlyGameSource = emitted.length === 1 && emitted[0] === gameSourceOutput;
    const label = 'K14-studio [S2 m4] the compile reads nothing from games/ashenspire/content/studio/'
        + ` (emitted: ${emitted.join(', ') || 'none'})`;
    ok(!readsStudioRow && !readsStudioKey && emittedOnlyGameSource, label);
}

async function selftest()
{
    console.log(
        'content-build --selftest: the clause-6 corpus. Every known-bad below must go red for its NAMED reason.\n',
    );
    const G = await loadGame();
    const b = G.contentBundle;
    let bad = 0;
    const ok = (cond, msg) =>
    {
        console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
        if (!cond)
        {
            bad += 1;
        }
    };
    const tmp = mkdtempSync(join(tmpdir(), 'content-smoke-'));

    try
    {
        // ---- baseline: the real tree is green before any known-bad is judged --
        console.log('baseline — the shipped tree:');
        const v0 = G.validateContent(b);
        ok(v0.ok, `real bundle validates clean (${v0.ok ? 0 : v0.errors.length} errors)`);
        const cleanDoors = openDoors(b);
        ok(
            cleanDoors.length === 0,
            `bundle-door clean control 1/1: all ${BUNDLE_DOORS.length} keys present (${
                BUNDLE_DOORS.join(', ')
            })`,
        );
        let compiled = null;
        try
        {
            compiled = compileDir(SRC, OUT, { write: false });
        }
        catch (e)
        {
            compiled = { err: e.message };
        }
        ok(
            compiled && !compiled.err && compiled.stale === 0,
            `games/ashenspire/content compiles and generated files are current${
                compiled && compiled.err ? ` — ${compiled.err}` : ''
            }`,
        );
        ok(
            compiled && !compiled.err && compiled.orphans.length === 0,
            'no orphaned generated modules (every generated .js has a living source)',
        );
        const sw0 = sweepAssets(manifestAssetsTree(join(tmp, 'shipped-assets')), b);
        ok(
            sw0.errors.length === 0,
            `asset sweep clean: ${sw0.bound} sprite(s) bound by convention, ${sw0.artless.length} enemy(ies) art-less (licensed by Law 1 clause 4 — placeholder, not a defect)`,
        );
        const st0 = sweepStraySources(
            join(ROOT, 'content'),
            SRC,
        );
        ok(
            st0.length === 0,
            'stray-source sweep clean: every *.csv/*.json under content/ sits exactly where the compile reads (games/ashenspire/content/, top level)',
        );
        const sfx0 = sweepSfxAuthority(join(ROOT, 'src'), G.SFX_RECIPES, G.SFX_FAMILY_IDS);
        ok(
            sfx0.errors.length === 0,
            `SFX authority joins ${sfx0.literalIds} literal id(s) + ${sfx0.composedFamilies} composed family/families to ${
                Object.keys(G.SFX_RECIPES).length
            } recipe row(s), both ways${sfx0.errors.length ? ` — ${sfx0.errors.join(' | ')}` : ''}`,
        );

        // ---- the Add edge (clause 6's first words) ----------------------------
        console.log('\nthe Add edge — one entry by table + asset alone, asserted on OUTCOME:');
        const b2 = {
            ...b,
            cards: [...b.cards, PROBE_CARD],
            enemies: [...b.enemies, PROBE_ENEMY],
            tagging: [
                ...b.tagging,
                {
                    family: 'card',
                    scope: '',
                    objectId: PROBE_CARD.id,
                    tagId: `classification.${PROBE_CARD.type}`,
                },
                {
                    family: 'enemy',
                    scope: '',
                    objectId: PROBE_ENEMY.id,
                    tagId: 'classification.enemy',
                },
            ],
        };
        const v2 = G.validateContent(b2);
        ok(
            v2.ok,
            `probe card + probe enemy enter by table row plus kind row and validate (${
                v2.ok ? 0 : v2.errors.length
            } errors)`,
        );
        const REG2 = G.createRegistries(b2);
        const cardDef = G.resolveCard(REG2, { cardId: PROBE_CARD.id, upgraded: false });
        ok(
            !!cardDef && cardDef.name === PROBE_CARD.name,
            `probe card APPEARS: resolveCard finds '${PROBE_CARD.id}'`,
        );
        ok(
            !!REG2.enemies.get(PROBE_ENEMY.id),
            `probe enemy APPEARS: registries resolve '${PROBE_ENEMY.id}'`,
        );
        const combat = G.createCombat({
            registries: REG2,
            rng: G.createRng('clause6-probe'),
            player: {
                classId: 'reaver',
                maxHp: 60,
                hp: 60,
                relicIds: [],
                flasks: [],
                energyMax: 3,
                drawPerTurn: 5,
                deck: [1, 2, 3, 4, 5].map((n) => ({
                    instanceId: `probe${n}`,
                    cardId: PROBE_CARD.id,
                    upgraded: false,
                })),
            },
            enemyIds: [PROBE_ENEMY.id],
        });
        const inHand = combat.piles.hand.find((h) => h.cardId === PROBE_CARD.id);
        const blockBefore = combat.player.block;
        G.dispatch(combat, { type: 'playCard', cardInstanceId: inHand.instanceId });
        ok(
            combat.player.block - blockBefore === 8,
            `probe card PLAYS: block ${blockBefore} → ${combat.player.block} (the authored 8, not a validator return code)`,
        );
        const addAssets = join(tmp, 'assets-add');
        mkdirSync(join(addAssets, 'sprites'), { recursive: true });
        writeFileSync(join(addAssets, 'sprites', `enemy_${PROBE_ENEMY.id}.webp`), 'probe');
        const swAdd = sweepAssets(addAssets, b2);
        ok(
            swAdd.errors.length === 0 && swAdd.bound === 1,
            'probe ASSET binds by name alone: conventionally-named file consumed, no registration list touched',
        );

        // ---- the known-bad corpus (the Break edge, case by case) --------------
        console.log('\nknown-bad corpus — observed red, name checked in the message:');
        const cases = [
            {
                id: 'K1',
                cell: 'S1 coupling',
                what:
                    'floorRules.fixed anchored past floors (every field legal, the PAIR wrong — the case a field-wise validator cannot fail)',
                expect: ['mapConfigs.1', 'floorRules.fixed', 'outside'],
                run()
                {
                    const m = jclone(b.mapConfigs);
                    m[1].floorRules.fixed.push({ at: 'floor', index: 99, type: 'treasure' });
                    return G.validateContent({ ...b, mapConfigs: m });
                },
            },
            {
                id: 'K2',
                cell: 'S1',
                what: 'floorRules absent entirely (the retired `|| {}` fallback must stay loud)',
                expect: ['mapConfigs.1.floorRules', 'missing'],
                run()
                {
                    const m = jclone(b.mapConfigs);
                    delete m[1].floorRules;
                    return G.validateContent({ ...b, mapConfigs: m });
                },
            },
            {
                id: 'K3',
                cell: 'S1',
                what:
                    'unknownWeights absent (the second coupling: schema said opt, runtime said crash)',
                expect: ['mapConfigs.1.unknownWeights', 'missing'],
                run()
                {
                    const m = jclone(b.mapConfigs);
                    delete m[1].unknownWeights;
                    return G.validateContent({ ...b, mapConfigs: m });
                },
            },
            {
                id: 'K4',
                cell: 'S1 m2',
                what:
                    "event choice requires:{hp:50} — the second opt(any)'s regression guard (schemas.js event.requires)",
                expect: ["Unknown field 'hp'"],
                run()
                {
                    const evs = jclone(b.events);
                    evs[0].choices[0].requires = { hp: 50 };
                    return G.validateContent({ ...b, events: evs });
                },
            },
            {
                id: 'K5',
                cell: 'S1 m1 · THE BREAK EDGE',
                what: 'dangling id — a broken entry fails with ITS OWN NAME printed',
                expect: ['Dangling reference', 'no_such_enemy'],
                run()
                {
                    const encs = jclone(b.encounters);
                    encs[0].enemies = ['no_such_enemy'];
                    return G.validateContent({ ...b, encounters: encs });
                },
            },
            {
                id: 'K6',
                cell: 'S1 m2',
                what: 'sfx layer with an unknown key (closed schema, not opt(any))',
                expect: ["Unknown field 'freqq'"],
                run()
                {
                    const s = jclone(b.sfx);
                    s.default[0].freqq = 3;
                    return G.validateContent({ ...b, sfx: s });
                },
            },
            {
                id: 'K7',
                cell: 'S1',
                what:
                    "sfx 'default' recipe deleted — the audible fallback every unknown id lands on",
                expect: ["Missing 'default' recipe"],
                run()
                {
                    const s = jclone(b.sfx);
                    delete s.default;
                    return G.validateContent({ ...b, sfx: s });
                },
            },
        ];
        for (const c of cases)
        {
            const r = c.run();
            const msgs = (r.errors || []).map((e) => `${e.path}: ${e.msg}`);
            const hit = msgs.find((m) => c.expect.every((s) => m.includes(s)))
                || msgs.find((m) => c.expect.some((s) => m.includes(s)));
            const pass = !r.ok && !!hit && c.expect.every((s) => msgs.some((m) => m.includes(s)));
            ok(
                pass,
                `${c.id} [${c.cell}] ${c.what}\n      → ${
                    pass ? hit : `NOT CAUGHT BY NAME (ok=${r.ok}, ${msgs.length} error(s))`
                }`,
            );
        }

        // pipeline cases (S2) — planted files through this tool's own parse
        const plant = (name, text) =>
        {
            const d = join(tmp, `src-${name}`);
            mkdirSync(d, { recursive: true });
            writeFileSync(join(d, name), text);
            return d;
        };
        const pipeCases = [
            {
                id: 'K8',
                cell: 'S2 m3',
                what:
                    'CSV row with a dropped cell (the dropped comma, in table form) — file AND row named',
                file: 'bad.csv',
                text: 'a,b\n1,2\n3\n',
                expect: ['bad.csv', 'row 3'],
            },
            {
                id: 'K9',
                cell: 'S2 m3',
                what:
                    'malformed JSON (trailing comma) — file named, caught in the tool, upstream of any validator',
                file: 'bad.json',
                text: '{"a": 1,}\n',
                expect: ['bad.json'],
            },
            {
                id: 'K10',
                cell: 'S2 m2',
                what: "duplicate CSV column — the pipeline's key-level check",
                file: 'dupe.csv',
                text: 'a,a\n1,2\n',
                expect: ["duplicate column 'a'"],
            },
            {
                id: 'K-range',
                cell: 'S2 m3',
                what: 'armament with a range outside melee|reach|ranged — file, row and id named',
                file: 'weapons.csv',
                text: 'id,range\nspear,pointy\n',
                expect: ['weapons.csv', 'row 2', "'spear'", "range 'pointy'"],
            },
        ];
        for (const c of pipeCases)
        {
            const d = plant(c.file, c.text);
            let msg = null;
            try
            {
                compileDir(d, join(tmp, 'out-' + c.id), { write: false });
            }
            catch (e)
            {
                if (e instanceof BuildError)
                {
                    msg = e.message;
                }
                else
                {
                    throw e;
                }
            }
            const pass = !!msg && c.expect.every((s) => msg.includes(s));
            ok(
                pass,
                `${c.id} [${c.cell}] ${c.what}\n      → ${
                    pass ? msg : `NOT CAUGHT BY NAME (got: ${msg})`
                }`,
            );
        }
        {
            const d = join(tmp, 'src-orphan');
            const o = join(tmp, 'out-orphan');
            mkdirSync(d, { recursive: true });
            mkdirSync(o, { recursive: true });
            writeFileSync(join(d, 'good.csv'), 'a,b\n1,2\n');
            writeFileSync(join(o, 'ghost.js'), 'export const ghost = [];\n');
            const r = compileDir(d, o, { write: false });
            ok(
                r.orphans.length === 1 && r.orphans[0] === 'ghost.js',
                `K11 [S2 m4] generated module whose source is gone — 'ghost.js' reported as orphan (a second copy nothing syncs)`,
            );
            writeFileSync(join(o, 'gameProfiles.js'), 'export const unrelated = [];\n');
            const scoped = compileDir(d, o, { write: false });
            ok(
                scoped.orphans.includes('gameProfiles.js'),
                'K11-profile [S2 m4] gameProfiles.js is still an orphan outside its exact separately owned repository output',
            );
        }
        // asset cases (S3)
        {
            const a = join(tmp, 'assets-wrong');
            mkdirSync(join(a, 'sprites'), { recursive: true });
            mkdirSync(join(a, 'bg'), { recursive: true });
            writeFileSync(join(a, 'bg', 'enemy_wanderingSoldier.webp'), 'x');
            const r = sweepAssets(a, b);
            const pass = r.errors.length === 1 && r.errors[0].includes('WRONG FOLDER')
                && r.errors[0].includes('bg/enemy_wanderingSoldier.webp');
            ok(
                pass,
                `K12 [S3 m5] real-named sprite planted in assets/bg — ${
                    pass ? r.errors[0] : 'NOT CAUGHT BY NAME'
                }`,
            );
        }
        {
            const a = join(tmp, 'assets-orphan');
            mkdirSync(join(a, 'sprites'), { recursive: true });
            writeFileSync(join(a, 'sprites', 'enemy_noSuchFoe.webp'), 'x');
            const r = sweepAssets(a, b);
            const pass = r.errors.length === 1 && r.errors[0].includes('NAMES NO ENEMY')
                && r.errors[0].includes('noSuchFoe');
            ok(
                pass,
                `K13 [S3 m1] sprite whose id names no enemy — ${
                    pass ? r.errors[0] : 'NOT CAUGHT BY NAME'
                }`,
            );
        }
        {
            // K14 — Vega's scenario verbatim, plus the same blindness one level the
            // other way: compileDir reads only games/ashenspire/content top level, so BOTH
            // misplacements must be red by name, with the legit file staying green.
            const c = join(tmp, 'content-stray');
            mkdirSync(join(c, 'source', 'sub'), { recursive: true });
            writeFileSync(join(c, 'source', 'ok.csv'), 'a,b\n1,2\n');
            writeFileSync(join(c, 'weapons.csv'), 'a,b\n1,2\n'); // saved one level UP
            writeFileSync(join(c, 'source', 'sub', 'extra.json'), '{"a": 1}\n'); // one level DEEP
            const r = sweepStraySources(c);
            const up = r.find((m) => m.includes('content/weapons.csv'));
            const deep = r.find((m) => m.includes('games/ashenspire/content/sub/extra.json'));
            const pass = r.length === 2 && !!up && !!deep;
            ok(
                pass,
                `K14 [S2 m5] stray source files — weapons.csv one level UP and source/sub/extra.json one level DEEP, each red by name, the legit file untouched\n      → ${
                    pass
                        ? up
                        : `NOT CAUGHT BY NAME (${r.length} error(s): ${r.join(' | ') || 'none'})`
                }`,
            );
        }
        {
            // K14-cards — games/ashenspire/content/cards/ is the one subfolder the compile
            // reads (plain-data card pools). The legit file compiles to
            // generated/cards/<name>.js, a deeper folder or a CSV beside it is
            // stray by name, a non-array pool fails by file, and a generated card
            // module with no source is an orphan.
            const c = join(tmp, 'content-cards');
            mkdirSync(join(c, 'source', 'cards', 'sub'), { recursive: true });
            writeFileSync(join(c, 'source', 'cards', 'okCards.json'), '[{"id":"a"}]\n');
            writeFileSync(join(c, 'source', 'cards', 'sub', 'deep.json'), '[]\n');
            writeFileSync(join(c, 'source', 'cards', 'rows.csv'), 'a,b\n1,2\n');
            const r = sweepStraySources(c);
            const deep = r.find((m) => m.includes('games/ashenspire/content/cards/sub/deep.json'));
            const csv = r.find((m) => m.includes('games/ashenspire/content/cards/rows.csv'));
            ok(
                r.length === 2 && !!deep && !!csv,
                `K14-cards [S2 m5] games/ashenspire/content/cards/: okCards.json untouched, cards/sub/deep.json and cards/rows.csv each red by name${
                    r.length === 2 && deep && csv
                        ? ''
                        : ` (got ${r.length}: ${r.join(' | ') || 'none'})`
                }`,
            );
            const out = join(tmp, 'out-cards');
            mkdirSync(join(out, 'cards'), { recursive: true });
            writeFileSync(join(out, 'cards', 'ghostCards.js'), 'export const ghostCards = [];\n');
            const cr = compileDir(join(c, 'source'), out, { write: true });
            const emitted = existsSync(join(out, 'cards', 'okCards.js'))
                && readFileSync(join(out, 'cards', 'okCards.js'), 'utf8').includes(
                    'export const okCards = [{"id":"a"}];',
                );
            ok(
                emitted && cr.orphans.length === 1 && cr.orphans[0] === 'cards/ghostCards.js',
                'K14-cards [S2 m4] cards/okCards.json compiles to generated/cards/okCards.js (export okCards); ghostCards.js with no source is reported as orphan',
            );
            writeFileSync(join(c, 'source', 'cards', 'okCards.json'), '{"id":"a"}\n');
            let nonArray = '';
            try
            {
                compileDir(join(c, 'source'), out, { write: false });
            }
            catch (e)
            {
                nonArray = e.message;
            }
            ok(
                nonArray.includes('cards/okCards.json') && nonArray.includes('JSON array'),
                `K14-cards [S2 m3] a card pool that is not an array — file named: ${
                    nonArray || 'NOT CAUGHT'
                }`,
            );
        }
        {
            const contentRoot = join(tmp, studioSelftestFixture.contentFolder);
            writeStudioSelftestTree(contentRoot);
            selftestStudioSaveSweep(contentRoot, ok);
            selftestStudioSaveCompile(
                contentRoot,
                join(tmp, studioSelftestFixture.outFolder),
                ok,
            );
        }
        {
            // K14-notes — a "$note" key in a source (src/content/noteKeys.js) compiles
            // to a withNotes() module whose result carries the NOTE symbol; a source
            // without one keeps the plain shape.
            const nsrc = join(tmp, 'src-notes');
            const nout = join(tmp, 'out-notes');
            mkdirSync(nsrc, { recursive: true });
            writeFileSync(
                join(nsrc, 'noted.json'),
                '{"a":{"n":1,"$note":{"n":"one"}},"rows":[{"$note":{"x":"y"}}]}\n',
            );
            writeFileSync(join(nsrc, 'plain.json'), '{"a":1}\n');
            compileDir(nsrc, nout, { write: true });
            const notedJs = readFileSync(join(nout, 'noted.js'), 'utf8');
            const plainJs = readFileSync(join(nout, 'plain.js'), 'utf8');
            const { withNotes } = await import('../src/content/noteKeys.js');
            const got = withNotes(JSON.parse(readFileSync(join(nsrc, 'noted.json'), 'utf8')));
            const sym = Symbol.for('ashenspire.balance.note');
            ok(
                notedJs.includes("import { withNotes } from '../noteKeys.js';")
                    && notedJs.includes('export const noted = withNotes({')
                    && !plainJs.includes('withNotes')
                    && plainJs.includes('export const plain = {"a":1};')
                    && got.a[sym]?.n === 'one' && got.rows[0][sym]?.x === 'y' && !('$note' in got.a)
                    && got.a.n === 1,
                'K14-notes [S2] a "$note" source compiles to a withNotes module whose result carries the NOTE symbol; a source without one stays plain',
            );
        }
        {
            // The mechanics compiler must preserve valid ordinary member names, and
            // refuse keys whose JS literal representation would change prototypes.
            const msrc = join(tmp, 'src-mechanics'), mout = join(tmp, 'out-mechanics');
            mkdirSync(join(msrc, 'mechanics'), { recursive: true });
            const source = join(msrc, 'mechanics', 'probe.json');
            writeFileSync(
                source,
                '{"constructor":{"enabled":true,"payload":{"v":2}},"toString":{"extends":"constructor","enabled":false}}',
            );
            compileDir(msrc, mout, { write: true });
            const moduleText = readFileSync(join(mout, 'combatMechanics.js'), 'utf8');
            const { combatMechanics: actual } = await import(
                'data:text/javascript;base64,' + Buffer.from(moduleText).toString('base64')
            );
            ok(
                JSON.stringify(actual.resolved.constructor) === '{"enabled":true,"payload":{"v":2}}'
                    && JSON.stringify(actual.resolved.toString)
                        === '{"enabled":false,"payload":{"v":2}}'
                    && actual.inheritedFrom.toString.payload === 'constructor',
                'mechanics compiler: constructor/toString IDs resolve and retain exact values in emitted module',
            );
            for (
                const raw of ['{"__proto__":{}}', '{"base":{"payload":{"__proto__":{"marker":7}}}}']
            )
            {
                writeFileSync(source, raw);
                let message = '';
                try
                {
                    compileDir(msrc, mout, { write: false });
                }
                catch (error)
                {
                    message = error.message;
                }
                ok(
                    message.includes('mechanics/probe.json')
                        && message.includes('unsupported own __proto__ key'),
                    'mechanics compiler: own prototype key refused by file/path before output: '
                        + (message || 'NOT CAUGHT'),
                );
            }
        }
        {
            // K15 — eight causal missing-key plants. Three must pass through
            // validateContent and be caught by this tool; the other five must be
            // rejected inside validateContent by a message naming the missing door.
            const results = [];
            for (const [index, row] of BUNDLE_DOOR_MATRIX.entries())
            {
                const nb = { ...b };
                delete nb[row.key];
                const v = G.validateContent(nb);
                const doors = openDoors(nb);
                const messages = (v.errors || []).map((e) => `${e.path}: ${e.msg}`);
                // "Named" means the refusal names the missing door: as the path it is
                // filed under (`balance.…`, `equipment:`) or, for a collection some
                // other table depends on, quoted in the message — model/tags.js files
                // a missing `events` under the family row that needs it
                // (`tagFamilies.event.source: source 'events' is not a collection…`),
                // which is the right locus and still says which door.
                const namedInside = messages.some((m) =>
                    m.startsWith(`${row.key}.`) || m.startsWith(`${row.key}:`)
                    || (m.startsWith('tagFamilies.')
                        && m.includes(`source '${row.key}' is not a collection`))
                );
                const external = row.owner === 'content-build';
                const pass = doors.length === 1 && doors[0] === row.key && (
                    external ? v.ok && !namedInside : !v.ok && namedInside
                );
                results.push({ ...row, pass });
                const observed = v.ok
                    ? `content-build door guard (validateContent green; doors=[${
                        doors.join(', ')
                    }])`
                    : `validateContent (${
                        messages.find((m) =>
                            m.startsWith(row.key)
                            || (m.startsWith('tagFamilies.')
                                && m.includes(`source '${row.key}' is not a collection`))
                        ) || `${messages.length} error(s), door not named`
                    })`;
                ok(
                    pass,
                    `K15.${
                        index + 1
                    } [S1 door matrix] '${row.key}' missing — expected owner ${row.owner}; observed ${observed}`,
                );
            }
            const external = results.filter((r) => r.owner === 'content-build');
            const internal = results.filter((r) => r.owner === 'validateContent');
            const passed = results.filter((r) => r.pass).length;
            const externalPassed = external.filter((r) => r.pass).length;
            const internalPassed = internal.filter((r) => r.pass).length;
            ok(
                passed === 8 && external.length === 3 && externalPassed === 3
                    && internal.length === 5 && internalPassed === 5 && cleanDoors.length === 0,
                `K15 door-owner matrix totals: plants ${passed}/8; external ${externalPassed}/3; internal ${internalPassed}/5; clean ${
                    cleanDoors.length === 0 ? 1 : 0
                }/1`,
            );
        }
        {
            // K16 — Vira's D2: a real-named sprite NESTED inside sprites/ was
            // counted BOUND at exit 0 (startsWith('sprites/') against an exact-flat
            // convention, src/ui/assets.js) while the same enemy simultaneously
            // listed artless — one run, two answers. Exact-flat now: nested is
            // WRONG FOLDER by name.
            const a = join(tmp, 'assets-nested');
            mkdirSync(join(a, 'sprites', 'nested'), { recursive: true });
            writeFileSync(join(a, 'sprites', 'nested', 'enemy_wanderingSoldier.webp'), 'x');
            const r = sweepAssets(a, b);
            const pass = r.errors.length === 1 && r.errors[0].includes('WRONG FOLDER')
                && r.errors[0].includes('sprites/nested/enemy_wanderingSoldier.webp')
                && r.bound === 0;
            ok(
                pass,
                `K16 [S3 m5] real-named sprite nested in assets/sprites/nested/ — ${
                    pass
                        ? r.errors[0]
                        : `NOT CAUGHT (errors: ${r.errors.join(' | ') || 'none'}; bound=${r.bound})`
                }`,
            );
        }
        {
            const sources = new Map(
                sfxSourceFiles(join(ROOT, 'src')).map((file) => [file, readFileSync(file, 'utf8')]),
            );
            sources.set(
                join(ROOT, 'src', 'selftest-sfx-missing.js'),
                "sfx.play('sfxMissingCallerRow');\n",
            );
            const r = sweepSfxAuthority(
                join(ROOT, 'src'),
                G.SFX_RECIPES,
                G.SFX_FAMILY_IDS,
                sources,
            );
            const hit = r.errors.find((m) =>
                m.includes('caller without recipe') && m.includes('sfxMissingCallerRow')
            );
            ok(
                !!hit,
                `K17 [SFX caller→row] caller without recipe 'sfxMissingCallerRow' is red by name\n      → ${
                    hit || 'NOT CAUGHT BY NAME'
                }`,
            );
        }
        {
            const recipes = { ...G.SFX_RECIPES, sfxOrphanRecipeRow: G.SFX_RECIPES.default };
            const r = sweepSfxAuthority(join(ROOT, 'src'), recipes, G.SFX_FAMILY_IDS);
            const hit = r.errors.find((m) =>
                m.includes('recipe without caller') && m.includes('sfxOrphanRecipeRow')
            );
            ok(
                !!hit,
                `K18 [SFX row→caller] recipe without caller 'sfxOrphanRecipeRow' is red by name\n      → ${
                    hit || 'NOT CAUGHT BY NAME'
                }`,
            );
        }
        {
            const families = G.SFX_FAMILY_IDS.filter((id) => id !== 'beat');
            const r = sweepSfxAuthority(join(ROOT, 'src'), G.SFX_RECIPES, families);
            const hit = r.errors.find((m) =>
                m.includes('beat_…') && m.includes("family recipe 'beat'")
            );
            ok(
                !!hit,
                `K19 [SFX composed→family] beat_<phase> without the registered 'beat' family is red by name\n      → ${
                    hit || 'NOT CAUGHT BY NAME'
                }`,
            );
        }
        {
            const families = [...G.SFX_FAMILY_IDS, 'noCallerFamily'];
            const recipes = { ...G.SFX_RECIPES, noCallerFamily: G.SFX_RECIPES.default };
            const r = sweepSfxAuthority(join(ROOT, 'src'), recipes, families);
            const hit = r.errors.find((m) =>
                m.includes("family recipe 'noCallerFamily'") && m.includes('no composed caller')
            );
            ok(
                !!hit,
                `K20 [SFX family row→caller] registered family recipe without a composed caller is red by name\n      → ${
                    hit || 'NOT CAUGHT BY NAME'
                }`,
            );
        }

        // ---- the matrix, every cell named (Vega's amendment) ------------------
        console.log(`
the matrix — 5 modes × 3 surfaces, every cell RUNS or says N/A BY NAME:
                      S1 bundle-schema         S2 source-pipeline       S3 asset-binding
  m1 id typo          K5 (dangling ref)        N/A — ids are checked    K13 (orphan sprite)
                                               at S1 after compile;
                                               the pipeline carries
                                               no ref table of its own
  m2 unknown key      K4, K6                   K10 (duplicate column)   N/A — a filename is its
                                                                        only key; a wrong name
                                                                        IS m1/m5, not m2
  m3 malformed file   N/A — the bundle is      K8, K9                   N/A — asset bytes are
                      parsed JS; malformed                              opaque here; decode is a
                      dies at import,                                   render/runtime fact
                      upstream (--mutate M1
                      covers it and names
                      the file)
  m4 missing file     N/A — mapConfigs names   K11 (orphaned            N/A — a missing sprite is
                      no asset (Vega,          generated module)        LICENSED: Law 1 clause 4
                      measured on #43)                                  degrades to placeholder
  m5 wrong folder     N/A — same referent-     K14 (stray source:       K12 (planted in bg/)
                      less cell as m4          one level up OR deep;
                                               also red in the plain
                                               build and --check)`);

        printBoundary();
        if (bad)
        {
            console.error(`\ncontent-build --selftest: ${bad} check(s) failed.`);
            process.exit(1);
        }
        console.log(
            `\ncontent-build --selftest: OK — baseline green, Add edge plays, 20 known-bad families red by name, K15 plants 8/8 + clean 1/1, 15/15 matrix cells accounted for.`,
        );
    }
    finally
    {
        rmSync(tmp, { recursive: true, force: true });
    }
}

// ---------------------------------------------------------------------------
// --mutate: reinstate each defect in a copy of the REAL tree; watch it be CAUGHT
// ---------------------------------------------------------------------------

async function mutate()
{
    console.log(
        'content-build --mutate: reinstating each defect in a copy of the real tree. Every case below must be CAUGHT.\n',
    );
    const G = await loadGame();
    const b = G.contentBundle;
    const tmp = mkdtempSync(join(tmpdir(), 'content-mutate-'));
    let bad = 0;
    const report = (caught, id, what, detail) =>
    {
        console.log(`  ${caught ? 'CAUGHT' : 'MISSED'}  ${id} ${what}\n          → ${detail}`);
        if (!caught)
        {
            bad += 1;
        }
    };
    // Content imports model, engine and generated configuration helpers. Keep
    // the real directory shape, including root engine/kernel imports from src/.
    // The clean import below proves closure before any defect is planted.
    const copyContent = (name, edits) =>
    {
        const fixture = join(tmp, name), d = join(fixture, 'src');
        cpSync(join(ROOT, 'src'), d, { recursive: true });
        cpSync(join(ROOT, 'engine'), join(fixture, 'engine'), { recursive: true });
        for (const [file, from, to] of edits)
        {
            const p = join(d, 'content', file);
            const text = readFileSync(p, 'utf8');
            if (!text.includes(from))
            {
                bthrow(
                    `mutation target not found in ${file}: ${
                        JSON.stringify(from)
                    } — the tree drifted; fix the mutation, do not let it silently no-op`,
                );
            }
            writeFileSync(p, text.replace(from, to));
        }
        return pathToFileURL(join(d, 'content', 'index.js')).href;
    };

    try
    {
        const { contentBundle: cleanBundle } = await import(copyContent('clean', []));
        const clean = G.validateContent(cleanBundle);
        if (!clean.ok)
        {
            bthrow('unplanted copied content is invalid: ' + JSON.stringify(clean.errors));
        }
        console.log('  CLEAN  unplanted copied content imports and validates\n');
        // M1 — the dropped comma (Marina's parse edge): dies UPSTREAM of every
        // validator, and must still name the file.
        try
        {
            await import(
                copyContent('m1', [[
                    'mapconfig.js',
                    '// src/content/mapconfig.js — per-act map-generation knobs (SPEC §6)',
                    'const planted = { floors: 12\n  columns: 7 };\n// src/content/mapconfig.js — per-act map-generation knobs (SPEC §6)',
                ]])
            );
            report(
                false,
                'M1',
                'dropped comma in mapconfig.js',
                'import succeeded — a syntax error loaded clean',
            );
        }
        catch (e)
        {
            const where = `${e.message}\n${e.stack || ''}`;
            report(
                where.includes('mapconfig.js'),
                'M1',
                'dropped comma in mapconfig.js — SyntaxError must name the file',
                (e.message || '').split('\n')[0]
                    + (where.includes('mapconfig.js') ? ' (file named)' : ' (FILE NOT NAMED)'),
            );
        }
        // M2 — the original #43 defect, reinstated in today's vocabulary:
        // floors moved down while a fixed anchor stays absolute.
        {
            const { contentBundle: mb } = await import(copyContent('m2', [
                ['generated/mapActShape.js', '"floors":12,', '"floors":8,'],
                [
                    'generated/mapActShape.js',
                    '{"at":"fraction","of":0.64,"type":"treasure"}',
                    '{"at":"floor","index":9,"type":"treasure"}',
                ],
            ]));
            const r = G.validateContent(mb);
            const hit = (r.errors || []).map((e) => `${e.path}: ${e.msg}`).find((m) =>
                m.includes('floorRules.fixed') && m.includes('outside')
            );
            report(
                !r.ok && !!hit,
                'M2',
                'floors 12→8 while a fixed anchor names floor 9 (the treasure-vanishes coupling)',
                hit || 'validated clean',
            );
        }
        // M3 — the sfx audible-fallback contract: 'default' typo'd away.
        {
            const { contentBundle: mb } = await import(
                copyContent('m3', [['generated/sfxRecipes.js', '"default":', '"defualt":']])
            );
            const r = G.validateContent(mb);
            const hit = (r.errors || []).map((e) => `${e.path}: ${e.msg}`).find((m) =>
                m.includes("Missing 'default' recipe")
            );
            report(
                !r.ok && !!hit,
                'M3',
                "sfx 'default' recipe typo'd to 'defualt'",
                hit || 'validated clean',
            );
        }
        // M4 — a dangling id planted into a real encounter (the compiled form of games/ashenspire/content/wealdEncounters.json).
        {
            const { contentBundle: mb } = await import(
                copyContent('m4', [[
                    'generated/wealdEncounters.js',
                    '"wanderingSoldier"',
                    '"wanderingSoldat"',
                ]])
            );
            const r = G.validateContent(mb);
            const hit = (r.errors || []).map((e) => `${e.path}: ${e.msg}`).find((m) =>
                m.includes('wanderingSoldat')
            );
            report(
                !r.ok && !!hit,
                'M4',
                "encounter enemy id typo'd to 'wanderingSoldat' — must be named in the message",
                hit || 'validated clean',
            );
        }
        // M5 — a short row appended to a real CSV (the dropped comma, table form).
        {
            const d = join(tmp, 'm5-src');
            cpSync(SRC, d, { recursive: true });
            const csv = readdirSortedSync(d).find((f) => f.endsWith('.csv'));
            writeFileSync(
                join(d, csv),
                readFileSync(join(d, csv), 'utf8').replace(/\n*$/, '\nx\n'),
            );
            let msg = null;
            try
            {
                compileDir(d, join(tmp, 'm5-out'), { write: false });
            }
            catch (e)
            {
                if (e instanceof BuildError)
                {
                    msg = e.message;
                }
                else
                {
                    throw e;
                }
            }
            report(
                !!msg && msg.includes(csv) && msg.includes('row'),
                'M5',
                `short row appended to real ${csv} — file and row named`,
                msg || 'compiled clean',
            );
        }
        // M6 — a real sprite moved to the wrong folder.
        {
            const a = manifestAssetsTree(join(tmp, 'm6-assets'));
            mkdirSync(join(a, 'bg'), { recursive: true });
            renameSync(
                join(a, 'sprites', 'enemy_wanderingSoldier.webp'),
                join(a, 'bg', 'enemy_wanderingSoldier.webp'),
            );
            const r = sweepAssets(a, b);
            const hit = r.errors.find((m) =>
                m.includes('WRONG FOLDER') && m.includes('enemy_wanderingSoldier.webp')
            );
            report(
                !!hit,
                'M6',
                'real sprite enemy_wanderingSoldier.webp moved to assets/bg',
                hit || `sweep clean (${r.errors.length} errors)`,
            );
        }
        // M7 — an orphan sprite planted beside the real ones.
        {
            const a = manifestAssetsTree(join(tmp, 'm7-assets'));
            writeFileSync(join(a, 'sprites', 'enemy_wanderingSoldat.webp'), 'x');
            const r = sweepAssets(a, b);
            const hit = r.errors.find((m) =>
                m.includes('NAMES NO ENEMY') && m.includes('wanderingSoldat')
            );
            report(
                !!hit,
                'M7',
                'orphan sprite enemy_wanderingSoldat.webp planted in assets/sprites',
                hit || `sweep clean (${r.errors.length} errors)`,
            );
        }

        printBoundary();
        if (bad)
        {
            console.error(
                `\ncontent-build --mutate: ${bad} case(s) MISSED. The corpus does not kill what it claims to.`,
            );
            process.exit(1);
        }
        console.log(
            '\ncontent-build --mutate: OK — 7 reinstatements of real defects, 7 caught, each by name.',
        );
    }
    finally
    {
        rmSync(tmp, { recursive: true, force: true });
    }
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

if (LOCAL_DEPLOY && (CHECK || SELFTEST || MUTATE))
{
    fail(`${DEPLOY_CONFIG.localDeployFlag} cannot run with --check, --selftest or --mutate`);
}
else if (LOCAL_DEPLOY)
{
    const wrote = WriteLocalGenerated(ROOT, DEPLOY_CONFIG);
    console.log(
        wrote
            ? `content-build: local deploy modules written to ${DEPLOY_CONFIG.localGeneratedDir}`
            : 'content-build: no local deploy manifest, nothing written',
    );
}
else if (SELFTEST)
{
    await selftest();
}
else if (MUTATE)
{
    await mutate();
}
else if (ROOTS.overlay)
{
    // No lock, base cards, vocab, sweeps or second pass: the overlay builds into its own folders.
    RunOverlayCompile(() => compileDir(SRC, OUT, { write: true }));
}
else
{
    // Writing takes the shared lock on the generated trees (tools/lib/build-lock.mjs).
    if (!CHECK)
    {
        await holdForCli(ROOT, 'content-build');
    }
    const { compileBaseCards, BASE_CARD_OUTPUT } = await import('./base-cards.mjs');
    const baseCards = compileBaseCards();
    const basePath = join(ROOT, BASE_CARD_OUTPUT);
    if (CHECK && (!existsSync(basePath) || readFileSync(basePath, 'utf8') !== baseCards))
    {
        fail('Stale base card pack; run node tools/base-cards.mjs');
    }
    if (!CHECK)
    {
        writeFileSync(basePath, baseCards);
    }
    const { compileBrowserMechanics } = await import('./mechanics-browser.mjs');
    compileBrowserMechanics({ check: CHECK });
    const { CompileRuleVocab } = await import('./rule-vocab.mjs');
    const { CompileDebugConfig } = await import('./debug-config.mjs');
    const { SyncActiveCatalog } = await import('./active-catalog.mjs');
    try
    {
        CompileRuleVocab({ check: CHECK, root: process.env[RULE_VOCAB_ROOT_ENV] || ROOT });
        CompileDebugConfig({ check: CHECK, root: process.env[RULE_VOCAB_ROOT_ENV] || ROOT });
        SyncActiveCatalog({ root: ROOT, check: CHECK });
    }
    catch (e)
    {
        fail(e.message);
    }
    let r;
    try
    {
        r = compileDir(SRC, OUT, { write: !CHECK });
    }
    catch (e)
    {
        if (e instanceof BuildError)
        {
            fail(e.message);
        }
        throw e;
    }
    // The stray-source sweep runs on EVERY plain build and --check — the person
    // it protects runs exactly this command after saving a spreadsheet (m5/S2).
    const stray = sweepStraySources(
        join(ROOT, 'content'),
        SRC,
    );
    if (stray.length)
    {
        fail(`stray source file(s) the compile will never read:\n  ${stray.join('\n  ')}`);
    }
    const { SFX_RECIPES, SFX_FAMILY_IDS } = await import('../src/content/sfx.js');
    const sfxAuthority = sweepSfxAuthority(join(ROOT, 'src'), SFX_RECIPES, SFX_FAMILY_IDS);
    if (sfxAuthority.errors.length)
    {
        fail(`SFX caller/table authority defect(s):\n  ${sfxAuthority.errors.join('\n  ')}`);
    }
    if (CHECK && r.stale)
    {
        fail(`${r.stale} generated file(s) are out of date — run: node tools/content-build.mjs`);
    }
    if (CHECK && r.orphans.length)
    {
        fail(
            `orphaned generated file(s) with no source: ${
                r.orphans.join(', ')
            } — delete them or restore their source`,
        );
    }
    // ONE BUILD, CONSISTENT OUTPUT. The framework defaults resolve balance rows
    // through the balance.js imported at the top of this file, i.e. through the
    // generated modules as they stood BEFORE this pass wrote. When this pass
    // changed anything, run once more in a fresh process (its module cache reads
    // what was just written), so editing a balance*.json needs one build, not two.
    // The child inherits the lock token, so it does not wait on its parent.
    if (!CHECK && r.stale && !process.env.ASHEN_CONTENT_BUILD_REPASS)
    {
        const again = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
            cwd: ROOT,
            stdio: 'inherit',
            env: { ...process.env, ASHEN_CONTENT_BUILD_REPASS: '1' },
        });
        process.exit(again.status ?? 1);
    }
    console.log(CHECK ? 'content-build: generated files are current' : 'content-build: OK');
    console.log(
        `SFX_FAMILY_IDS [${SFX_FAMILY_IDS.join(', ')}] — sfx authority: ${
            sfxAuthority.literalIds + sfxAuthority.composedFamilies
        } caller id(s), ${Object.keys(SFX_RECIPES).length} recipe row(s), 0 defect(s)`,
    );
    for (const o of r.orphans)
    {
        console.log(
            `  ORPHANED src/content/generated/${o} — no source file produces it; it ships stale`,
        );
    }
    for (const res of r.results)
    {
        console.log(
            `  ${res.file.padEnd(16)} → src/content/generated/${res.name}.js  (${res.rows} rows)`,
        );
    }
}
