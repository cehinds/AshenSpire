// tools/systems-text-check.mjs — static guard verifying that:
// 1. Every `SystemsText('...')` key and Studio config text-key reference resolves to a
//    non-empty string in `tools/score-studio/studioText/systemsStudio.json`.
// 2. Zero Dynamic Systems Studio JS files pass hardcoded string literals to `Toast(...)`.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEXT_JSON_PATH = 'tools/score-studio/studioText/systemsStudio.json';
const SYSTEMS_CFG_PATH = 'tools/score-studio/studio/kit/systemsStudio.json';
const UIL_CFG_PATH = 'tools/score-studio/studio/uiLayoutStudio.json';

const STUDIO_FILES = Object.freeze([
    'tools/score-studio/studio/attributesStudio.js',
    'tools/score-studio/studio/rewardsStudio.js',
    'tools/score-studio/studio/progressionStudio.js',
    'tools/score-studio/studio/uiLayoutStudio.js',
    'tools/score-studio/studio/kit/systemsChrome.js',
    'tools/score-studio/studio/kit/systemsStore.js',
    'tools/score-studio/studio/kit/systemsDraft.js',
]);

const SYSTEMS_TEXT_CALL_RE = /\bSystemsText\s*\(\s*'([^']+)'/g;
const LITERAL_KEY_PROP_RE = /\b(?:labelKey|titleKey|restoredToastKey)\s*:\s*'([^']+)'/g;
const HARDCODED_TOAST_RE = /\bToast\s*\(\s*['"`]/;

function readJson(relPath)
{
    return JSON.parse(readFileSync(resolve(ROOT, relPath), 'utf8'));
}

function resolveKey(catalog, dottedPath)
{
    let cursor = catalog;
    for (const part of String(dottedPath || '').split('.'))
    {
        if (!cursor || typeof cursor !== 'object' || !Object.hasOwn(cursor, part))
        {
            return null;
        }
        cursor = cursor[part];
    }
    return cursor;
}

function collectConfigTextKeys(configObj, out, origin)
{
    if (!configObj || typeof configObj !== 'object')
    {
        return;
    }
    if (Array.isArray(configObj))
    {
        for (const item of configObj)
        {
            collectConfigTextKeys(item, out, origin);
        }
        return;
    }
    for (const [key, val] of Object.entries(configObj))
    {
        if (
            (key === 'labelKey' || key === 'titleKey' || key === 'restoredToastKey')
            && typeof val === 'string'
        )
        {
            out.push({ origin, key: val });
        }
        else if (key === 'encounterColumns' && Array.isArray(val))
        {
            for (const colKey of val)
            {
                if (typeof colKey === 'string')
                {
                    out.push({ origin, key: colKey });
                }
            }
        }
        else if (val && typeof val === 'object')
        {
            collectConfigTextKeys(val, out, origin);
        }
    }
}

/** Runs the Dynamic Systems Studio text-key and hardcoded-toast guard. */
export function CheckSystemsTextGuard()
{
    const catalog = readJson(TEXT_JSON_PATH);
    const systemsCfg = readJson(SYSTEMS_CFG_PATH);
    const uilCfg = readJson(UIL_CFG_PATH);
    const errors = [];
    const checkedRefs = [];

    collectConfigTextKeys(systemsCfg, checkedRefs, SYSTEMS_CFG_PATH);
    collectConfigTextKeys(uilCfg, checkedRefs, UIL_CFG_PATH);

    for (const relPath of STUDIO_FILES)
    {
        const content = readFileSync(resolve(ROOT, relPath), 'utf8');
        const lines = content.split(/\r?\n/);

        for (let idx = 0; idx < lines.length; idx += 1)
        {
            if (HARDCODED_TOAST_RE.test(lines[idx]))
            {
                errors.push(
                    `${relPath}:${idx + 1}: hardcoded Toast(...) literal — use SystemsText(...)`,
                );
            }
        }

        for (const regex of [SYSTEMS_TEXT_CALL_RE, LITERAL_KEY_PROP_RE])
        {
            regex.lastIndex = 0;
            let match = regex.exec(content);
            while (match)
            {
                checkedRefs.push({ origin: relPath, key: match[1] });
                match = regex.exec(content);
            }
        }
    }

    for (const { origin, key } of checkedRefs)
    {
        const resolved = resolveKey(catalog, key);
        if (typeof resolved !== 'string' || !resolved.trim())
        {
            errors.push(`${origin}: missing or empty SystemsText key '${key}'`);
        }
    }

    return {
        ok: errors.length === 0,
        checkedCount: checkedRefs.length,
        errors,
    };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url)))
{
    const result = CheckSystemsTextGuard();
    if (!result.ok)
    {
        console.error('systems-text-check: FAILED');
        for (const err of result.errors)
        {
            console.error(`  - ${err}`);
        }
        process.exit(1);
    }
    console.log(
        `systems-text-check: OK (${result.checkedCount} keys verified, 0 hardcoded Toasts)`,
    );
}
