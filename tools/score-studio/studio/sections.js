// Collapsible sections from sections.json: each remembers whether it is open, and
// Collapse or Expand sections folds or opens them all. Wire() adds those listeners.
import sectionTable from './sections.json' with { type: 'json' };
import { Toast } from './toast.js';
import { StudioText } from '../studioText.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from './studioEnv.js';

const CLICK_EVENT = 'click';
const TOGGLE_EVENT = 'toggle';

function storedSections()
{
    return ReadStoredJson(sectionTable.storage, {});
}

// Folds or opens every section on every tab, and remembers it, including weight groups drawn later.
function setAllSectionsOpen(open)
{
    const stored = storedSections();
    document.querySelectorAll(sectionTable.sectionSelector).forEach(section =>
    {
        section.open = open;
        stored[section.dataset.section] = open;
    });
    WriteStoredJson(sectionTable.storage, stored);
    const toastKey = open
        ? sectionTable.expandedToastKey
        : sectionTable.collapsedToastKey;
    Toast(StudioText(toastKey));
}

/** Restores a section's stored open state and stores each toggle; header controls do not toggle. */
export function RememberSection(section)
{
    const name = section.dataset.section;
    const stored = storedSections();
    if (Object.hasOwn(stored, name))
    {
        section.open = stored[name] === true;
    }
    section.addEventListener(TOGGLE_EVENT, () =>
    {
        const current = storedSections();
        current[name] = section.open;
        WriteStoredJson(sectionTable.storage, current);
    });
}

/** Remembers every section on the page and wires Collapse and Expand sections. */
export function Wire()
{
    document.querySelectorAll(sectionTable.sectionSelector).forEach(RememberSection);
    const collapse = document.getElementById(sectionTable.collapseButtonId);
    collapse.addEventListener(CLICK_EVENT, () => setAllSectionsOpen(false));
    const expand = document.getElementById(sectionTable.expandButtonId);
    expand.addEventListener(CLICK_EVENT, () => setAllSectionsOpen(true));
}
