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
import { GuardedWritePath } from './lib/writeGuard.mjs';
import {
    GetFolderGroup,
    GetPathBundleMap,
    GetPathConfig,
    GetPathGroup,
    GetRebuildCommands,
    GetRepoFolder,
    PATH_BUNDLE_KEYS,
    PATH_GROUP_KEYS,
    PATH_MESSAGES,
    PATH_TOKENS,
    REBUILD_DOMAIN_KEYS,
    REPO_FOLDER_KEYS,
} from '../src/model/pathRegistry.js';
import { TemplateFile as templateConfig } from './score-studio/studio/triggerRuleTemplateFile.js';
import { contentBundle } from '../src/content/index.js';
import {
    AttributeSaveProblems,
    ProblemSummary,
} from './score-studio/studio/attributeSaveProblems.js';
import {
    AttributesSlug,
    ReadAttributesDocument,
} from './score-studio/studio/attributeTransfer.js';
import {
    ParseKeyedPath,
    ReadKeyedFileText,
    WriteKeyedFileText,
} from './lib/gameSettings.mjs';
import {
    DEFAULT_5_TO_4_MIGRATION,
    PlanAttributeMigration,
} from '../src/model/attributeMigration.js';

const ROOT_DEFAULT = resolve(dirname(fileURLToPath(import.meta.url)), PATH_TOKENS.parentDir);
const PATH_CFG = GetPathConfig();
const {
    encoding: FILE_ENCODING,
    numbers: PATH_NUMS,
    flags: PATH_FLAGS,
    extensions: PATH_EXTS,
    prefixes: PATH_PREFIXES,
    patterns: PATH_PATTERNS,
    cliFlags: CLI_FLAGS,
} = PATH_CFG;

const JSON_INDENT = PATH_NUMS.jsonIndent;
const MESSAGE = Object.fromEntries(Object.keys(PATH_MESSAGES).map(name => [name, name]));

function JsonFileText(value)
{
    return JSON.stringify(value, null, JSON_INDENT) + PATH_TOKENS.newline;
}

const ERROR_PREVIEW_CHARS = PATH_NUMS.migrationErrorPreviewChars;
const JSON_EXT = PATH_EXTS.json;
const IGNORED_PREFIX = PATH_PREFIXES.ignoredFile;
const BACKUP_ID_PREFIX = PATH_PREFIXES.backupIdPrefix;
const BACKUP_DIR_REL = GetRepoFolder(REPO_FOLDER_KEYS.migrationBackupsDir);
const PRESETS_DIR_REL = GetRepoFolder(REPO_FOLDER_KEYS.attributePresetsDir);
const STATIC_MIGRATION_PATHS = GetPathGroup(PATH_GROUP_KEYS.migrationStaticFiles);
const DYNAMIC_FOLDERS = GetFolderGroup(PATH_GROUP_KEYS.migrationDynamicFolders);
const REBUILD_STEPS = GetRebuildCommands(REBUILD_DOMAIN_KEYS.attributeMigration);
const BUNDLE_PATHS = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeStudio);
const FEATURE_SWITCH_PATHS = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeFeatureSwitches);
const FEATURE_SWITCH_FIELD = PATH_CFG.featureSwitchField;
const SAFE_BACKUP_ID_RE = new RegExp(
    PATH_PATTERNS.safeBackupId,
    PATH_TOKENS.regexGlobalFlag,
);

const TEMPLATE_FILE = templateConfig.file;
const TEMPLATE_KEY = templateConfig.payloadKey;
const TEMPLATE_LIST_KEY = templateConfig.listKey;
const TEMPLATE_TEXT_FIELDS = templateConfig.entryFields;

function isTemplateList(value)
{
    const list = value?.[TEMPLATE_LIST_KEY];
    return Array.isArray(list)
        && list.every(entry => TEMPLATE_TEXT_FIELDS.every(
            field => typeof entry?.[field] === typeof field,
        ));
}

/** Read all attribute-bearing files in the workspace into a repo-relative text map. */
export function ReadMigrationFileSet(rootDir = ROOT_DEFAULT)
{
    const filesMap = {};
    for (const relPath of STATIC_MIGRATION_PATHS)
    {
        const text = ReadKeyedFileText(rootDir, relPath);
        if (text !== null)
        {
            filesMap[relPath] = text;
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
            if (!name.endsWith(JSON_EXT) || name.startsWith(IGNORED_PREFIX))
            {
                continue;
            }
            const relPath = `${folderRel}${PATH_PREFIXES.pathSlash}${name}`;
            filesMap[relPath] = readFileSync(resolve(folderAbs, name), FILE_ENCODING);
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
        const scriptAbs = resolve(rootDir, args[PATH_NUMS.zero]);
        if (!existsSync(scriptAbs))
        {
            continue;
        }
        const cmdArgs = [scriptAbs, ...args.slice(PATH_NUMS.one)];
        const run = spawnSync(
            process.execPath,
            cmdArgs,
            {
                cwd: rootDir,
                encoding: FILE_ENCODING,
            },
        );
        const stepName = args.join(PATH_TOKENS.space);
        if (run.status === PATH_NUMS.zero)
        {
            rebuilt.push(stepName);
        }
        else
        {
            const rawMsg = run.stderr || run.stdout || `Exit ${run.status}`;
            errors.push({
                step: stepName,
                message: rawMsg.trim().slice(PATH_NUMS.zero, ERROR_PREVIEW_CHARS),
            });
        }
    }
    return { rebuilt, errors };
}

/** Compute an itemized preview diff without mutating any files on disk. */
export function PreviewAttributeMigration(
    rootDir = ROOT_DEFAULT,
    plan = DEFAULT_5_TO_4_MIGRATION,
)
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
    { rebuild = PATH_FLAGS.yes } = {},
)
{
    const filesMap = ReadMigrationFileSet(rootDir);
    const result = PlanAttributeMigration(filesMap, plan);
    const backupId = `${BACKUP_ID_PREFIX}${Date.now()}`;
    const backupDir = resolve(rootDir, BACKUP_DIR_REL);
    mkdirSync(backupDir, { recursive: PATH_FLAGS.yes });
    const backupEntries = result.changes.map(
        change => [change.path, filesMap[change.path]],
    );
    const backupPayload = {
        id: backupId,
        createdAt: new Date().toISOString(),
        files: Object.fromEntries(backupEntries),
    };
    const backupPath = GuardedWritePath(rootDir)(
        resolve(backupDir, `${backupId}${JSON_EXT}`),
    );
    writeFileSync(
        backupPath,
        JsonFileText(backupPayload),
        FILE_ENCODING,
    );

    for (const change of result.changes)
    {
        mkdirSync(dirname(resolve(rootDir, ParseKeyedPath(change.path).file)), {
            recursive: PATH_FLAGS.yes,
        });
        WriteKeyedFileText(rootDir, change.path, change.nextText);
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
export function RestoreAttributeMigrationBackup(
    rootDir = ROOT_DEFAULT,
    backupId,
    { rebuild = PATH_FLAGS.yes } = {},
)
{
    const cleanId = String(backupId || PATH_TOKENS.empty).replace(
        SAFE_BACKUP_ID_RE,
        PATH_TOKENS.empty,
    );
    if (!cleanId)
    {
        throw new Error(PATH_MESSAGES.missingBackupId);
    }
    const backupPath = resolve(rootDir, BACKUP_DIR_REL, `${cleanId}${JSON_EXT}`);
    if (!existsSync(backupPath))
    {
        throw new Error(
            PATH_MESSAGES.backupNotFound.replace(PATH_MESSAGES.keyPlaceholder, cleanId),
        );
    }
    const payload = JSON.parse(readFileSync(backupPath, FILE_ENCODING));
    const restoredPaths = [];
    for (const [relPath, text] of Object.entries(payload.files || {}))
    {
        WriteKeyedFileText(rootDir, relPath, text);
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

function readJsonAt(rootDir, relPath)
{
    return JSON.parse(readFileSync(resolve(rootDir, relPath), FILE_ENCODING));
}

function featureSwitchMessage(name, key)
{
    return PATH_MESSAGES[name].replace(PATH_MESSAGES.keyPlaceholder, key);
}

function detailMessage(name, detail, key = PATH_TOKENS.empty)
{
    return PATH_MESSAGES[name]
        .replace(PATH_MESSAGES.detailPlaceholder, detail)
        .replace(PATH_MESSAGES.keyPlaceholder, key);
}

// A table that fails its own rules is refused whole, before any file is touched.
function checkSaveProblems(rootDir, payload)
{
    if (payload.derivedStatRules === undefined)
    {
        return;
    }
    const problems = AttributeSaveProblems({
        derivedStatRules: payload.derivedStatRules,
        attributes: payload.attributes ?? readJsonAt(rootDir, BUNDLE_PATHS.attributes),
        content: contentBundle,
    });
    if (problems.length > PATH_NUMS.zero)
    {
        throw new Error(detailMessage(MESSAGE.saveRejected, ProblemSummary(problems)));
    }
}

function presetPath(rootDir, slug)
{
    return resolve(rootDir, PRESETS_DIR_REL, slug + JSON_EXT);
}

function presetFileRel(fileName)
{
    return `${PRESETS_DIR_REL}${PATH_PREFIXES.pathSlash}${fileName}`;
}

function presetNameOf(rootDir, fileName)
{
    const slug = fileName.slice(PATH_NUMS.zero, -JSON_EXT.length);
    const saved = readJsonAt(rootDir, presetFileRel(fileName));
    return {
        slug,
        name: saved.name || slug,
    };
}

// A preset that will not read is reported and left out, so one bad file cannot hide the rest.
function readPresetEntries(rootDir, fileNames)
{
    const presets = [];
    const skipped = [];
    fileNames.forEach(fileName =>
    {
        try
        {
            presets.push(presetNameOf(rootDir, fileName));
        }
        catch (error)
        {
            skipped.push({
                file: fileName,
                message: error.message,
            });
        }
    });
    return {
        presets,
        skipped,
    };
}

/** The saved attribute sets, by name. */
export function ListAttributePresets(rootDir = ROOT_DEFAULT)
{
    const folder = resolve(rootDir, PRESETS_DIR_REL);
    if (!existsSync(folder))
    {
        return {
            presets: [],
            skipped: [],
        };
    }
    const found = readPresetEntries(
        rootDir,
        readdirSync(folder).filter(fileName => fileName.endsWith(JSON_EXT)),
    );
    found.presets.sort((first, second) => first.name.localeCompare(second.name));
    return found;
}

function checkedDocument(value)
{
    const read = ReadAttributesDocument(value);
    if (read.problem)
    {
        throw new Error(detailMessage(MESSAGE.badPreset, read.detail, read.problem));
    }
    return read.data;
}

/** One saved attribute set as the document the Studio loads. */
export function ReadAttributePreset(rootDir = ROOT_DEFAULT, slug = PATH_TOKENS.empty)
{
    const known = AttributesSlug(slug) === slug && existsSync(presetPath(rootDir, slug));
    if (!known)
    {
        throw new Error(detailMessage(MESSAGE.presetNotFound, PATH_TOKENS.empty, String(slug)));
    }
    const saved = readJsonAt(rootDir, presetFileRel(slug + JSON_EXT));
    return { document: { ...saved, ...checkedDocument(saved) } };
}

/** Writes an attribute set under its name; the document is checked first. */
export function SaveAttributePreset(
    rootDir = ROOT_DEFAULT,
    { name, document, overwrite = PATH_FLAGS.no } = {},
)
{
    const data = checkedDocument(document);
    const slug = AttributesSlug(name);
    if (existsSync(presetPath(rootDir, slug)) && overwrite !== PATH_FLAGS.yes)
    {
        throw new Error(detailMessage(MESSAGE.presetExists, PATH_TOKENS.empty, slug));
    }
    const folder = resolve(rootDir, PRESETS_DIR_REL);
    mkdirSync(folder, { recursive: PATH_FLAGS.yes });
    const saved = { name: String(name).trim(), ...document, ...data };
    writeFileSync(
        GuardedWritePath(rootDir)(presetPath(rootDir, slug)),
        JsonFileText(saved),
        FILE_ENCODING,
    );
    return {
        slug,
        written: [presetFileRel(slug + JSON_EXT)],
    };
}

/** The reply for a save or migration: not ok when its rebuild failed, with the files it wrote. */
export function RebuildReply(report)
{
    const failed = report.errors?.[PATH_NUMS.zero];
    if (!failed)
    {
        return { ok: PATH_FLAGS.yes, ...report };
    }
    return {
        ok: PATH_FLAGS.no,
        error: detailMessage(MESSAGE.rebuildFailed, failed.message, failed.step),
        ...report,
    };
}

// The switches the Studio may write are the registry's list; anything else is refused whole.
function checkFeatureSwitches(switches)
{
    for (const [featureId, value] of Object.entries(switches ?? {}))
    {
        if (!Object.hasOwn(FEATURE_SWITCH_PATHS, featureId))
        {
            throw new Error(featureSwitchMessage(MESSAGE.unknownFeatureSwitch, featureId));
        }
        if (typeof value !== typeof PATH_FLAGS.yes)
        {
            throw new Error(featureSwitchMessage(MESSAGE.badFeatureSwitch, featureId));
        }
    }
}

function readFeatureSwitches(rootDir)
{
    return Object.fromEntries(Object.entries(FEATURE_SWITCH_PATHS).map(([featureId, relPath]) => [
        featureId,
        readJsonAt(rootDir, relPath)[FEATURE_SWITCH_FIELD] === PATH_FLAGS.yes,
    ]));
}

// Writes only the switch field, and only for a feature file whose switch actually changes.
function featureSwitchWrites(rootDir, switches)
{
    return Object.entries(switches ?? {}).flatMap(([featureId, value]) =>
    {
        const relPath = FEATURE_SWITCH_PATHS[featureId];
        const current = readJsonAt(rootDir, relPath);
        return current[FEATURE_SWITCH_FIELD] === value
            ? []
            : [[relPath, {
                ...current,
                [FEATURE_SWITCH_FIELD]: value,
            }]];
    });
}

/** Read the full Attribute Studio configuration bundle from disk. */
export function ReadAttributeStudioConfig(rootDir = ROOT_DEFAULT)
{
    const readJson = relPath => readJsonAt(rootDir, relPath);
    return {
        featureSwitches: readFeatureSwitches(rootDir),
        attributes: readJson(BUNDLE_PATHS.attributes),
        derivedStatRules: readJson(BUNDLE_PATHS.derivedStatRules),
        attributeRules: readJson(BUNDLE_PATHS.attributeRules),
        creationModes: readJson(BUNDLE_PATHS.creationModes),
        coreStats: readJson(BUNDLE_PATHS.coreStats),
        charactersDefaults: readJson(BUNDLE_PATHS.charactersDefaults),
    };
}

/** Save live Attribute Designer edits atomically and rebuild derived tables. */
export function SaveAttributeStudioConfig(
    rootDir = ROOT_DEFAULT,
    payload = {},
    { rebuild = PATH_FLAGS.yes } = {},
)
{
    const written = [];
    checkSaveProblems(rootDir, payload);
    checkFeatureSwitches(payload.featureSwitches);
    const pathOf = GuardedWritePath(rootDir);
    const writeJson = (relPath, data) =>
    {
        if (data === undefined)
        {
            return;
        }
        const serialized = JsonFileText(data);
        writeFileSync(
            pathOf(relPath),
            serialized,
            FILE_ENCODING,
        );
        written.push(relPath);
    };
    writeJson(BUNDLE_PATHS.attributes, payload.attributes);
    writeJson(BUNDLE_PATHS.derivedStatRules, payload.derivedStatRules);
    writeJson(BUNDLE_PATHS.attributeRules, payload.attributeRules);
    if (payload[TEMPLATE_KEY] !== undefined)
    {
        if (!isTemplateList(payload[TEMPLATE_KEY]))
        {
            throw new Error(TEMPLATE_KEY + templateConfig.badListMessage);
        }
        writeJson(TEMPLATE_FILE, payload[TEMPLATE_KEY]);
    }
    if (payload.coreStats)
    {
        writeJson(BUNDLE_PATHS.coreStats, payload.coreStats);
    }
    if (payload.charactersDefaults)
    {
        writeJson(BUNDLE_PATHS.charactersDefaults, payload.charactersDefaults);
    }
    featureSwitchWrites(rootDir, payload.featureSwitches).forEach(
        ([relPath, data]) => writeJson(relPath, data),
    );
    const onlyTemplates = written.every(relPath => relPath === TEMPLATE_FILE);
    const rebuildReport = rebuild && !onlyTemplates
        ? RebuildAfterAttributeChange(rootDir)
        : { rebuilt: [], errors: [] };
    return { written, ...rebuildReport };
}

const entryArg = process.argv[PATH_NUMS.one];
if (entryArg && resolve(entryArg) === fileURLToPath(import.meta.url))
{
    const apply = process.argv.includes(CLI_FLAGS.apply);
    const restoreIndex = process.argv.indexOf(CLI_FLAGS.restore);
    if (restoreIndex >= PATH_NUMS.zero && process.argv[restoreIndex + PATH_NUMS.one])
    {
        const out = RestoreAttributeMigrationBackup(
            ROOT_DEFAULT,
            process.argv[restoreIndex + PATH_NUMS.one],
        );
        console.log(JSON.stringify(out, null, JSON_INDENT));
    }
    else if (apply)
    {
        const out = ApplyAttributeMigration(ROOT_DEFAULT, DEFAULT_5_TO_4_MIGRATION);
        console.log(JSON.stringify(out, null, JSON_INDENT));
        if (out.errors.length > PATH_NUMS.zero)
        {
            process.exitCode = PATH_NUMS.one;
        }
    }
    else
    {
        const preview = PreviewAttributeMigration(ROOT_DEFAULT, DEFAULT_5_TO_4_MIGRATION);
        console.log(JSON.stringify(preview, null, JSON_INDENT));
    }
}
