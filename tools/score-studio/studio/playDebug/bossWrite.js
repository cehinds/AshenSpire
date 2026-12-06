// Writing boss phase edits into the boss's own file: where the file keeps them, and what the save
// said. Pure of the Studio store, which is passed in.
import config from './playBoss.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';

const MISSING_TEXT = 'workspaceHosted.live.keep.missingField';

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

/** Writes the changes into their files through `store` and saves; { written, problems }. */
export async function WriteBossDefs(store, changes)
{
    let written = 0;
    const missing = [];
    for (const change of changes)
    {
        const file = config.enemyFile.replace(config.idToken, change.id);
        const sheetChange = sheetChangeOf(change);
        await store.Load(file);
        if (setField(store.Root(file), sheetChange.path, sheetChange.value))
        {
            store.MarkChanged(file);
            written += 1;
            continue;
        }
        missing.push(StudioText(MISSING_TEXT, { id: change.id, path: change.path }));
    }
    const { refused, rebuildErrors } = await store.SaveAll();
    return {
        written,
        problems: [...missing, ...refused, ...rebuildErrors],
    };
}
