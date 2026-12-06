// Dragging into the fight: while a card or a status is dragged in Studio, the game is asked where
// things can land, and drop areas are drawn over it. Dropping runs the debug action for that zone.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playActions.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { DomEvent } from '../kit/dom.js';
import { El } from '../workspace/kit/el.js';
import { RunDebugAction } from './playActionsFlow.js';
import { DropAction, SourceOfNode } from './playActionsModel.js';
import {
    GameFrameElement,
    ObservePlayDebug,
    PlayDebugState,
    SendToGame,
} from './playDebugChannel.js';

const { act } = protocol;
const { drop } = config;
const { classes, tags } = drop;
const TEXT_ROOT = 'workspaceHosted.act.drop';
const COPY_EFFECT = 'copy';
let layer = null;
let source = null;
let installed = false;

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function zoneLabel(target)
{
    return words(target.pile
        ? `pile.${target.pile}`
        : target.zone);
}

function boxOf(target, frameBox, viewport)
{
    const scale = frameBox.width / viewport.width;
    const unit = drop.unit;
    return {
        left: `${frameBox.left + target.rect.left * scale}${unit}`,
        top: `${frameBox.top + target.rect.top * scale}${unit}`,
        width: `${target.rect.width * scale}${unit}`,
        height: `${target.rect.height * scale}${unit}`,
    };
}

function dropOn(event, target)
{
    event.preventDefault();
    const action = DropAction(source, target);
    hideLayer();
    if (action)
    {
        RunDebugAction(action.action, action.args, true);
    }
}

function zoneNode(target, frameBox, viewport)
{
    const node = El(tags.box, classes.zone);
    Object.assign(node.style, boxOf(target, frameBox, viewport));
    node.append(El(tags.text, classes.label, zoneLabel(target)));
    const accepts = Boolean(DropAction(source, target));
    node.classList.toggle(classes.over, false);
    node.addEventListener(DomEvent.DragOver, (event) =>
    {
        if (!accepts)
        {
            return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = COPY_EFFECT;
        node.classList.add(classes.over);
    });
    node.addEventListener(DomEvent.DragLeave, () => node.classList.remove(classes.over));
    node.addEventListener(DomEvent.Drop, (event) => dropOn(event, target));
    node.hidden = !accepts;
    return node;
}

function showLayer(payload)
{
    hideLayer();
    const frame = GameFrameElement();
    if (!frame || !source)
    {
        return;
    }
    const frameBox = frame.getBoundingClientRect();
    layer = El(tags.box, classes.layer);
    layer.append(...payload.targets.map((target) => zoneNode(target, frameBox, payload.viewport)));
    document.body.append(layer);
}

function hideLayer()
{
    layer?.remove();
    layer = null;
}

function onDragStart(event)
{
    source = SourceOfNode(event.target);
    if (!source || !PlayDebugState().ready)
    {
        source = null;
        return;
    }
    SendToGame(act.toGame.dropTargets);
}

function onDragEnd()
{
    source = null;
    hideLayer();
}

/** Starts watching drags. Safe to call once at start. */
export function InstallDropOverlay()
{
    if (installed)
    {
        return;
    }
    installed = true;
    document.addEventListener(DomEvent.DragStart, onDragStart, true);
    document.addEventListener(DomEvent.DragEnd, onDragEnd, true);
    ObservePlayDebug((kind, payload) =>
    {
        if (kind === act.toStudio.dropTargets)
        {
            showLayer(payload);
        }
    });
}
