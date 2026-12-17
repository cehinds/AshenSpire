// tools/ui-layout-studio-save.mjs — local repo read/validate/write helpers for Three-Way Synced UI Layout Studio.
import {
    existsSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { GuardedWritePath } from './lib/writeGuard.mjs';
import {
    EXT_KEYS,
    GetPathConfig,
    GetRebuildCommands,
    GetRepoFolder,
    GetRepoPath,
    JoinRepoPath,
    PATH_MESSAGES,
    PATH_TOKENS,
    PathHasExtension,
    REBUILD_DOMAIN_KEYS,
    REPO_FOLDER_KEYS,
    REPO_PATH_KEYS,
} from '../src/model/pathRegistry.js';
import { uiConfig } from '../src/config/generated/ui.js';
import { ValidateUiLayoutState } from '../src/model/uiLayoutApi.js';
import {
    FORM_FACTORS,
    HUD_LAYOUT_FORMAT,
    HUD_LAYOUT_TOKENS,
    validateHudLayoutFile,
} from './hud-layout-tokens.mjs';

const {
    encoding: FILE_ENCODING,
    numbers: PATH_NUMS,
    flags: PATH_FLAGS,
    extensions: PATH_EXTS,
    patterns: PATH_PATTERNS,
} = GetPathConfig();
const SAFE_FILE_ID_RE = new RegExp(
    PATH_PATTERNS.safeFileId,
    PATH_TOKENS.regexGlobalFlag,
);
const SCREENS_DIR = GetRepoFolder(REPO_FOLDER_KEYS.uiScreensDir);
const COMPONENTS_DIR = GetRepoFolder(REPO_FOLDER_KEYS.uiComponentsDir);
const COMMANDS_PATH = GetRepoPath(REPO_PATH_KEYS.uiCommands);
const SCREEN_LAYOUTS_PATH = GetRepoPath(REPO_PATH_KEYS.uiScreenLayouts);
const REBUILD_STEPS = GetRebuildCommands(REBUILD_DOMAIN_KEYS.uiLayout);
const {
    hudLayoutDir: HUD_LAYOUT_DIR,
    hudLayoutSource: HUD_LAYOUT_SOURCE,
} = uiConfig.presentation.screenLayouts.behavior.runtime;

function readHudLayoutBundle(rootDir)
{
    const out = {};
    for (const bp of FORM_FACTORS)
    {
        const abs = resolve(rootDir, HUD_LAYOUT_DIR, `${bp}${PATH_EXTS.json}`);
        out[bp] = existsSync(abs)
            ? JSON.parse(readFileSync(abs, FILE_ENCODING))
            : {
                format: HUD_LAYOUT_FORMAT,
                formFactor: bp,
                source: HUD_LAYOUT_SOURCE,
                tokens: {},
            };
    }
    return out;
}

function hudTokenMetadata()
{
    return HUD_LAYOUT_TOKENS.map(token => ({
        name: token.name,
        type: token.type,
        default: token.default,
        allowNone: Boolean(token.allowNone),
        values: Array.isArray(token.values)
            ? [...token.values]
            : null,
    }));
}

function readJsonFolder(rootDir, relFolder)
{
    const abs = resolve(rootDir, relFolder);
    const out = {};
    if (!existsSync(abs))
    {
        return out;
    }
    for (const file of readdirSync(abs).sort())
    {
        if (!PathHasExtension(file, EXT_KEYS.json))
        {
            continue;
        }
        const id = file.slice(PATH_NUMS.zero, PATH_NUMS.jsonExtSlice);
        out[id] = JSON.parse(readFileSync(resolve(abs, file), FILE_ENCODING));
    }
    return out;
}

export function ReadUiLayoutBundle(rootDir)
{
    const screens = readJsonFolder(rootDir, SCREENS_DIR);
    const components = readJsonFolder(rootDir, COMPONENTS_DIR);
    const commandsDoc = existsSync(resolve(rootDir, COMMANDS_PATH))
        ? JSON.parse(readFileSync(resolve(rootDir, COMMANDS_PATH), FILE_ENCODING))
        : { commands: {} };
    const screenLayouts = existsSync(resolve(rootDir, SCREEN_LAYOUTS_PATH))
        ? JSON.parse(readFileSync(resolve(rootDir, SCREEN_LAYOUTS_PATH), FILE_ENCODING))
        : {
            positioning: {
                breakpoints: Object.fromEntries(
                    FORM_FACTORS.map(bp => [bp, {}]),
                ),
            },
        };
    const hudLayout = readHudLayoutBundle(rootDir);
    const validation = ValidateUiLayoutPayload(rootDir, {
        screens,
        components,
        screenLayouts,
        hudLayout,
    });
    return {
        screens,
        components,
        commands: commandsDoc.commands || {},
        screenLayouts,
        hudLayout,
        hudLayoutFormat: HUD_LAYOUT_FORMAT,
        hudTokenDefs: hudTokenMetadata(),
        validation,
    };
}

export function ValidateUiLayoutPayload(rootDir, payload = {})
{
    const commandsDoc = existsSync(resolve(rootDir, COMMANDS_PATH))
        ? JSON.parse(readFileSync(resolve(rootDir, COMMANDS_PATH), FILE_ENCODING))
        : { commands: {} };
    const base = ValidateUiLayoutState({
        screens: payload.screens || {},
        components: payload.components || {},
        screenLayouts: payload.screenLayouts || {},
        commands: commandsDoc.commands || {},
    });
    const errors = [...base.errors];
    for (const [bp, doc] of Object.entries(payload.hudLayout || {}))
    {
        if (!FORM_FACTORS.includes(bp))
        {
            errors.push(`hudLayout.${bp}: unknown formFactor`);
            continue;
        }
        for (const msg of validateHudLayoutFile(doc, bp))
        {
            errors.push(`hudLayout.${bp}: ${msg}`);
        }
    }
    return {
        ok: errors.length === PATH_NUMS.zero,
        errors,
        warnings: base.warnings,
    };
}

export function SaveUiLayoutBundle(
    rootDir,
    payload = {},
    { rebuild = PATH_FLAGS.yes } = {},
)
{
    const validation = ValidateUiLayoutPayload(rootDir, payload);
    if (!validation.ok)
    {
        const detail = validation.errors.join(PATH_TOKENS.semicolonSpaced);
        throw new Error(
            PATH_MESSAGES.uiContractValidationFailed.replace(
                PATH_MESSAGES.detailPlaceholder,
                detail,
            ),
        );
    }
    const written = [];
    const pathOf = GuardedWritePath(rootDir);
    if (payload.screenLayouts)
    {
        writeFileSync(
            pathOf(SCREEN_LAYOUTS_PATH),
            `${JSON.stringify(payload.screenLayouts, null, PATH_NUMS.jsonIndent)}\n`,
            FILE_ENCODING,
        );
        written.push(SCREEN_LAYOUTS_PATH);
    }
    for (const [bp, doc] of Object.entries(payload.hudLayout || {}))
    {
        if (!FORM_FACTORS.includes(bp) || !doc || typeof doc !== 'object')
        {
            continue;
        }
        const rel = `${HUD_LAYOUT_DIR}/${bp}${PATH_EXTS.json}`;
        writeFileSync(
            pathOf(rel),
            `${JSON.stringify(doc, null, PATH_NUMS.jsonIndent)}\n`,
            FILE_ENCODING,
        );
        written.push(rel);
    }
    for (const [id, screenDoc] of Object.entries(payload.screens || {}))
    {
        const cleanId = id.replace(SAFE_FILE_ID_RE, PATH_TOKENS.empty);
        if (!cleanId)
        {
            continue;
        }
        const rel = JoinRepoPath(REPO_FOLDER_KEYS.uiScreensDir, cleanId, EXT_KEYS.json);
        writeFileSync(
            pathOf(rel),
            `${JSON.stringify(screenDoc, null, PATH_NUMS.jsonIndent)}\n`,
            FILE_ENCODING,
        );
        written.push(rel);
    }
    for (const [id, compDoc] of Object.entries(payload.components || {}))
    {
        const cleanId = id.replace(SAFE_FILE_ID_RE, PATH_TOKENS.empty);
        if (!cleanId)
        {
            continue;
        }
        const rel = JoinRepoPath(REPO_FOLDER_KEYS.uiComponentsDir, cleanId, EXT_KEYS.json);
        writeFileSync(
            pathOf(rel),
            `${JSON.stringify(compDoc, null, PATH_NUMS.jsonIndent)}\n`,
            FILE_ENCODING,
        );
        written.push(rel);
    }

    const rebuilt = [];
    const errors = [];
    if (rebuild)
    {
        for (const args of REBUILD_STEPS)
        {
            const cmdArgs = [resolve(rootDir, args[PATH_NUMS.zero]), ...args.slice(PATH_NUMS.one)];
            const run = spawnSync(process.execPath, cmdArgs, {
                cwd: rootDir,
                encoding: FILE_ENCODING,
            });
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
                    message: rawMsg.trim().slice(PATH_NUMS.zero, PATH_NUMS.errorPreviewChars),
                });
            }
        }
    }
    return {
        written,
        rebuilt,
        errors,
        validation,
    };
}
