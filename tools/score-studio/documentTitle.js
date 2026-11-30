// The browser tab title: the build version, then the open project's name when the header shows one.
import { StudioText } from './studioText.js';

const TITLE_KEY = 'menus.topbar.documentTitle';
const TITLE_PROJECT_KEY = 'menus.topbar.documentTitleProject';

function titleFor(version, project)
{
    return project
        ? StudioText(TITLE_PROJECT_KEY, { version, project })
        : StudioText(TITLE_KEY, { version });
}

/** Keeps document.title current with the page version and the header's project name. */
export function WatchDocumentTitle({ labelId, version })
{
    const label = document.getElementById(labelId);
    const update = () => document.title = titleFor(version, label?.textContent.trim() ?? '');
    if (label)
    {
        new MutationObserver(update).observe(
            label,
            { childList: true, characterData: true, subtree: true },
        );
    }
    update();
}
