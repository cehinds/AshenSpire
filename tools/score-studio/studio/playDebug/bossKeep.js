// Keep for boss phase edits: the changed fields are written into the boss's own file through the
// Game rules editor's store, which is Studio's normal way to save a content file.
import config from './playBoss.json' with { type: 'json' };
import { ContentEditorStore } from '../../contentEditor/contentEditor.js';
import { OpenGameRules } from '../gameRulesHost.js';
import { DefValues } from './liveEditState.js';

async function openStore()
{
    return (await ContentEditorStore()) ?? (await OpenGameRules(), ContentEditorStore());
}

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

// The boss's file names a phase's fields its own way, so a change is translated before it is written.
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
    const cardIds = change.value.map((move) => sheet.cardIdTemplate
        .replace(config.idToken, change.id)
        .replace(sheet.moveToken, move));
    return { path, value: cardIds };
}

/** Writes every changed boss field into its file and saves; resolves to how many were written. */
export async function KeepBossDefs()
{
    const changes = DefValues();
    if (changes.length === 0)
    {
        return 0;
    }
    const store = await openStore();
    if (!store)
    {
        return 0;
    }
    let written = 0;
    for (const change of changes)
    {
        const file = config.enemyFile.replace(config.idToken, change.id);
        const sheetChange = sheetChangeOf(change);
        await store.Load(file);
        if (setField(store.Root(file), sheetChange.path, sheetChange.value))
        {
            store.MarkChanged(file);
            written += 1;
        }
    }
    await store.SaveAll();
    return written;
}
