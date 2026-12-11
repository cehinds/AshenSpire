// Changes or removes the footer mark of the card category a face shows, in the same Card
// categories file the Game rules section edits. A mark that comes from a tag, not the category,
// is not handled here.
import { OpenFileRoot } from './contentRoot.js';
import config from './markChange.json' with { type: 'json' };

function categoryRow(file, element)
{
    const cardType = element.closest(config.faceSelector)?.dataset[config.cardTypeKey];
    return file.root()[config.typesKey]?.find((row) => row[config.idKey] === cardType) ?? null;
}

/** True when the category this face shows names this mark as its own. */
export async function CategoryOwnsMark(element, markId)
{
    const file = await OpenFileRoot(config.file, config.rootPath, config.section);
    const row = categoryRow(file, element);
    const own = row?.[config.flagsKey]?.[config.sigilFlag] ?? row?.[config.idKey];
    return Boolean(row) && own === markId;
}

/** Sets the category's footer mark to `sigil` (the no-mark value removes it); true when set. */
export async function SetCategoryMark(element, sigil)
{
    const file = await OpenFileRoot(config.file, config.rootPath, config.section);
    const row = categoryRow(file, element);
    if (!row)
    {
        return false;
    }
    row[config.flagsKey] ??= {};
    row[config.flagsKey][config.sigilFlag] = sigil;
    file.changed();
    return true;
}

/** The value that hides the mark. */
export const NoMark = config.noSigil;
