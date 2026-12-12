// The game's half of the Studio debug bridge. It exists only when Score Studio's Playtest opted
// this load in and the parent page is on the same origin; otherwise nothing is installed.
// It watches combat commands through the engine's one dispatch observer and obeys Pause, Step
// and Run. docs/score-studio/PLAYTEST-DEBUGGER.md describes every message.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import { dispatch } from '../engine/combat.js';
import { CombatScreenOf, MountedCombat, SetDispatchObserver } from '../engine/dispatchObserver.js';
import { CauseInfoOf, CommandCauseId, EnsureCauseTracking } from './studioDebugCauses.js';
import { CreateGate, Verdict } from './studioDebugGate.js';
import { CreateCauseTree } from './studioDebugCauseTree.js';
import { CreateInspector } from './studioDebugInspector.js';
import { debugActions } from '../content/generated/debugActions.js';
import { DebugActionSpec, RevertOf } from '../engine/debugActions.js';
import { serializeCombatSnapshot } from '../engine/combatSnapshot.js';
import { CreateDescriber } from './studioDebugDescribe.js';
import { CreateDrops } from './studioDebugDrops.js';
import { CreatePatcher } from './studioDebugPatch.js';
import { CreateConfigPatcher } from './studioDebugConfig.js';
import { CombatIdOf } from './studioDebugCombatId.js';
import { CreateSelection } from './studioDebugSelection.js';
import { SafeData } from './studioDebugSafe.js';
import { WatchSnapshot } from './studioDebugWatch.js';
import { ApplyHello } from './studioDebugHello.js';

const {
    channel,
    version,
    toGame,
    toStudio,
    modes,
    badge,
    limits,
    watch,
    act,
    rewind,
} = protocol;
const MESSAGE_EVENT = 'message';
const KEY_EVENT = 'keydown';
const CAPTURE = true;
const FIRST_COMMAND = 0;
const NO_EVENTS = 0;
const ONE_STEP = 1;
const ungated = new Set(protocol.gate.ungatedIntents);
const recordedUngated = new Set(protocol.gate.recordedUngatedIntents);
const { causeRef } = protocol;

function envelope(kind, payload)
{
    return {
        channel,
        version,
        kind,
        payload,
    };
}

function hasSameOriginParent(win)
{
    if (!win.parent || win.parent === win)
    {
        return false;
    }
    try
    {
        return win.parent.location.origin === win.location.origin;
    }
    catch
    {
        return false;
    }
}

function keyPayload(event)
{
    return {
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
    };
}

function isForUs(win, event)
{
    const data = event.data;
    return event.source === win.parent
        && event.origin === win.location.origin
        && data?.channel === channel
        && data.version === version;
}

function buildBadge(win, text)
{
    const element = win.document.createElement(badge.tag);
    element.id = badge.id;
    element.textContent = text;
    Object.entries(badge.style).forEach(([name, value]) => element.style.setProperty(name, value));
    return element;
}

function createBridge(win, params, builders)
{
    const gate = CreateGate();
    const view = {
        badgeText: '',
        badge: null,
        commands: FIRST_COMMAND,
        stepped: false,
        releasing: null,
        queue: [],
        combat: null,
        fightCommands: FIRST_COMMAND,
        checkpointEvery: FIRST_COMMAND,
        checkpoints: new Map(),
        restoring: false,
        headless: null,
    };
    const post = (kind, payload) =>
        win.parent.postMessage(
            envelope(kind, payload),
            win.location.origin,
        );
    const currentCombat = () => view.headless ?? MountedCombat() ?? view.combat;
    const inspector = CreateInspector({
        win,
        post,
        combat: currentCombat,
        paused: () => gate.Snapshot().mode === modes.paused,
    });
    const selection = CreateSelection({
        win,
        post,
        combat: currentCombat,
    });
    const describer = CreateDescriber({
        post,
        combat: currentCombat,
    });
    const drops = CreateDrops({
        win,
        post,
    });
    const patcher = CreatePatcher({
        win,
        post,
        combat: currentCombat,
        screenOf: CombatScreenOf,
        builders,
        commandCount: () => view.fightCommands,
        applied: () => view.combat && postSnapshot(view.combat),
    });
    const configPatcher = CreateConfigPatcher({
        win,
        post,
        screen: () => CombatScreenOf(currentCombat()),
    });
    const causeTree = CreateCauseTree({
        post,
        combat: currentCombat,
    });
    const postState = () =>
    {
        post(toStudio.state, gate.Snapshot());
        inspector.Refresh();
    };
    const postSnapshot = (combat) => post(watch.toStudio.snapshot, {
        seq: view.commands,
        state: SafeData(WatchSnapshot(combat)),
    });

    function showBadge(visible)
    {
        view.badge?.remove();
        view.badge = null;
        if (visible)
        {
            view.badge = buildBadge(win, view.badgeText);
            win.document.body.append(view.badge);
        }
    }

    function describe(intent)
    {
        return {
            seq: view.commands,
            intent: SafeData(intent),
            housekeeping: ungated.has(intent.type),
            heldId: view.releasing,
        };
    }

    // A checkpoint is the fight as a save would write it with the dice counters beside it, kept
    // every checkpointEvery commands.
    function takeCheckpoint(combat)
    {
        const every = view.checkpointEvery;
        if (!every || view.fightCommands % every !== FIRST_COMMAND)
        {
            return;
        }
        try
        {
            view.checkpoints.set(view.fightCommands, {
                snapshot: serializeCombatSnapshot(combat),
                counters: combat.rng?.getCounters?.() ?? null,
            });
        }
        catch
        {
            return;
        }
        const keys = [...view.checkpoints.keys()].sort((left, right) => left - right);
        if (keys.length > rewind.maxCheckpoints)
        {
            view.checkpoints.delete(keys[ONE_STEP]);
        }
    }

    // Plays the steps after a checkpoint on the restored fight without a screen: commands run as
    // released ones (so the gate lets them through) and edits are applied at their place.
    function playHeadless(combat, steps)
    {
        view.headless = combat;
        steps.forEach((step, at) =>
        {
            if (step.patch)
            {
                patcher.Apply(step.patch);
                return;
            }
            view.releasing = `${act.holdIdPrefix}rewind-${at}`;
            try
            {
                dispatch(combat, step);
            }
            finally
            {
                view.releasing = null;
            }
        });
    }

    // Mounts the fight as it was after `target` commands: the checkpoint at `index` is restored,
    // the commands after it are played without a screen, and the result is mounted once. With no
    // such checkpoint the game says so and Studio reloads instead.
    function restoreCheckpoint(payload)
    {
        const { target, index } = payload ?? {};
        const checkpoint = view.checkpoints.get(index);
        if (!checkpoint || !builders?.resumeFromSnapshot || !builders?.restoreFight)
        {
            post(rewind.toStudio.none, { target });
            return;
        }
        [...view.checkpoints.keys()].filter((key) => key > index)
            .forEach((key) => view.checkpoints.delete(key));
        view.queue.length = NO_EVENTS;
        view.fightCommands = index;
        try
        {
            const started = win.performance?.now() ?? FIRST_COMMAND;
            const combat = builders.restoreFight(checkpoint.snapshot);
            if (checkpoint.counters)
            {
                combat.rng.restoreCounters(checkpoint.counters);
            }
            const restored = win.performance?.now() ?? FIRST_COMMAND;
            playHeadless(combat, Array.isArray(payload.steps) ? payload.steps : []);
            const played = win.performance?.now() ?? FIRST_COMMAND;
            view.headless = null;
            view.restoring = true;
            view.timing = {
                restoreMs: restored - started,
                playMs: played - restored,
                started: played,
            };
            // The checkpoint stands in as the entry snapshot; the fight itself is the replayed
            // combat.
            builders.resumeFromSnapshot(checkpoint.snapshot, combat);
        }
        catch (error)
        {
            view.headless = null;
            view.restoring = false;
            post(rewind.toStudio.none, {
                target,
                message: error.message,
            });
        }
    }

    const observer = {
        Before(combat, intent)
        {
            EnsureCauseTracking(combat);
            view.combat = combat;
            const verdict = gate.Decide(intent, view.releasing !== null);
            view.stepped = verdict === Verdict.stepped;
            if (verdict !== Verdict.hold)
            {
                view.commands += 1;
                return undefined;
            }
            const entry = gate.Hold({
                combat,
                intent,
            });
            post(toStudio.held, {
                id: entry.id,
                intent: SafeData(intent),
            });
            postState();
            return new Error(protocol.gate.heldMessage);
        },

        ScreenReady(combat)
        {
            view.combat = combat;
            EnsureCauseTracking(combat);
            if (view.restoring)
            {
                view.restoring = false;
                gate.Pause();
                showBadge(true);
                postState();
                const done = win.performance?.now() ?? FIRST_COMMAND;
                post(rewind.toStudio.restored, {
                    index: view.fightCommands,
                    timing: view.timing && {
                        restoreMs: Math.round(view.timing.restoreMs),
                        playMs: Math.round(view.timing.playMs),
                        mountMs: Math.round(done - view.timing.started),
                    },
                });
                postSnapshot(combat);
                return;
            }
            view.fightCommands = FIRST_COMMAND;
            view.checkpoints.clear();
            takeCheckpoint(combat);
            post(watch.toStudio.fight, {
                seed: params?.get(watch.fight.seedParam) || watch.fight.defaultSeed,
            });
            postSnapshot(combat);
        },

        After(combat, intent, result)
        {
            const events = (result?.events ?? []).slice(FIRST_COMMAND, limits.maxEvents);
            post(toStudio.command, {
                ...describe(intent),
                stepped: view.stepped,
                eventCount: events.length,
                causeId: CommandCauseId(combat, events),
                [causeRef.combatField]: CombatIdOf(combat),
            });
            if (events.length > NO_EVENTS)
            {
                post(toStudio.events, {
                    seq: view.commands,
                    events: SafeData(events),
                    causes: events.map((event) => CauseInfoOf(combat, event)),
                    [causeRef.combatField]: CombatIdOf(combat),
                });
            }
            // The count Studio's recording keeps: every command but the unrecorded housekeeping.
            if (!ungated.has(intent.type) || recordedUngated.has(intent.type))
            {
                view.fightCommands += 1;
                takeCheckpoint(combat);
            }
            inspector.Refresh();
            selection.Refresh();
            postSnapshot(combat);
        },

        ScreenGone(combat)
        {
            gate.Drop((entry) => entry.combat === combat).forEach(dropEntry);
            postState();
        },

        Failed(combat, intent, error)
        {
            post(toStudio.command, {
                ...describe(intent),
                stepped: view.stepped,
                error: error.message,
            });
        },
    };

    // A released command runs the way the screen runs its own: prepare, dispatch, settle.
    // It is played only on the screen still showing its fight; otherwise it is dropped.
    function dropEntry(entry)
    {
        post(toStudio.dropped, {
            id: entry.id,
            intent: SafeData(entry.intent),
        });
    }

    function releaseOne(entry)
    {
        const screen = CombatScreenOf(entry.combat);
        if (!screen?.Mounted())
        {
            dropEntry(entry);
            return true;
        }
        if (!screen.Ready())
        {
            return false;
        }
        if (entry.patch)
        {
            patcher.Apply(entry.patch);
            finishReplayEntry(entry);
            return true;
        }
        view.releasing = entry.id;
        const { failure, revert } = playEntry(entry, screen);
        view.releasing = null;
        entry.report?.(failure, revert);
        finishReplayEntry(entry);
        return true;
    }

    // The way back is worked out here, just before the command runs, so it holds what the fight
    // has by then and not what it had when the command was queued behind others.
    function playEntry(entry, screen)
    {
        let revert = null;
        try
        {
            revert = entry.revertFor?.() ?? null;
        }
        catch (error)
        {
            return {
                failure: error,
                revert,
            };
        }
        // An ungated command (a rules switch) never animates, so it skips the screen's steps.
        const animated = !ungated.has(entry.intent.type);
        if (animated)
        {
            screen.Prepare(entry.intent);
        }
        let failure = null;
        try
        {
            const { events } = dispatch(entry.combat, entry.intent);
            if (animated)
            {
                screen.Settle(events);
            }
        }
        catch (error)
        {
            // The refusal is already in Output, posted by the observer's Failed.
            failure = error;
            if (animated)
            {
                screen.Abort();
            }
        }
        return {
            failure,
            revert,
        };
    }

    function finishReplayEntry(entry)
    {
        if (entry.replayEnd)
        {
            post(watch.toStudio.replayDone, { played: entry.replayCount });
        }
    }

    // The retry budget is per command: it starts again each time the queue moves on.
    function pump(triesSoFar)
    {
        let tries = triesSoFar;
        while (view.queue.length > NO_EVENTS)
        {
            if (!releaseOne(view.queue[FIRST_COMMAND]))
            {
                break;
            }
            view.queue.shift();
            tries = FIRST_COMMAND;
        }
        if (view.queue.length === NO_EVENTS)
        {
            return;
        }
        if (tries >= protocol.gate.release.maxTries)
        {
            view.queue.splice(FIRST_COMMAND).forEach(dropEntry);
            return;
        }
        const replaying = view.queue[FIRST_COMMAND].replayCount !== undefined;
        const wait = replaying
            ? protocol.gate.release.replayRetryMs
            : protocol.gate.release.retryMs;
        win.setTimeout(() => pump(tries + 1), wait);
    }

    function release(entries)
    {
        view.queue.push(...entries);
        pump(FIRST_COMMAND);
    }

    // A replay holds the game, then plays its commands as released ones; the game stays paused.
    function playReplay(commands)
    {
        if (!view.combat)
        {
            return;
        }
        gate.Pause();
        showBadge(true);
        postState();
        if (commands.length === NO_EVENTS)
        {
            post(watch.toStudio.replayDone, { played: NO_EVENTS });
            return;
        }
        // A step is a command, or { patch } for a live edit made at that point of the fight.
        release(commands.map((step, index) => (
            {
                id: `${watch.replay.holdIdPrefix}${index + ONE_STEP}`,
                combat: view.combat,
                ...(step.patch
                    ? { patch: step.patch }
                    : { intent: step }),
                ...replayedActionFields(view.combat, step),
                replayEnd: index === commands.length - ONE_STEP,
                replayCount: commands.length,
            }
        )));
    }

    // An action reports where in the fight it ran (the command count after it, and its number in
    // the fight's apply order, shared with live edits), so Studio can order undo by that.
    function placeOfAction(failure)
    {
        return {
            at: view.fightCommands,
            sequence: failure
                ? null
                : patcher.TakeSequence(),
        };
    }

    // A debug action in a replay reports its result and its way back like a live one, marked as
    // replayed, so the adopted journal can undo it.
    function replayedActionFields(combat, step)
    {
        if (step.type !== debugActions.intentType)
        {
            return {};
        }
        return {
            revertFor: () =>
            {
                try
                {
                    return RevertOf(combat, step);
                }
                catch
                {
                    return null;
                }
            },
            report: (failure, revert) => post(act.toStudio.result, {
                action: step.action,
                args: step.args ?? {},
                ok: !failure,
                message: failure?.message ?? null,
                revert,
                replayed: true,
                ...placeOfAction(failure),
            }),
        };
    }

    // A debug action is a command of its own: it is released the way a held one is, so it is gated,
    // observed, recorded and replayed like any other.
    function runDebugAction(payload)
    {
        try
        {
            queueDebugAction(payload);
        }
        catch (error)
        {
            post(act.toStudio.result, {
                requestId: payload?.requestId,
                action: payload?.action,
                args: payload?.args ?? {},
                ok: false,
                message: error.message,
                revert: null,
            });
        }
    }

    function queueDebugAction(payload)
    {
        const combat = view.combat;
        const spec = DebugActionSpec(payload.action);
        const plain = spec.steps.find((step) => step.intent)?.intent;
        const intent = plain ?? {
            type: debugActions.intentType,
            action: payload.action,
            args: payload.args ?? {},
        };
        release([{
            id: `${act.holdIdPrefix}${payload.requestId}`,
            combat,
            intent,
            revertFor: plain
                ? null
                : () => RevertOf(combat, intent),
            report: (failure, revert) => post(act.toStudio.result, {
                requestId: payload.requestId,
                action: payload.action,
                args: payload.args ?? {},
                ok: !failure,
                message: failure?.message ?? null,
                revert,
                ...placeOfAction(failure),
            }),
        }]);
    }

    const handlers = {
        ...inspector.handlers,
        ...selection.handlers,
        ...patcher.handlers,
        ...configPatcher.handlers,
        ...drops.handlers,
        ...describer.handlers,
        [rewind.toGame.restore]: (payload) => restoreCheckpoint(payload),
        [act.toGame.run]: (payload) => runDebugAction(payload),
        ...causeTree.handlers,
        [watch.toGame.replay]: (payload) => playReplay(payload?.commands ?? []),
        [toGame.hello]: (payload) =>
        {
            ApplyHello(view, payload);
            const atFightStart = view.fightCommands === FIRST_COMMAND;
            const needsFirst = !view.checkpoints.has(FIRST_COMMAND);
            if (view.combat && view.checkpointEvery && needsFirst && atFightStart)
            {
                takeCheckpoint(view.combat);
            }
            postState();
        },
        [watch.toGame.snapshot]: () =>
        {
            if (view.combat)
            {
                postSnapshot(view.combat);
            }
        },
        [toGame.pause]: () =>
        {
            gate.Pause();
            showBadge(true);
            postState();
        },
        [toGame.run]: () =>
        {
            const released = gate.Run();
            showBadge(false);
            postState();
            release(released);
        },
        [toGame.step]: () =>
        {
            const released = gate.Step();
            postState();
            release(
                released
                    ? [released]
                    : [],
            );
        },
    };

    win.addEventListener(MESSAGE_EVENT, (event) =>
    {
        if (isForUs(win, event))
        {
            handlers[event.data.kind]?.(event.data.payload);
        }
    });
    win.addEventListener(KEY_EVENT, (event) =>
    {
        if (protocol.keys.forward.includes(event.key))
        {
            event.preventDefault();
            post(toStudio.key, keyPayload(event));
        }
    }, CAPTURE);
    post(toStudio.ready, { mode: modes.running });
    SetDispatchObserver(observer);
    return gate;
}

/**
 * Installs the bridge when this load is inside Studio's Playtest; returns the gate, or null.
 * `params` are the address parameters as the game reads them, with a fight setup's seed applied.
 */
export function InstallStudioDebugBridge(win = globalThis, params = null, builders = null)
{
    return hasSameOriginParent(win)
        ? createBridge(win, params, builders)
        : null;
}
