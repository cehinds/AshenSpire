// Drag and drop for gallery tiles, wired once on the document. A tile dropped on another of its
// kind reorders (a blue bar shows the slot); cards dropped on a deck, or equipment on a loadout,
// are added (the target turns green); a deck on a deck, or a loadout on a loadout, asks Add or
// Replace. Tiles are found by the data attributes the tile kit sets, so any tile can take part.
import dragConfig from './tileDragDrop.json' with { type: 'json' };
import tileConfig from './kit/tileActions.json' with { type: 'json' };
import { RunTileAction } from './kit/tileActions.js';
import {
    ClearDropMarks,
    DropsAfter,
    MarkDropPlacement,
} from '../deckTileReorder.js';
import { StudioText } from '../studioText.js';
import { ConfirmDeckChange } from '../deckConfirm.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';
import { WireBoxArtFileDrop } from './boxArt/boxArtFileDrop.js';
import boxArtConfig from './boxArt/boxArt.json' with { type: 'json' };
import {
    DropZoneAt,
    FractionDown,
    IsArtDrop,
    ViewSplitsZones,
    ZonesShown,
} from './boxArt/boxArtDropZones.js';
import { DisplayOf, ViewKey } from './workspace/gallery/galleryFilterState.js';
import { ViewOf } from './workspace/gallery/galleryViews.js';
import { SelectionOf } from './gallerySelection.js';
import reorderConfig from '../deckTileReorder.json' with { type: 'json' };

const {
    rules,
    marks,
    popover,
    modes,
    intents,
    actions,
} = dragConfig;
const { attributes } = tileConfig;
const ACROSS = reorderConfig.axes.horizontal;
const NO_DRAG = null;
const PERCENT = 100;
let drag = NO_DRAG;
let popoverNode = null;

function tileOf(target)
{
    return target.closest?.(attributes.kindSelector) || null;
}

function tileKind(tile)
{
    return tile.dataset[attributes.kind];
}

function tileId(tile)
{
    return tile.dataset[attributes.id];
}

/** What a drop on a target tile would do: reorder, add, merge, or null when it is not allowed. */
export function DropIntent(dragKind, targetKind, sameGrid, nearEdge)
{
    const rule = rules[dragKind];
    if (!rule)
    {
        return null;
    }
    if (targetKind === dragKind && sameGrid)
    {
        const isList = rule.target === dragKind;
        return isList && !nearEdge
            ? intents.merge
            : intents.reorder;
    }
    if (targetKind === rule.target && targetKind !== dragKind)
    {
        return intents.add;
    }
    return IsArtDrop(dragKind, targetKind)
        ? intents.art
        : null;
}

// Pane rows are merge-only targets, so a list from the gallery may merge onto them across grids.
function sharesMergeGrid(tile)
{
    const isSibling = tile.parentElement === drag.tile.parentElement;
    const isMergeOnly = Boolean(tile.dataset[attributes.mergeOnly]);
    return isSibling || isMergeOnly;
}

// The gallery view now drawing the tiles: cards, boxes or list.
function currentView()
{
    return ViewOf(DisplayOf(ViewKey()));
}

function isNearEdge(event, tile)
{
    if (tile.dataset[attributes.mergeOnly])
    {
        return false;
    }
    const box = tile.getBoundingClientRect();
    const share = Math.min(dragConfig.edgeShare, dragConfig.maxEdgeShare);
    const across = (event.clientX - box.left) / box.width;
    return across < share || across > 1 - share;
}

function intentFor(event, tile)
{
    if (!drag || tile === drag.tile)
    {
        return null;
    }
    const intent = DropIntent(
        drag.kind,
        tileKind(tile),
        sharesMergeGrid(tile),
        isNearEdge(event, tile),
    );
    const isPaneRow = Boolean(tile.dataset[attributes.mergeOnly]);
    const cannotSplit = isPaneRow || !ViewSplitsZones(currentView());
    return intent === intents.art && cannotSplit
        ? null
        : intent;
}

// The zone of a gallery tile under the pointer while a card is dragged; pane rows have none.
function zoneOf(event, tile)
{
    if (!drag || tile.dataset[attributes.mergeOnly])
    {
        return null;
    }
    const box = tile.getBoundingClientRect();
    return DropZoneAt(
        drag.kind,
        tileKind(tile),
        FractionDown(event.clientY, box),
        currentView(),
    );
}

function clearHover(doc)
{
    ClearDropMarks(doc);
    for (const node of doc.querySelectorAll(dragConfig.selectors.hover))
    {
        node.classList.remove(marks.hover);
        delete node.dataset[boxArtConfig.drop.attributes.zone];
    }
}

// A tile that can take art shows its two zones and their words for the length of the drag.
function labelZones(tile)
{
    const { attributes: zoneAttributes, textKeys } = boxArtConfig.drop;
    const shown = ZonesShown(drag.kind, tileKind(tile), currentView());
    const share = `${boxArtConfig.drop.artShare * PERCENT}%`;
    tile.style.setProperty(dragConfig.artShareProperty, share);
    tile.dataset[zoneAttributes.artLabel] = StudioText(textKeys.art);
    if (shown.length > 1)
    {
        tile.dataset[zoneAttributes.addLabel] = StudioText(textKeys.add);
    }
}

function markTargets(doc, on)
{
    const rule = rules[drag.kind];
    doc.body.classList.toggle(marks.body, on);
    for (const tile of doc.querySelectorAll(attributes.kindSelector))
    {
        const kind = tileKind(tile);
        const isOwnKind = kind === drag.kind;
        const sharesGrid = sharesMergeGrid(tile);
        const canReach = !isOwnKind || sharesGrid;
        const isListTarget = kind === rule.target && tile !== drag.tile && canReach;
        const takesArt = IsArtDrop(drag.kind, kind)
            && ViewSplitsZones(currentView())
            && !tile.dataset[attributes.mergeOnly];
        const isTarget = isListTarget || takesArt;
        const isSibling = isOwnKind && sharesGrid;
        tile.classList.toggle(marks.valid, on && isTarget);
        tile.classList.toggle(marks.dimmed, on && !isTarget && !isSibling);
        if (on && isTarget)
        {
            tile.dataset[dragConfig.dropLabelAttribute] = StudioText(dragConfig.dropLabelKey);
        }
        if (on && takesArt)
        {
            labelZones(tile);
        }
    }
    drag.tile.classList.toggle(marks.dragging, on);
}

function dragIds(tile)
{
    const id = tileId(tile);
    const selected = SelectionOf(tileKind(tile)).selectedIds();
    return selected.length > 1 && selected.includes(id)
        ? selected
        : [id];
}

function onDragStart(event)
{
    const tile = tileOf(event.target);
    if (!tile || !rules[tileKind(tile)])
    {
        return;
    }
    drag = {
        kind: tileKind(tile),
        id: tileId(tile),
        ids: dragIds(tile),
        tile,
    };
    event.dataTransfer.effectAllowed = dragConfig.effectAllowed;
    event.dataTransfer.setData(dragConfig.dragType, JSON.stringify({
        kind: drag.kind,
        ids: drag.ids,
    }));
    markTargets(event.target.ownerDocument, true);
}

function showIntent(event, tile, intent)
{
    const doc = tile.ownerDocument;
    clearHover(doc);
    if (intent === intents.reorder)
    {
        MarkDropPlacement(
            doc,
            tile,
            DropsAfter(
                event,
                tile,
                ACROSS,
            ),
        );
        return;
    }
    tile.classList.add(marks.hover);
    const zone = zoneOf(event, tile);
    if (zone)
    {
        tile.dataset[boxArtConfig.drop.attributes.zone] = zone;
    }
}

function onDragOver(event)
{
    const tile = drag && tileOf(event.target);
    if (!tile)
    {
        return;
    }
    const intent = intentFor(event, tile);
    if (!intent)
    {
        return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = intent === intents.reorder
        ? dragConfig.dropEffects.move
        : dragConfig.dropEffects.copy;
    showIntent(event, tile, intent);
}

function beforeIdOf(event, tile)
{
    if (!DropsAfter(event, tile, ACROSS))
    {
        return tileId(tile);
    }
    let next = tile.nextElementSibling;
    while (next && !next.dataset?.[attributes.id])
    {
        next = next.nextElementSibling;
    }
    return next
        ? tileId(next)
        : null;
}

function closePopover()
{
    popoverNode?.remove();
    popoverNode = null;
}

function popoverButton(doc, label, className, onPick)
{
    const button = doc.createElement(DomTag.Button);
    button.type = InputType.button;
    button.className = className;
    button.textContent = label;
    button.addEventListener(DomEvent.Click, () =>
    {
        closePopover();
        onPick();
    });
    return button;
}

// Replace removes what the target held, so it asks in a modal first; Add never asks.
function confirmReplace(doc, sourceTile, targetTile)
{
    const names = {
        source: sourceTile.dataset[attributes.name],
        target: targetTile.dataset[attributes.name],
    };
    return ConfirmDeckChange(
        doc,
        {
            heading: StudioText(popover.confirm.headingKey),
            note: StudioText(popover.confirm.noteKey, names),
            confirmText: StudioText(popover.confirm.confirmKey),
            cancelText: StudioText(popover.confirm.cancelKey),
        },
    );
}

function openChoicePopover(event, sourceTile, targetTile, apply)
{
    closePopover();
    const doc = targetTile.ownerDocument;
    popoverNode = doc.createElement(DomTag.Div);
    popoverNode.id = popover.id;
    popoverNode.className = popover.className;
    const title = doc.createElement(DomTag.Span);
    title.className = popover.titleClass;
    title.textContent = StudioText(
        popover.titleKey,
        {
            source: sourceTile.dataset[attributes.name],
            target: targetTile.dataset[attributes.name],
        },
    );
    const buttons = doc.createElement(DomTag.Div);
    buttons.className = popover.buttonsClass;
    buttons.append(
        popoverButton(
            doc,
            StudioText(popover.addKey),
            popover.primaryClass,
            () => apply(modes.add),
        ),
        popoverButton(
            doc,
            StudioText(popover.replaceKey),
            popover.buttonClass,
            async () =>
            {
                if (await confirmReplace(doc, sourceTile, targetTile))
                {
                    apply(modes.replace);
                }
            },
        ),
    );
    popoverNode.append(
        title,
        buttons,
    );
    popoverNode.style.left = `${event.clientX + popover.offsetPx}${popover.unit}`;
    popoverNode.style.top = `${event.clientY + popover.offsetPx}${popover.unit}`;
    doc.body.append(popoverNode);
}

function dropPayload(source, tile)
{
    return {
        kind: source.kind,
        ids: source.ids,
        targetKind: tileKind(tile),
        targetId: tileId(tile),
        displayedIds: [...tile.parentElement.querySelectorAll(attributes.kindSelector)]
            .map(tileId),
    };
}

function runListChoice(event, source, tile, base)
{
    openChoicePopover(
        event,
        source.tile,
        tile,
        mode => RunTileAction(
            actions.mergeLists,
            {
                ...base,
                sourceId: source.id,
                mode,
            },
        ),
    );
}

function runDrop(event, tile, intent)
{
    const source = drag;
    const base = dropPayload(source, tile);
    if (intent === intents.reorder)
    {
        RunTileAction(
            actions.reorder,
            {
                ...base,
                beforeId: beforeIdOf(event, tile),
            },
        );
        return;
    }
    if (zoneOf(event, tile) === boxArtConfig.drop.zones.art)
    {
        RunTileAction(actions.setBoxArt, base);
        return;
    }
    if (intent === intents.add)
    {
        RunTileAction(actions.addToList, base);
        return;
    }
    runListChoice(event, source, tile, base);
}

function onDrop(event)
{
    const tile = drag && tileOf(event.target);
    const intent = tile && intentFor(event, tile);
    if (!intent)
    {
        return;
    }
    event.preventDefault();
    runDrop(event, tile, intent);
    finish(tile.ownerDocument);
}

function finish(doc)
{
    if (drag)
    {
        markTargets(doc, false);
        clearHover(doc);
        for (const tile of doc.querySelectorAll(dragConfig.selectors.marked))
        {
            tile.classList.remove(marks.dimmed, marks.valid);
        }
    }
    drag = NO_DRAG;
}

/** Wires the drag listeners on the document; an outside press closes the Add or Replace popover. */
export function Wire()
{
    const doc = document;
    WireBoxArtFileDrop(doc);
    const dragActions = {
        dragStart: onDragStart,
        dragOver: onDragOver,
        drop: onDrop,
        dragEnd: () => finish(doc),
        closeOutside: event =>
        {
            if (popoverNode && !popoverNode.contains(event.target))
            {
                closePopover();
            }
        },
        closePopover: () =>
        {
            closePopover();
        },
    };
    BindControls(
        dragConfig.bindings,
        dragActions,
        { ids: dragConfig },
    );
}
