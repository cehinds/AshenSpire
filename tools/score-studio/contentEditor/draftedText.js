// A drafted file is read over the game's file as it is now, so a key or column the game gained
// after the draft was saved shows its game value instead of an empty form. The overlay does the same.
import { MergedDraftText } from '../../../src/model/draftMerge.js';
import { MergedCsvDraftText } from './draftedCsv.js';
import { IsCsvPath } from './fileCodecs.js';
import config from './keyedPath.json' with { type: 'json' };

const JSON_SUFFIX = '.json';

function fileOf(path)
{
    return String(path).split(config.separator)[0];
}

/** The draft text of `path` laid over the game's text; any other kind of file is left as is. */
export function MergedFileText(
    path,
    text,
    base,
    current,
)
{
    if (IsCsvPath(fileOf(path)))
    {
        return MergedCsvDraftText(text, current);
    }
    if (!fileOf(path).endsWith(JSON_SUFFIX))
    {
        return text;
    }
    return MergedDraftText(
        text,
        base,
        current,
        config.jsonIndent,
    );
}

/**
 * The drafted text of `path` merged over the game's text. `drafts` is { Read, Base };
 * `readGame()` gives the game's text and may fail for a file the game does not have yet.
 */
export async function ReadDraftedText(
    drafts,
    path,
    readGame,
)
{
    const current = await readGame().catch(() => null);
    return MergedFileText(
        path,
        drafts.Read(path),
        drafts.Base?.(path),
        current,
    );
}
