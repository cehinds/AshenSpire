// A focused tile owns object shortcuts. Elsewhere they act on the Inspector selection.
import gallery from '../config/galleryConfig.js';
import handlerConfig from '../../tileActionHandlers.json' with { type: 'json' };
import { RunTileAction } from '../../kit/tileActions.js';
import { GalleryKind } from '../../../workingContext.js';
import { FindRecord } from '../kinds/kindRecords.js';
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
    const tile = globalThis.document?.activeElement;
    if (tile?.matches?.(gallery.selectors.workspaceTile))
    {
        const { tileKind: kind, tileId: id } = tile.dataset;
        return id ? { kind, id, tile } : null;
    }
    const record = InspectedRecord();
    if (record)
    {
        // The pointer outlives a delete or an undone create; a gone record is no target.
        return FindRecord(record.kind, record.id)
            ? {
                kind: record.kind,
                id: record.id,
            }
            : null;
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
        tile: target.tile ?? null,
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

function navigateInspected(actionName)
{
    const target = inspectedTarget();
    if (!target)
    {
        return NOT_DONE;
    }
    NavigationActions[actionName]({
        ...target,
        tile: target.tile ?? null,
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
