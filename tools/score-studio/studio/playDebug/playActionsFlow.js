// Acting on the fight: asks what an action needs, sends it to the game as one debug command, and
// keeps what can be taken back so Revert all can. The game does the work (src/engine).
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playActions.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { SessionState } from './fightSession.js';
import { registries } from '../studioCore.js';
import { Modal, FormModal } from '../workspace/kit/modal.js';
import { OutputLog } from '../workspace/hosted/outputLog.js';
import { PlayDebugState, RegisterPlayDebugHandlers, SendPlayDebug } from './playDebugChannel.js';
import { RecordActed, RecordReplayedAction, RecordRevertRan } from './liveEditState.js';
import { ActionArgs } from './playActionsModel.js';
import { WatchSnapshotNow, WatchValueAt } from './watchState.js';

const { act } = protocol;
const TEXT_ROOT = 'workspaceHosted.act';
const SELECT_ROW = 'select';
const TEXT_ROW = 'text';
const NONE = 0;
const session = SessionState('actions', () => (
    {
        pending: new Map(),
        requests: NONE,
    }
));
let installed = false;

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function fighterRow(instance)
{
    return WatchSnapshotNow()?.sides?.find((side) => side.id === instance) ?? null;
}

/** What each named source of choices offers for this object right now. */
export function ChoiceSources(hit)
{
    const held = Object.keys(fighterRow(hit.instance)?.statuses ?? {});
    const moves = hit.kind === 'enemy' && hit.id && registries.enemies.has(hit.id)
        ? Object.keys(registries.enemies.get(hit.id).moves ?? {})
        : [];
    return {
        statuses: registries.statuses.ids(),
        heldStatuses: held,
        moves,
        currentHp: [String(WatchValueAt(`${hit.instance}.hp`) ?? '')],
    };
}

function rowOf(field, sources, hit, id)
{
    const options = sources[field.source] ?? [];
    return {
        key: field.key,
        label: words(`form.${id}.${field.key}`),
        type: field.type === SELECT_ROW
            ? SELECT_ROW
            : TEXT_ROW,
        options,
        value: field.type === SELECT_ROW
            ? options[NONE]
            : field.default ?? options[NONE] ?? '',
    };
}

async function askForm(id, hit, spec)
{
    const sources = ChoiceSources(hit);
    return FormModal({
        title: words(`form.${id}.title`, { name: hit.name ?? hit.id ?? hit.instance }),
        text: words(`form.${id}.text`),
        confirm: words(`form.${id}.confirm`),
        rows: spec.form.map((field) => rowOf(field, sources, hit, id)),
    });
}

async function askConfirm(id, hit)
{
    return Modal({
        title: words(`form.${id}.title`, { name: hit?.name ?? hit?.id ?? '' }),
        text: words(`form.${id}.text`),
        confirm: words(`form.${id}.confirm`),
        danger: true,
    });
}

/**
 * Sends one debug action to the game; `track` keeps its revert for Revert all, and `revertsAt`
 * is the command count of the action this one takes back.
 */
export function RunDebugAction(action, args, track = false, revertsAt = null)
{
    session.requests += 1;
    session.pending.set(session.requests, {
        action,
        args,
        track,
        revertsAt,
    });
    SendPlayDebug(act.toGame.run, {
        requestId: session.requests,
        action,
        args,
    });
}

function say(level, message)
{
    OutputLog.Add({
        level,
        source: config.liveRows.source,
        message,
        time: Date.now(),
    });
}

/** Runs the menu action `id` on a hit: asks what it needs, then sends it. */
export async function RunActionFlow(id, hit)
{
    const spec = config.actions[id];
    if (!PlayDebugState().ready || spec.unavailable)
    {
        return;
    }
    if (spec.confirm && !(await askConfirm(id, hit)))
    {
        return;
    }
    const answers = spec.form
        ? await askForm(id, hit, spec)
        : {};
    if (!answers)
    {
        return;
    }
    const made = ActionArgs(id, hit, answers);
    if (made.problem)
    {
        say('warn', words('notWhole', { field: words(`form.${id}.${made.problem}`) }));
        return;
    }
    RunDebugAction(id, made.args, true);
}

/** Runs a sandbox control (a toolbar button): its action with the arguments it was given. */
export async function RunSandboxControl(control, args)
{
    if (control.confirm && !(await askConfirm(control.action, null)))
    {
        return;
    }
    RunDebugAction(control.action, args, false);
}

// A replayed action is tracked when the menu offers it, as it was when it was first done.
function onReplayedResult(payload)
{
    if (payload.ok && payload.revert && Object.hasOwn(config.actions, payload.action))
    {
        RecordReplayedAction({
            action: payload.action,
            args: payload.args,
            revert: payload.revert,
            at: payload.at,
            sequence: payload.sequence,
        });
    }
}

function onResult(payload)
{
    if (payload.replayed)
    {
        onReplayedResult(payload);
        return;
    }
    const sent = session.pending.get(payload.requestId);
    session.pending.delete(payload.requestId);
    if (!payload.ok)
    {
        say(
            'warn',
            words('failed', {
                action: payload.action,
                message: payload.message,
            }),
        );
        return;
    }
    if (sent?.revertsAt !== null && sent?.revertsAt !== undefined)
    {
        RecordRevertRan(sent.revertsAt, payload.at);
    }
    if (sent?.track && payload.revert)
    {
        RecordActed({
            action: payload.action,
            args: payload.args,
            revert: payload.revert,
            at: payload.at,
            sequence: payload.sequence,
        });
    }
}

/** Listens for the game's reply to a debug action. Safe to call once at start. */
export function InstallActions()
{
    if (installed)
    {
        return;
    }
    installed = true;
    RegisterPlayDebugHandlers({ [act.toStudio.result]: onResult });
}
