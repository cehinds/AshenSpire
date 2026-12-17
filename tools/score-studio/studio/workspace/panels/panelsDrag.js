// Dragging a pane. Edge guides dock it to a zone, the compass over a pane puts it above, below,
// beside or inside that pane, and anywhere else it floats, snapped to a grid and the frame's
// edges. The drop is a model target that MoveTo applies through the panels store.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DragStartPx } from '../kit/components.js';
import {
    KitFrame,
    ReleaseClickGuard,
    SuppressNextClick,
} from '../kit/kitHost.js';
import { CloseMenu } from '../kit/menu.js';
import { AddChipAndGhost, AddGuides, PlaceChip } from './panelsDragGuides.js';
import { ResolveDropTarget } from './panelsDragResolve.js';
import { SetTabDragging } from './panelsDragState.js';
import { EdgeGuides } from './panelsDragTargets.js';
import { OnPanelsHook, PanelsHooks } from './panelsHooks.js';
import { MoveTo } from './panelsModelMove.js';
import { Ids } from './panelsShared.js';
import { GetPanels, MutatePanels } from './panelsStore.js';
import { EntryTitle } from './panelsTitles.js';
import { DomEvent, KeyName } from '../../kit/dom.js';

const {
    classes,
    selectors,
    ids,
    primaryButton,
} = dragConfig;
const DOCK_TEXT_PREFIX = 'workspacePanels.docks.';
const TEXT_PREFIX = 'workspacePanels.interaction.';
const NO_POINTER_EVENTS = 'none';
const NO_OVERRIDE = '';

function elementById(id)
{
    return document.getElementById(id);
}

function dragTitle(panels, id)
{
    if (id.startsWith(Ids.wholeDockPrefix))
    {
        const zone = id.slice(Ids.wholeDockPrefix.length);
        return StudioText(`${DOCK_TEXT_PREFIX}${zone}`);
    }
    return EntryTitle(panels, id);
}

function floatWindowOf(session)
{
    return session.nodeElement.closest(`.${classes.floatWin}`);
}

function beginDrag(session)
{
    session.active = true;
    SetTabDragging(true);
    const { chip, ghost } = AddChipAndGhost(dragTitle(GetPanels(), session.id));
    session.chip = chip;
    session.ghost = ghost;
    document.body.classList.add(classes.dragActive);
    session.nodeElement.classList.add(classes.dragging);
    const floatWindow = floatWindowOf(session);
    if (floatWindow)
    {
        floatWindow.style.pointerEvents = NO_POINTER_EVENTS;
    }
    CloseMenu();
    session.edgeGuides = AddGuides(EdgeGuides(elementById(ids.body).getBoundingClientRect()));
}

function clearDrag(session)
{
    const removable = [
        session.chip,
        session.ghost,
        session.compass,
        ...session.edgeGuides,
        ...session.wellGuides,
    ];
    removable.forEach((node) => node && node.remove());
    KitFrame().querySelectorAll(selectors.dropMarks).forEach((node) =>
    {
        node.classList.remove(classes.dropTarget, classes.dropSplit);
    });
    document.body.classList.remove(classes.dragActive);
    session.nodeElement.classList.remove(classes.dragging);
    const floatWindow = floatWindowOf(session);
    if (floatWindow)
    {
        floatWindow.style.pointerEvents = NO_OVERRIDE;
    }
}

function newSession(id, event, sourceElement)
{
    const fallback = event.currentTarget.closest(selectors.nodeOrEdgeTab) || event.currentTarget;
    return {
        id,
        startX: event.clientX,
        startY: event.clientY,
        nodeElement: sourceElement || fallback,
        active: false,
        target: null,
        chip: null,
        ghost: null,
        edgeGuides: [],
        wellGuides: [],
        wellFor: null,
        compass: null,
        compassFor: null,
    };
}

function isIgnoredPress(event)
{
    const control = event.target.closest(selectors.control);
    const fromEdgeTab = Boolean(control) && control.classList.contains(classes.edgeTab);
    return event.button !== primaryButton || (Boolean(control) && !fromEdgeTab);
}

/**
 * Starts dragging a pane from a pointer press. Nothing happens until the pointer has moved a few
 * pixels; Escape cancels. sourceElement is the element that shows as dragging.
 */
export function StartPanelDrag(id, event, sourceElement)
{
    if (isIgnoredPress(event))
    {
        return;
    }
    const session = newSession(id, event, sourceElement);
    const onMove = (moveEvent) =>
    {
        const travelled = Math.hypot(
            moveEvent.clientX - session.startX,
            moveEvent.clientY - session.startY,
        );
        if (!session.active && travelled < DragStartPx())
        {
            return;
        }
        if (!session.active)
        {
            beginDrag(session);
        }
        PlaceChip(session.chip, moveEvent.clientX, moveEvent.clientY);
        session.target = ResolveDropTarget(session, moveEvent.clientX, moveEvent.clientY);
    };
    const onUp = () =>
    {
        document.removeEventListener(DomEvent.PointerMove, onMove);
        document.removeEventListener(DomEvent.PointerUp, onUp);
        document.removeEventListener(DomEvent.KeyDown, onCancel);
        SetTabDragging(false);
        if (session.active)
        {
            finishDrag(session);
        }
    };
    const onCancel = (keyEvent) =>
    {
        if (keyEvent.key !== KeyName.Escape)
        {
            return;
        }
        session.target = null;
        onUp();
    };
    document.addEventListener(DomEvent.PointerMove, onMove);
    document.addEventListener(DomEvent.PointerUp, onUp);
    document.addEventListener(DomEvent.KeyDown, onCancel);
}

function finishDrag(session)
{
    clearDrag(session);
    SuppressNextClick();
    setTimeout(ReleaseClickGuard, 0);
    if (session.target)
    {
        MutatePanels((panels) => MoveTo(panels, session.id, session.target));
    }
}

function bindDrag(element, id)
{
    element.addEventListener(DomEvent.PointerDown, (event) => StartPanelDrag(id, event));
}

function drawNodeHead(nodeElement, nodeId, headElement)
{
    if (headElement)
    {
        bindDrag(headElement, nodeId);
    }
}

function drawTab(tabElement, paneId)
{
    if (paneId !== Ids.galleryTab)
    {
        bindDrag(tabElement, paneId);
    }
}

function drawDockBar(zoneElement, zone)
{
    const bar = [...zoneElement.children].find((child) => child.matches(`.${classes.dockBar}`));
    if (!bar)
    {
        return;
    }
    const dockName = StudioText(`${DOCK_TEXT_PREFIX}${zone}`);
    bar.title = StudioText(`${TEXT_PREFIX}dockBarDrag`, { dock: dockName.toLowerCase() });
    bar.addEventListener(DomEvent.PointerDown, (event) =>
    {
        if (!event.target.closest(selectors.button))
        {
            StartPanelDrag(`${Ids.wholeDockPrefix}${zone}`, event, bar.parentElement);
        }
    });
}

/** Registers dragging by node heads, tabs and dock bars; returns the function that removes it. */
export function InstallPanelDrag()
{
    const removers = [
        OnPanelsHook(PanelsHooks.nodeDrawn, drawNodeHead),
        OnPanelsHook(PanelsHooks.tabDrawn, drawTab),
        OnPanelsHook(PanelsHooks.zoneDrawn, drawDockBar),
    ];
    return () => removers.forEach((remove) => remove());
}
