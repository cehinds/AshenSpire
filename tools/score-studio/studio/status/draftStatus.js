// The draft status: the words the Studio's draft pill shows (saved, unsaved changes). It follows
// the same dirty state as the title's star: a project that differs from its saved copy reads as
// unsaved even when the pill, which compares with the repo, still says saved.
import table from './statusItems.json' with { type: 'json' };
import { StudioUi } from '../studioState.js';

const settings = table.draft;

/** options.pillId: the draft pill's element id. */
export function Create({ document, options, text })
{
    return () =>
    {
        const pill = document.getElementById(options.pillId);
        const hasUnsaved = Boolean(StudioUi.projectUi?.HasUnsaved());
        // A separate project can be saved while its content differs from the game's files.
        const session = StudioUi.projectSession;
        if (session && !session.IsDefault())
        {
            return hasUnsaved
                ? text(settings.unsavedKey)
                : settings.saved;
        }
        const isPillDirty = Boolean(pill?.classList.contains(settings.dirtyClass));
        return hasUnsaved && !isPillDirty
            ? text(settings.unsavedKey)
            : pill?.textContent;
    };
}
