// The draft status: the words the Studio's draft pill shows (saved, unsaved changes). It follows
// the same dirty state as the title's star: a project that differs from its saved copy reads as
// unsaved even when the pill, which compares with the repo, still says saved.
import { StudioUi } from '../studioState.js';

const UNSAVED_KEY = 'menus.draftStatus.unsaved';
const DIRTY_CLASS = 'is-dirty';

/** options.pillId: the draft pill's element id. */
export function Create({ document, options, text })
{
    return () =>
    {
        const pill = document.getElementById(options.pillId);
        const hasUnsaved = Boolean(StudioUi.projectUi?.HasUnsaved());
        const isPillDirty = Boolean(pill?.classList.contains(DIRTY_CLASS));
        return hasUnsaved && !isPillDirty
            ? text(UNSAVED_KEY)
            : pill?.textContent;
    };
}
