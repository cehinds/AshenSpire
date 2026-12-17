// The player-facing name of a section: a card section's pane title, or a Studio-only section's
// own words.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { TitleOf } from '../panels/panelsContext.js';
import { GetPanels } from '../panels/panelsStore.js';

const STUDIO_NAME_PREFIX = 'workspaceInspector.studio.sections';

/** True for the sections only Studio has (Upgrades, Appearances, Art layers, ...). */
export function IsStudioSection(sectionId)
{
    return inspector.studioSections.order.includes(sectionId);
}

/** The name of the section, as its label and the toasts write it. */
export function SectionName(sectionId)
{
    return IsStudioSection(sectionId)
        ? StudioText(`${STUDIO_NAME_PREFIX}.${sectionId}`)
        : TitleOf(GetPanels(), sectionId);
}
