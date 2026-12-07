#!/usr/bin/env node
// tools/attribute-migrate.mjs — CLI & local Studio server backend for dynamic attribute authoring
// and safe retroactive migration with itemized diff preview, automatic backups, and rebuild.
import {
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
    DEFAULT_5_TO_4_MIGRATION,
    PlanAttributeMigration,
} from '../src/model/attributeMigration.js';

const ROOT_DEFAULT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BACKUP_DIR_REL = '.studio-projects/backups';

const STATIC_MIGRATION_PATHS = Object.freeze([
    'content/source/attributes.json',
    'content/source/attributeRules.json',
    'content/source/creationModes.json',
    'content/source/derivedStatRules.json',
    'content/source/balanceClassLevelBonus.json',
    'content/source/balanceSkill.json',
    'content/source/balanceLevelUp.json',
    'content/source/balanceProgression.json',
    'content/source/spellTraditions.json',
    'content/source/fixCoreMechanics.json',
    'content/source/act1Enemies.json',
    'content/source/act2Enemies.json',
    'content/source/act3Enemies.json',
    'content/source/equipmentRequirements.csv',
    'content/source/equipMods.csv',
    'content/source/weapons.csv',
    'content/source/outfits.csv',
    'content/source/equipmentTypes.json',
    'content/source/itemProperties.json',
    'content/source/itemUpgradeChanges.csv',
    'content/source/scoring.json',
    'games/ashenspire/packs/core/stats.json',
    'games/ashenspire/packs/core/characters.json',
    'games/ashenspire/packs/core/gear.json',
    'games/ashenspire/packs/core/cards.json',
    'games/ashenspire/packs/core/enemyCards.json',
    'games/ashenspire/packs/core/enemyRelics.json',
    'games/ashenspire/templates.json',
    'engine/modules/cards/defaults.json',
    'engine/modules/characters/defaults.json',
    'engine/modules/gear/defaults.json',
]);

const DYNAMIC_FOLDERS = Object.freeze([
    'content/source/cards',
    'games/ashenspire/packs/core/characters',
    'games/ashenspire/packs/core/enemies',
]);

const REBUILD_STEPS = Object.freeze([
    ['tools/content-build.mjs'],
    ['tools/character-sheets.mjs', '--write'],
    ['tools/game-config.mjs', 'build'],
    ['tools/derived-tables.mjs'],
    ['tools/combat-power-report.mjs'],
    ['tools/level-lists.mjs'],
]);

/** Read all attribute-bearing files in the workspace into a repo-relative text map. */
export function ReadMigrationFileSet(rootDir = ROOT_DEFAULT)
{
    const filesMap = {};
    for (const relPath of STATIC_MIGRATION_PATHS)
    {
        const fullPath = resolve(rootDir, relPath);
        if (existsSync(fullPath))
        {
            filesMap[relPath] = readFileSync(fullPath, 'utf8');
        }
    }
    for (const folderRel of DYNAMIC_FOLDERS)
    {
        const folderAbs = resolve(rootDir, folderRel);
        if (!existsSync(folderAbs))
        {
            continue;
        }
        for (const name of readdirSync(folderAbs).sort())
        {
            if (!name.endsWith('.json') || name.startsWith('_'))
            {
                continue;
            }
            const relPath = `${folderRel}/${name}`;
            filesMap[relPath] = readFileSync(resolve(folderAbs, name), 'utf8');
        }
    }
    return filesMap;
}

/** Run rebuild scripts after saving attribute definitions or applying a migration. */
export function RebuildAfterAttributeChange(rootDir = ROOT_DEFAULT)
{
    const rebuilt = [];
    const errors = [];
    for (const args of REBUILD_STEPS)
    {
        const scriptAbs = resolve(rootDir, args[0]);
        if (!existsSync(scriptAbs))
        {
            continue;
        }
        const run = spawnSync(process.execPath, [scriptAbs, ...args.slice(1)], {
            cwd: rootDir,
            encoding: 'utf8',
        });
        if (run.status === 0)
        {
            rebuilt.push(args.join(' '));
        }
        else
        {
            errors.push({
                step: args.join(' '),
                message: (run.stderr || run.stdout || `Exit ${run.status}`).trim().slice(0, 600),
            });
        }
    }
    return { rebuilt, errors };
}

/** Compute an itemized preview diff without mutating any files on disk. */
export function PreviewAttributeMigration(rootDir = ROOT_DEFAULT, plan = DEFAULT_5_TO_4_MIGRATION)
{
    const filesMap = ReadMigrationFileSet(rootDir);
    const result = PlanAttributeMigration(filesMap, plan);
    return {
        targetAttributes: result.targetAttributes,
        retiredIds: result.retiredIds,
        summary: result.summary,
        danglingLegacy: result.danglingLegacy,
        changes: result.changes.map(({ nextText: _omitted, ...meta }) => meta),
    };
}

/** Apply a planned migration atomically with an automatic rollback backup. */
export function ApplyAttributeMigration(
    rootDir = ROOT_DEFAULT,
    plan = DEFAULT_5_TO_4_MIGRATION,
    { rebuild = true } = {},
)
{
    const filesMap = ReadMigrationFileSet(rootDir);
    const result = PlanAttributeMigration(filesMap, plan);
    const backupId = `attr-migration-${Date.now()}`;
    const backupDir = resolve(rootDir, BACKUP_DIR_REL);
    mkdirSync(backupDir, { recursive: true });
    const backupPayload = {
        id: backupId,
        createdAt: new Date().toISOString(),
        files: Object.fromEntries(result.changes.map(change => [change.path, filesMap[change.path]])),
    };
    const backupPath = resolve(backupDir, `${backupId}.json`);
    writeFileSync(backupPath, `${JSON.stringify(backupPayload, null, 2)}\n`, 'utf8');

    for (const change of result.changes)
    {
        const target = resolve(rootDir, change.path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, change.nextText, 'utf8');
    }

    const rebuildReport = rebuild
        ? RebuildAfterAttributeChange(rootDir)
        : { rebuilt: [], errors: [] };

    return {
        backupId,
        summary: result.summary,
        danglingLegacy: result.danglingLegacy,
        changes: result.changes.map(({ nextText: _omitted, ...meta }) => meta),
        ...rebuildReport,
    };
}

/** Restore a previous attribute migration backup by id. */
export function RestoreAttributeMigrationBackup(rootDir = ROOT_DEFAULT, backupId, { rebuild = true } = {})
{
    const cleanId = String(backupId || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!cleanId)
    {
        throw new Error('Missing backupId');
    }
    const backupPath = resolve(rootDir, BACKUP_DIR_REL, `${cleanId}.json`);
    if (!existsSync(backupPath))
    {
        throw new Error(`Backup '${cleanId}' not found`);
    }
    const payload = JSON.parse(readFileSync(backupPath, 'utf8'));
    const restoredPaths = [];
    for (const [relPath, text] of Object.entries(payload.files || {}))
    {
        writeFileSync(resolve(rootDir, relPath), text, 'utf8');
        restoredPaths.push(relPath);
    }
    const rebuildReport = rebuild
        ? RebuildAfterAttributeChange(rootDir)
        : { rebuilt: [], errors: [] };
    return {
        backupId: cleanId,
        restoredCount: restoredPaths.length,
        restoredPaths,
        ...rebuildReport,
    };
}

/** Read the full Attribute Studio configuration bundle from disk. */
export function ReadAttributeStudioConfig(rootDir = ROOT_DEFAULT)
{
    const readJson = relPath => JSON.parse(readFileSync(resolve(rootDir, relPath), 'utf8'));
    return {
        attributes: readJson('content/source/attributes.json'),
        derivedStatRules: readJson('content/source/derivedStatRules.json'),
        attributeRules: readJson('content/source/attributeRules.json'),
        creationModes: readJson('content/source/creationModes.json'),
        coreStats: readJson('games/ashenspire/packs/core/stats.json'),
        charactersDefaults: readJson('engine/modules/characters/defaults.json'),
    };
}

/** Save live Attribute Designer edits atomically and rebuild derived tables. */
export function SaveAttributeStudioConfig(rootDir = ROOT_DEFAULT, payload = {}, { rebuild = true } = {})
{
    const written = [];
    const writeJson = (relPath, data) =>
    {
        if (data === undefined)
        {
            return;
        }
        writeFileSync(resolve(rootDir, relPath), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
        written.push(relPath);
    };
    writeJson('content/source/attributes.json', payload.attributes);
    writeJson('content/source/derivedStatRules.json', payload.derivedStatRules);
    writeJson('content/source/attributeRules.json', payload.attributeRules);
    if (payload.coreStats)
    {
        writeJson('games/ashenspire/packs/core/stats.json', payload.coreStats);
    }
    if (payload.charactersDefaults)
    {
        writeJson('engine/modules/characters/defaults.json', payload.charactersDefaults);
    }
    const rebuildReport = rebuild
        ? RebuildAfterAttributeChange(rootDir)
        : { rebuilt: [], errors: [] };
    return { written, ...rebuildReport };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    const apply = process.argv.includes('--apply');
    const restoreIndex = process.argv.indexOf('--restore');
    if (restoreIndex >= 0 && process.argv[restoreIndex + 1])
    {
        const out = RestoreAttributeMigrationBackup(ROOT_DEFAULT, process.argv[restoreIndex + 1]);
        console.log(JSON.stringify(out, null, 2));
    }
    else if (apply)
    {
        const out = ApplyAttributeMigration(ROOT_DEFAULT, DEFAULT_5_TO_4_MIGRATION);
        console.log(JSON.stringify(out, null, 2));
        if (out.errors.length > 0)
        {
            process.exitCode = 1;
        }
    }
    else
    {
        const preview = PreviewAttributeMigration(ROOT_DEFAULT, DEFAULT_5_TO_4_MIGRATION);
        console.log(JSON.stringify(preview, null, 2));
    }
}
