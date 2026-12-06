// Writing boss phase edits into the boss's own file: where the file keeps them, and what the save
// said. Pure of the Studio store, which is passed in.
import config from './playBoss.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';

const MISSING_TEXT = 'workspaceHosted.live.keep.missingField';
const INVALID_TEXT = 'workspaceHosted.live.keep.invalidSheet';
const PROBLEM_JOIN = ' ';

function setField(root, path, value)
{
    const parts = path.split(config.pathSeparator);
    const last = parts.pop();
    const holder = parts.reduce((node, part) => node?.[part], root);
    if (holder && Object.hasOwn(holder, last))
    {
        holder[last] = structuredClone(value);
        return true;
    }
    return false;
}

// The boss's file names a phase's fields its own way, so a change is translated before it is
// written.
function sheetChangeOf(change)
{
    const { sheet } = config;
    const parts = change.path.split(config.pathSeparator);
    const field = parts.pop();
    const sheetField = sheet.fieldNames[field] ?? field;
    const path = [sheet.prefix, ...parts, sheetField].join(config.pathSeparator);
    if (!(field in sheet.fieldNames))
    {
        return { path, value: change.value };
    }
    const cardIds = change.value.map((move) =>
        sheet.cardIdTemplate
            .replace(config.idToken, change.id)
            .replace(sheet.moveToken, move)
    );
    return { path, value: cardIds };
}

// Applies every change to a copy of its file; { copies: Map(file -> copy), applied, missing }.
async function stageChanges(store, changes)
{
    const copies = new Map();
    const applied = [];
    const missing = [];
    for (const change of changes)
    {
        const file = config.enemyFile.replace(config.idToken, change.id);
        await store.Load(file);
        if (!copies.has(file))
        {
            copies.set(file, structuredClone(store.Root(file)));
        }
        const sheetChange = sheetChangeOf(change);
        if (setField(copies.get(file), sheetChange.path, sheetChange.value))
        {
            applied.push({ file, sheetChange });
            continue;
        }
        missing.push(StudioText(MISSING_TEXT, { id: change.id, path: change.path }));
    }
    return { copies, applied, missing };
}

// What the owner's sheet check says about each edited copy, worded for the person.
async function sheetProblems(store, copies)
{
    const problems = [];
    for (const [file, copy] of copies)
    {
        const found = await store.api.ValidateFile(file, JSON.stringify(copy));
        if (found.length > 0)
        {
            problems.push(StudioText(INVALID_TEXT, { file, problems: found.join(PROBLEM_JOIN) }));
        }
    }
    return problems;
}

/**
 * Writes the changes into their files through `store` and saves; { written, problems }. Each
 * edited file is checked first, and nothing is touched unless every one passes.
 */
export async function WriteBossDefs(store, changes)
{
    const { copies, applied, missing } = await stageChanges(store, changes);
    const invalid = await sheetProblems(store, copies);
    if (missing.length > 0 || invalid.length > 0)
    {
        return { written: 0, problems: [...missing, ...invalid] };
    }
    applied.forEach(({ file, sheetChange }) =>
    {
        setField(store.Root(file), sheetChange.path, sheetChange.value);
        store.MarkChanged(file);
    });
    const { refused, rebuildErrors } = await store.SaveAll();
    return {
        written: applied.length,
        problems: [...refused, ...rebuildErrors],
    };
}
