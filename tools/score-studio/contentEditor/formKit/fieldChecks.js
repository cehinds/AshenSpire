// Named entry checks a section lists in config (`fieldChecks`); each returns { path, message }[].
// A section runs them on every entry when it loads and on the edited entry after each change.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { CHECK_OWNER_PREFIX } from './fieldProblems.js';

const checks = new Map();
const loaders = new Map();

function missingCheck(name, kit)
{
    const message = KitText(
        kit,
        'unknownCheck',
        { name },
    );
    return [{
        path: '',
        message,
    }];
}

// `check(entryValue, context)` returns problems; context is { kit, entryKey, sectionId,
// section, sections, store }. `load(context)` opens the files a check reads before it runs.
export function RegisterFieldCheck(name, check, load = null)
{
    checks.set(name, check);
    if (load)
    {
        loaders.set(name, load);
    }
}

// Opens the files a section's checks read, so they can run on the loaded entries.
export async function LoadFieldChecks(names, context)
{
    const loads = (names || []).map((name) => loaders.get(name)).filter(Boolean);
    await Promise.all(loads.map((load) => load(context)));
}

// The kit's own sentence `key` from contentEditorUi.json, with {words} filled in.
export function KitText(
    kit,
    key,
    words = {},
)
{
    return FillTemplate(kit.text[key], words);
}

// Runs a section's configured checks on one entry; each reports under its own owner.
export function RunFieldChecks({ names, entryValue, scope, context })
{
    for (const name of names || [])
    {
        const check = checks.get(name);
        const problems = check
            ? check(entryValue, context)
            : missingCheck(name, context.kit);
        scope.Report(`${CHECK_OWNER_PREFIX}${name}`, problems);
    }
}
