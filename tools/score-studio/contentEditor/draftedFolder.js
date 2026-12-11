// The files of a folder that exist only as workspace drafts (a new class sheet, say), so a section
// lists them beside the files the game already has.
import joinConfig from './joinConfig.json' with { type: 'json' };

const FOLDER_SEPARATOR = joinConfig.folderSeparator;

/** The file names directly in `folder` among the drafted paths. */
export function DraftedNamesIn(drafts, folder)
{
    const start = `${folder}${FOLDER_SEPARATOR}`;
    return drafts.Paths()
        .filter((path) => path.startsWith(start))
        .map((path) => path.slice(start.length))
        .filter((name) => name && !name.includes(FOLDER_SEPARATOR));
}

/** A folder listing with the drafted names added once each. */
export function WithDraftedNames(
    listed,
    drafts,
    folder,
)
{
    return [...new Set([
        ...listed,
        ...DraftedNamesIn(
            drafts,
            folder,
        ),
    ])];
}
