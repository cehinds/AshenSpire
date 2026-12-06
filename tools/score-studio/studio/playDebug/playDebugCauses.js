// The Causes pane's state and its talk with the game: which event it follows, the tree the game
// described, and what pressing a node does. The tree itself is playDebugCausesModel.js.
import config from './playDebug.json' with { type: 'json' };
import hosted from '../workspace/config/hosted.json' with { type: 'json' };
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { CurrentExplorerFiles } from '../workspace/explorer/explorerSource.js';
import { OutputIsShown, RevealOutputLine } from '../workspace/hosted/outputReveal.js';
import { RevealPane } from '../workspace/hosted/revealPane.js';
import { WorkspaceToast } from '../workspace/kit/toast.js';
import {
    OnPlayDebugReady,
    OutputLineOfCause,
    RegisterPlayDebugHandlers,
    SendToGame,
} from './playDebugChannel.js';
import {
    ApplyCauseChildren,
    ApplyCausePath,
    CausePageSize,
    MoreCauses,
    NewCauseModel,
    ResetCauses,
    StartCauses,
    ToggleCause,
} from './playDebugCausesModel.js';
import { InspectActions } from './playDebugInspectActions.js';
import { FileOf } from './playDebugInspectModel.js';
import { ShowMenuAt } from './playDebugPointMenu.js';

const { toGame, toStudio } = protocol.inspectMessages;
const { causeRef } = protocol;
const TEXT_ROOT = 'workspaceHosted.causes';
const FIRST = 0;
const NO_ACTION = null;
const model = NewCauseModel();
const listeners = new Set();

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function notify()
{
    listeners.forEach((listener) => listener(model));
}

function askChildren(id, offset, until)
{
    SendToGame(toGame.causeChildren, {
        requestId: model.generation,
        [causeRef.combatField]: model.combatId,
        id,
        offset,
        limit: CausePageSize(),
        until,
    });
}

// A reference from an earlier fight: the game refused it, and the tree it would have filled stays
// empty.
function refuseStale(payload)
{
    if (!payload[causeRef.staleField])
    {
        return false;
    }
    ResetCauses(model);
    WorkspaceToast(words('staleFight'), NO_ACTION);
    notify();
    return true;
}

function onPath(payload)
{
    if (refuseStale(payload))
    {
        return;
    }
    ApplyCausePath(model, payload)
        .forEach((node) => askChildren(node.id, FIRST, model.pathChild.get(node.id)));
    notify();
}

function onChildren(payload)
{
    if (refuseStale(payload))
    {
        return;
    }
    if (ApplyCauseChildren(model, payload))
    {
        notify();
    }
}

/** Listens for the game's cause replies and forgets the tree when a new game connects. */
export function InstallPlayCauses()
{
    RegisterPlayDebugHandlers({
        [toStudio.causePath]: onPath,
        [toStudio.causeChildren]: onChildren,
    });
    OnPlayDebugReady(() =>
    {
        ResetCauses(model);
        notify();
    });
}

/** The tree the Causes pane shows. Read it; change it through the functions below. */
export function CausesModel()
{
    return model;
}

/** Calls the listener with the tree whenever it changes; returns the remover. */
export function SubscribeCauses(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Follows the event or command with this cause id in the Causes pane, and brings it forward. */
export function ShowCauseChain(causeId, combatId)
{
    const requestId = StartCauses(model, causeId);
    model.combatId = combatId ?? null;
    SendToGame(toGame.causePath, {
        requestId,
        id: causeId,
        [causeRef.combatField]: model.combatId,
    });
    RevealPane(hosted.causes.pane);
    notify();
}

/** Opens or folds a node, asking the game for its children the first time. */
export function ToggleCauseNode(id)
{
    if (ToggleCause(model, id))
    {
        askChildren(id, FIRST);
    }
    notify();
}

/** Asks for the next page of a node's children. */
export function ShowMoreCauses(parentId)
{
    const more = MoreCauses(model, parentId);
    if (more)
    {
        askChildren(parentId, more.offset);
    }
}

/** Selects a node and shows the Output row of the command or event it belongs to. */
export function SelectCauseNode(id)
{
    model.selectedId = id;
    notify();
    const line = OutputLineOfCause(model.nodes.get(id)?.rowId);
    if (line === null)
    {
        WorkspaceToast(words('rowGone'), NO_ACTION);
        return;
    }
    if (!OutputIsShown())
    {
        RevealPane(hosted.output.pane);
    }
    RevealOutputLine(line);
}

/** The game object a node stands for, as an inspect hit, or null. */
export function HitOfNode(node)
{
    return node.target
        ? {
            kind: node.target.kind,
            id: node.target.id,
            name: node.target.name,
        }
        : null;
}

/** The record of the node's object in Studio, or null when Studio has none. */
export function StudioRecordOfNode(node)
{
    const hit = HitOfNode(node);
    return hit
        ? FileOf(hit, CurrentExplorerFiles())
        : null;
}

/** Opens the record of the node's object in the Inspector. */
export function OpenCauseRecord(node)
{
    const hit = HitOfNode(node);
    if (hit && StudioRecordOfNode(node))
    {
        InspectActions.openInspector(hit);
    }
}

/** The right-click menu of an Output row that has a cause chain. */
export function OpenCauseMenu(event, cause)
{
    event.preventDefault();
    ShowMenuAt(
        {
            x: event.clientX,
            y: event.clientY,
        },
        [{
            label: words('menu.show'),
            run: () => ShowCauseChain(cause.id, cause.combat),
        }],
    );
}
