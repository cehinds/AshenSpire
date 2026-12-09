// Drag and drop for the Solution Explorer's record rows. A card row dropped on a deck row (or on
// a deck tile in the gallery or the Deploy pane) is added through the tile kit's own handler.
import actions from '../config/explorerActions.json' with { type: 'json' };
import tileConfig from '../../kit/tileActions.json' with { type: 'json' };
import { RunTileAction } from '../../kit/tileActions.js';
import playActions from '../../playDebug/playActions.json' with { type: 'json' };
import { AddPayload, CanAddTo, IsDraggable } from './explorerDrop.js';
import { DomEvent } from '../../kit/dom.js';

const { drag } = actions;
const { attributes } = tileConfig;
const CAPTURE = true;
const NO_DRAG = null;
let dragged = NO_DRAG;

function clearMarks()
{
    document.querySelectorAll(`.${drag.dropClass}`)
        .forEach((node) => node.classList.remove(drag.dropClass));
}

function endDrag(row)
{
    row?.classList.remove(drag.draggingClass);
    clearMarks();
    dragged = NO_DRAG;
}

// A tile in the gallery or the Deploy pane, as the row-like target the drop rules take.
function tileTarget(tile)
{
    return {
        kind: tile.dataset[attributes.kind],
        ref: tile.dataset[attributes.id],
        label: tile.dataset[attributes.name],
    };
}

function addTo(target)
{
    const payload = AddPayload(dragged, target);
    if (!payload)
    {
        return;
    }
    RunTileAction(drag.addAction, payload);
}

function onTileDragOver(event)
{
    const tile = dragged && event.target.closest?.(attributes.kindSelector);
    if (!tile || !CanAddTo(dragged, tileTarget(tile)))
    {
        return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = drag.effect;
    clearMarks();
    tile.classList.add(drag.dropClass);
}

function onTileDrop(event)
{
    const tile = dragged && event.target.closest?.(attributes.kindSelector);
    if (!tile || !CanAddTo(dragged, tileTarget(tile)))
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    addTo(tileTarget(tile));
    endDrag(null);
}

/** Lets a dragged explorer row drop on the gallery's and the Deploy pane's list tiles. */
export function InstallExplorerTileDrops()
{
    document.addEventListener(DomEvent.DragOver, onTileDragOver, CAPTURE);
    document.addEventListener(DomEvent.Drop, onTileDrop, CAPTURE);
}

function onRowDragOver(event, row, file)
{
    if (!dragged || !CanAddTo(dragged, file))
    {
        return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = drag.effect;
    clearMarks();
    row.classList.add(drag.dropClass);
}

function onRowDrop(event, file)
{
    if (!dragged || !CanAddTo(dragged, file))
    {
        return;
    }
    event.preventDefault();
    addTo(file);
    endDrag(null);
}

/** Makes a record row draggable and a target for the rows it can be added to. */
export function WireRowDrag(row, file)
{
    row.addEventListener(DomEvent.DragOver, (event) => onRowDragOver(event, row, file));
    row.addEventListener(DomEvent.DragLeave, () => row.classList.remove(drag.dropClass));
    row.addEventListener(DomEvent.Drop, (event) => onRowDrop(event, file));
    if (!IsDraggable(file))
    {
        return;
    }
    row.draggable = true;
    // A card row can also be dropped into a running fight (Playtest's drop areas read this).
    if (playActions.drop.kinds[file.kind])
    {
        row.setAttribute(playActions.drop.payloadAttribute, JSON.stringify({
            kind: file.kind,
            id: file.ref,
        }));
    }
    row.addEventListener(DomEvent.DragStart, (event) =>
    {
        dragged = file;
        row.classList.add(drag.draggingClass);
        event.dataTransfer.effectAllowed = drag.effect;
        event.dataTransfer.setData(drag.payloadType, JSON.stringify({
            kind: file.kind,
            ids: [file.ref],
        }));
    });
    row.addEventListener(DomEvent.DragEnd, () => endDrag(row));
}
