// The names the four card sections take while equipment is the one inspected (Item basics,
// Traits, Score override, Score breakdown): one place for the label, the menus and the toasts.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { InspectedKind } from './inspectorState.js';
import { GalleryKind } from '../../../workingContext.js';

const { sectionTitles } = inspector.item;
const SECTION_TEXT = 'workspaceInspector.item.sections';

/** The item's name for a section id, or null for a section an item does not have. */
export function ItemSectionTitle(sectionId)
{
    const key = sectionTitles[sectionId];
    return key
        ? StudioText(`${SECTION_TEXT}.${key}`)
        : null;
}

/** The item name of a section while equipment is inspected; null for a card (or no section). */
export function InspectedItemSectionTitle(sectionId)
{
    return InspectedKind() === GalleryKind.Items
        ? ItemSectionTitle(sectionId)
        : null;
}
