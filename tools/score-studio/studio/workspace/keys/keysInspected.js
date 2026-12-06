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

const { actions } = handlerConfig;
const NOT_DONE = false;
const DONE = true;

function inspectedTarget()
{
    const record = InspectedRecord();
    if (record)
    {
        return {
            kind: record.kind,
            id: record.id,
        };
    }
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

/** Copies the JSON of what the Inspector shows; false when nothing is shown. */
export function CopyInspectedJson()
{
    return runOnInspected(actions.copyJson);
}
