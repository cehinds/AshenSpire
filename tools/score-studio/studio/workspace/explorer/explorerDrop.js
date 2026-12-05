// What a dragged explorer row may be dropped on. Pure: it reads the same rule table the gallery
// tiles use (studio/tileDragDrop.json), so a card goes onto a deck and equipment onto a loadout.
import explorer from '../config/explorer.json' with { type: 'json' };
import dragConfig from '../../tileDragDrop.json' with { type: 'json' };

const { kinds } = explorer;

/** True when the row is a record Studio holds, which is what can be dragged. */
export function IsDraggable(file)
{
    return Boolean(file) && file.kind !== kinds.save && Boolean(dragConfig.rules[file.kind]);
}

/** The kind a dragged kind may be added to, or undefined. */
export function DropTargetKind(dragKind)
{
    return dragConfig.rules[dragKind]?.target;
}

/**
 * True when dropping the source on the target adds it: the source is a draggable record, the
 * target is a record of the kind its rule names, and the two are not the same row.
 */
export function CanAddTo(source, target)
{
    if (!IsDraggable(source) || !target || target.kind === kinds.save)
    {
        return false;
    }
    return target.kind === DropTargetKind(source.kind)
        && target.kind !== source.kind
        && target.path !== source.path;
}

/** The payload the add handler takes, or null when the drop is refused. */
export function AddPayload(source, target)
{
    if (!CanAddTo(source, target))
    {
        return null;
    }
    return {
        kind: source.kind,
        ids: [source.ref],
        targetKind: target.kind,
        targetId: target.ref,
    };
}
