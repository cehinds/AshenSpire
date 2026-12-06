// The tile shortcuts the item and card menus list (Ctrl+D, Del, Ctrl+Shift+C) run on whatever the
// Inspector shows, through the same tile actions as the menu entries.
import gallery from '../config/galleryConfig.js';
import handlerConfig from '../../tileActionHandlers.json' with { type: 'json' };
import { RunTileAction } from '../../kit/tileActions.js';
import { GalleryKind } from '../../../workingContext.js';
import {
    InspectedCard,
    InspectedItem,
    InspectedKind,
    InspectedRecord,
} from '../inspector/inspectorState.js';
import { NavigationActions } from '../nav/navActions.js';
import nav from '../config/nav.json' with { type: 'json' };

const { actions } = handlerConfig;
const NOT_DONE = false;
const DONE = true;

function inspectedTarget()
{
    if (InspectedKind() === GalleryKind.Items)
    {
        const entry = InspectedItem();
        return entry && {
            kind: gallery.kinds.item,
            id: entry.key,
        };
    }
    const card = InspectedCard();
    return card && {
        kind: gallery.kinds.card,
        id: card.id,
    };
}

function runOnInspected(actionName)
{
    const target = inspectedTarget();
    if (!target)
    {
        return NOT_DONE;
    }
    RunTileAction(actionName, {
        ...target,
        ids: [target.id],
        tile: null,
    });
    return DONE;
}

/** Duplicates what the Inspector shows; false when it shows nothing. */
export function DuplicateInspected()
{
    return runOnInspected(actions.duplicate);
}

/** Deletes what the Inspector shows (the action asks first); false when nothing is shown. */
export function DeleteInspected()
{
    return runOnInspected(actions.delete);
}

// A record of a kind other than card or equipment is what the Inspector shows when it has one.
function navigateInspected(actionName)
{
    const target = InspectedRecord() ?? inspectedTarget();
    if (!target)
    {
        return NOT_DONE;
    }
    NavigationActions[actionName]({
        ...target,
        tile: null,
    });
    return DONE;
}

/** Selects what the Inspector shows and opens its JSON in the Code view (F12). */
export function GoToJsonInspected()
{
    return navigateInspected(nav.actions.goToJson);
}

/** Shows what the Inspector shows as editable JSON in a popup (Alt+F12). */
export function PeekJsonInspected()
{
    return navigateInspected(nav.actions.peekJson);
}

/** Lists what refers to what the Inspector shows (Shift+F12). */
export function FindReferencesInspected()
{
    return navigateInspected(nav.actions.findReferences);
}

/** Copies the JSON of what the Inspector shows; false when nothing is shown. */
export function CopyInspectedJson()
{
    return runOnInspected(actions.copyJson);
}
