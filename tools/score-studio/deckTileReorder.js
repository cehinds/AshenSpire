// Drag a custom deck tile to reorder it, or press Alt+Up or Alt+Down on it.
// The order is the customDecks order, so it is saved with the decks.
import reorderTable from './deckTileReorder.json' with { type: 'json' };

const { classes } = reorderTable;
const DomEvent = Object.freeze({
    dragstart: 'dragstart',
    dragend: 'dragend',
    dragover: 'dragover',
    dragleave: 'dragleave',
    drop: 'drop',
    keydown: 'keydown',
});
const HALF = 2;
const DropEffect = Object.freeze({ move: 'move' });

/** Which side of a tile the pointer is on: after = lower half (down) or right half (across). */
export function DropsAfter(event, row, axis = reorderTable.axes.vertical)
{
    const box = row.getBoundingClientRect();
    return axis === reorderTable.axes.horizontal
        ? event.clientX > box.left + box.width / HALF
        : event.clientY > box.top + box.height / HALF;
}

/** Marks the tile the dragged one would land before or after. */
export function MarkDropPlacement(documentRef, row, after)
{
    clearMarks(documentRef);
    row.classList.add(
        after
            ? classes.after
            : classes.before,
    );
}

/** Clears every before and after mark. */
export function ClearDropMarks(documentRef)
{
    clearMarks(documentRef);
}

const lower = (event, row) => DropsAfter(event, row);

function clearMarks(documentRef)
{
    for (const mark of Object.values(classes))
    {
        for (const node of documentRef.querySelectorAll(`.${mark}`))
        {
            node.classList.remove(mark);
        }
    }
}

/**
 * Reordering for one deck list. ctx: document, nextDeckId(deckId) (the custom deck after it),
 * move(deckId, beforeId) and shift(deckId, step).
 */
export function CreateDeckReorder(ctx)
{
    let draggedId = null;
    const markOver = (row, event) =>
    {
        clearMarks(ctx.document);
        row.classList.add(
            lower(event, row)
                ? classes.after
                : classes.before,
        );
    };
    const overTarget = (row, deckId, event) =>
    {
        if (!draggedId || draggedId === deckId)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = DropEffect.move;
        markOver(row, event);
    };
    const dropOn = (row, deckId, event) =>
    {
        if (!draggedId || draggedId === deckId)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const beforeId = lower(event, row)
            ? ctx.nextDeckId(deckId)
            : deckId;
        const movingId = draggedId;
        draggedId = null;
        clearMarks(ctx.document);
        ctx.move(movingId, beforeId);
    };
    return {
        /** Makes a custom deck's row draggable and a drop target for other custom decks. */
        wire(row, deckId)
        {
            row.draggable = true;
            row.addEventListener(DomEvent.dragstart, (event) =>
            {
                draggedId = deckId;
                event.dataTransfer.effectAllowed = DropEffect.move;
                event.dataTransfer.setData(reorderTable.dragType, deckId);
            });
            row.addEventListener(DomEvent.dragend, () =>
            {
                draggedId = null;
                clearMarks(ctx.document);
            });
            row.addEventListener(DomEvent.dragover, event => overTarget(row, deckId, event));
            row.addEventListener(DomEvent.drop, event => dropOn(row, deckId, event));
            row.addEventListener(DomEvent.keydown, (event) =>
            {
                const known = Object.hasOwn(reorderTable.keySteps, event.key);
                if (!event.altKey || !known)
                {
                    return;
                }
                event.preventDefault();
                ctx.shift(deckId, reorderTable.keySteps[event.key]);
            });
        },
    };
}
