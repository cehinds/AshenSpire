// The saved and the draft text of every open game file, as the content editor last reported them,
// and the swap that runs a render under the saved texts before putting the draft ones back.
import cardTextBoxSync from '../../cardTextBoxSync.json' with { type: 'json' };

const savedTexts = new Map();
const draftTexts = new Map();

function remember(event)
{
    const files = event?.detail?.files ?? [];
    files.forEach((file) =>
    {
        savedTexts.set(file.path, file.baseline);
        draftTexts.set(file.path, file.text);
    });
}

/** Starts following the content editor's reports; call once. */
export function FollowContentTexts(target)
{
    target?.addEventListener(cardTextBoxSync.syncEvent, remember);
}

/** The open game files' texts as last saved, by path. */
export function SavedTexts()
{
    return Object.fromEntries(savedTexts);
}

/** The open game files' texts with the draft's edits, by path. */
export function DraftTexts()
{
    return Object.fromEntries(draftTexts);
}

/** Runs `render` after `apply(snapshot)`, then `apply` of the draft texts, even if it throws. */
export function RunUnderTexts(snapshot, render, apply)
{
    try
    {
        apply(snapshot);
        return render();
    }
    finally
    {
        apply(DraftTexts());
    }
}
