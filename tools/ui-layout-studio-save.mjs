// tools/ui-layout-studio-save.mjs — local repo read/validate/write helpers for Three-Way Synced UI Layout Studio.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { uiConfig } from '../src/config/generated/ui.js';
import { ValidateUiLayoutState } from '../src/model/uiLayoutApi.js';
import {
    FORM_FACTORS,
    HUD_LAYOUT_FORMAT,
    HUD_LAYOUT_TOKENS,
    validateHudLayoutFile,
} from './hud-layout-tokens.mjs';

const SCREENS_DIR = 'games/ashenspire/ui/screens';
const COMPONENTS_DIR = 'engine/ui/components';
const COMMANDS_PATH = 'engine/ui/commands.json';
const SCREEN_LAYOUTS_PATH = 'content/config/ui/presentation/screenLayouts.json';
const {
    hudLayoutDir: HUD_LAYOUT_DIR,
    hudLayoutSource: HUD_LAYOUT_SOURCE,
} = uiConfig.presentation.screenLayouts.behavior.runtime;

function readHudLayoutBundle(rootDir)
{
    const out = {};
    for (const bp of FORM_FACTORS)
    {
        const abs = resolve(rootDir, HUD_LAYOUT_DIR, `${bp}.json`);
        out[bp] = existsSync(abs)
            ? JSON.parse(readFileSync(abs, 'utf8'))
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
        if (!file.endsWith('.json'))
        {
            continue;
        }
        const id = file.slice(0, -5);
        out[id] = JSON.parse(readFileSync(resolve(abs, file), 'utf8'));
    }
    return out;
}

export function ReadUiLayoutBundle(rootDir)
{
    const screens = readJsonFolder(rootDir, SCREENS_DIR);
    const components = readJsonFolder(rootDir, COMPONENTS_DIR);
    const commandsDoc = existsSync(resolve(rootDir, COMMANDS_PATH))
        ? JSON.parse(readFileSync(resolve(rootDir, COMMANDS_PATH), 'utf8'))
        : { commands: {} };
    const screenLayouts = existsSync(resolve(rootDir, SCREEN_LAYOUTS_PATH))
        ? JSON.parse(readFileSync(resolve(rootDir, SCREEN_LAYOUTS_PATH), 'utf8'))
        : { positioning: { breakpoints: { desktop: {}, widescreen: {}, mobile: {}, tablet: {} } } };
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
        ? JSON.parse(readFileSync(resolve(rootDir, COMMANDS_PATH), 'utf8'))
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
        ok: errors.length === 0,
        errors,
        warnings: base.warnings,
    };
}

export function SaveUiLayoutBundle(rootDir, payload = {}, { rebuild = true } = {})
{
    const validation = ValidateUiLayoutPayload(rootDir, payload);
    if (!validation.ok)
    {
        throw new Error(`UI contract validation failed: ${validation.errors.join('; ')}`);
    }
    const written = [];
    if (payload.screenLayouts)
    {
        writeFileSync(
            resolve(rootDir, SCREEN_LAYOUTS_PATH),
            `${JSON.stringify(payload.screenLayouts, null, 2)}\n`,
            'utf8',
        );
        written.push(SCREEN_LAYOUTS_PATH);
    }
    for (const [bp, doc] of Object.entries(payload.hudLayout || {}))
    {
        if (!FORM_FACTORS.includes(bp) || !doc || typeof doc !== 'object')
        {
            continue;
        }
        const rel = `${HUD_LAYOUT_DIR}/${bp}.json`;
        writeFileSync(resolve(rootDir, rel), `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
        written.push(rel);
    }
    for (const [id, screenDoc] of Object.entries(payload.screens || {}))
    {
        const cleanId = id.replace(/[^A-Za-z0-9_.-]/g, '');
        if (!cleanId)
        {
            continue;
        }
        const rel = `${SCREENS_DIR}/${cleanId}.json`;
        writeFileSync(resolve(rootDir, rel), `${JSON.stringify(screenDoc, null, 2)}\n`, 'utf8');
        written.push(rel);
    }
    for (const [id, compDoc] of Object.entries(payload.components || {}))
    {
        const cleanId = id.replace(/[^A-Za-z0-9_.-]/g, '');
        if (!cleanId)
        {
            continue;
        }
        const rel = `${COMPONENTS_DIR}/${cleanId}.json`;
        writeFileSync(resolve(rootDir, rel), `${JSON.stringify(compDoc, null, 2)}\n`, 'utf8');
        written.push(rel);
    }

    const rebuilt = [];
    const errors = [];
    if (rebuild)
    {
        for (const args of [['tools/ui-validate.mjs'], ['tools/config-build.mjs'], ['tools/hud-layout-css.mjs']])
        {
            const run = spawnSync(process.execPath, [resolve(rootDir, args[0]), ...args.slice(1)], {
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
                    message: (run.stderr || run.stdout || `Exit ${run.status}`).trim().slice(0, 500),
                });
            }
        }
    }
    return { written, rebuilt, errors, validation };
}
