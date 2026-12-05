// The Undo entry of an item section's ⋮ menu. An item's sections share Studio's history, so it
// steps that back and, with nothing to step back, says so instead of staying silent.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { UndoLast } from '../../history.js';
import { state } from '../../studioState.js';
import { ItemSectionTitle } from './itemTitles.js';

const SECTION_UNDO_LABEL = 'workspaceInspector.section.undo';
const ITEM_UNDO_TEXT = 'workspaceInspector.item.undo';

/** The menu entry that undoes the last change; unavailable (with the reason) when none is left. */
export function ItemUndoEntry(sectionId)
{
    const steps = state.undoStack.length;
    return {
        icon: inspector.glyphs.undo,
        label: StudioText(SECTION_UNDO_LABEL),
        tip: StudioText(`${ITEM_UNDO_TEXT}.tip`, {
            name: ItemSectionTitle(sectionId),
            count: steps,
        }),
        unavailable: steps
            ? null
            : StudioText(`${ITEM_UNDO_TEXT}.nothing`),
        run: UndoLast,
    };
}
