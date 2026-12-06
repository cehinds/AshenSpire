// src/engine/causeTracking.js — debug-only "caused by" links for a combat.
//
// Every dispatched command, queued action, emitted event and trigger firing gets a sequence id
// and the id of what produced it, so a debugger can show a cause chain. The data lives here, in
// a side table keyed by the combat and by the event and action objects, so snapshots, saves,
// replays and event logs never see it. Tracking is off until EnableCauseTracking is called.
//
// Headless: no document/window/localStorage/timers, no RNG, no wall clock.

export const CAUSE_KINDS = Object.freeze({
    command: 'command',
    action: 'action',
    event: 'event',
    trigger: 'trigger',
});

const CONFIG_PATH_MISSING =
    'Cause tracking needs balance.combatRules.causeTracking or explicit limits';
const FIRST_ID = 1;

// combat object -> tracker. A weak key, so a dropped combat frees its causes.
const trackersByCombat = new WeakMap();

// The tracker of the command being dispatched right now, or null.
let activeTracker = null;

function resolveLimits(combat, options)
{
    const configured = combat.registries?.balance?.combatRules?.causeTracking;
    const limits = {
        ...configured,
        ...options,
    };
    const valid = Number.isInteger(limits.maxRecords) && limits.maxRecords > 0
        && Number.isInteger(limits.maxChainLength) && limits.maxChainLength > 0;
    if (!valid)
    {
        throw new Error(CONFIG_PATH_MISSING);
    }
    return {
        maxRecords: limits.maxRecords,
        maxChainLength: limits.maxChainLength,
    };
}

function createTracker(limits)
{
    return {
        ...limits,
        nextId: FIRST_ID,
        records: new Map(),
        subjectIds: new WeakMap(),
        causeStack: [],
        liveContext: null,
    };
}

function currentCauseId(tracker)
{
    return tracker.causeStack.at(-1) ?? null;
}

function evictOldest(tracker)
{
    while (tracker.records.size > tracker.maxRecords)
    {
        const oldestId = tracker.records.keys().next().value;
        tracker.records.delete(oldestId);
    }
}

function addRecord(tracker, kind, label, subject, causedBy)
{
    const id = tracker.nextId;
    tracker.nextId += 1;
    tracker.records.set(
        id,
        {
            id,
            kind,
            causedBy,
            label,
            children: [],
        },
    );
    tracker.records.get(causedBy)?.children.push(id);
    if (subject)
    {
        tracker.subjectIds.set(subject, id);
    }
    evictOldest(tracker);
    return id;
}

// A record made now is caused by whatever is executing now.
function record(tracker, kind, label, subject = null)
{
    return addRecord(tracker, kind, label, subject, currentCauseId(tracker));
}

function liveTracker(context)
{
    return activeTracker?.liveContext === context
        ? activeTracker
        : null;
}

function rollbackTo(tracker, startId)
{
    for (let id = startId; id < tracker.nextId; id += 1)
    {
        tracker.records.delete(id);
    }
    tracker.nextId = startId;
}

function beginScope(tracker, kind, label, subject, context)
{
    const id = record(tracker, kind, label, subject);
    tracker.causeStack.push(id);
    return {
        tracker,
        context,
        id,
    };
}

function endScope(scope)
{
    scope?.tracker.causeStack.pop();
}

// Actions queued while a scope was open belong to it; tag them before the next scope reads them.
function tagQueuedActions(tracker, combat)
{
    for (const action of combat.queue || [])
    {
        if (!tracker.subjectIds.has(action))
        {
            record(tracker, CAUSE_KINDS.action, actionLabel(action), action);
        }
    }
}

function closeScopeTaggingQueue(token)
{
    if (!token)
    {
        return;
    }
    tagQueuedActions(token.tracker, token.context);
    endScope(token);
}

function actionLabel(action)
{
    return {
        op: action.effect?.op ?? null,
        sourceId: action.source?.id ?? null,
        targetId: action.target?.id ?? null,
        ...(action.meta?.moveId
            ? { moveId: action.meta.moveId }
            : {}),
        ...(action.card?.cardId
            ? { cardId: action.card.cardId }
            : {}),
    };
}

function commandLabel(intent)
{
    return {
        type: intent?.type ?? null,
        ...(intent?.cardInstanceId
            ? { cardInstanceId: intent.cardInstanceId }
            : {}),
    };
}

function triggerLabel(key, origin)
{
    return {
        key,
        originKind: origin?.kind ?? null,
        originId: origin?.id ?? null,
    };
}

function eventLabel(event)
{
    return {
        type: event.type,
        ...(event.sourceId
            ? { sourceId: event.sourceId }
            : {}),
        ...(event.targetId
            ? { targetId: event.targetId }
            : {}),
    };
}

function idOfSubject(tracker, subject)
{
    if (Number.isInteger(subject))
    {
        return subject;
    }
    return tracker.subjectIds.get(subject) ?? null;
}

function copyRecord(source)
{
    return {
        ...source,
        label: {...source.label},
        children: [...source.children],
    };
}

// ---------------------------------------------------------------------------------------------
// Switch
// ---------------------------------------------------------------------------------------------

/** Turn cause tracking on for a combat. Limits come from balance.combatRules.causeTracking. */
export function EnableCauseTracking(combat, options = {})
{
    const tracker = createTracker(resolveLimits(combat, options));
    trackersByCombat.set(combat, tracker);
    return {
        maxRecords: tracker.maxRecords,
        maxChainLength: tracker.maxChainLength,
    };
}

/** Turn cause tracking off and drop what it holds. */
export function DisableCauseTracking(combat)
{
    trackersByCombat.delete(combat);
}

export function CauseTrackingEnabled(combat)
{
    return trackersByCombat.has(combat);
}

// ---------------------------------------------------------------------------------------------
// Engine hooks. Each is a cheap no-op while tracking is off or the context is not the live one.
// ---------------------------------------------------------------------------------------------

/**
 * Run one dispatched command. The outermost call opens a cause session on the combat; a nested
 * call (the transaction's candidate) only marks its own context as the live one.
 */
export function RunCommandCause(context, intent, run)
{
    if (activeTracker)
    {
        return runNestedCommand(context, run);
    }
    const tracker = trackersByCombat.get(context);
    if (!tracker)
    {
        return run();
    }
    return runOutermostCommand(tracker, context, intent, run);
}

function runNestedCommand(context, run)
{
    const previousContext = activeTracker.liveContext;
    activeTracker.liveContext = context;
    try
    {
        return run();
    }
    finally
    {
        activeTracker.liveContext = previousContext;
    }
}

function runOutermostCommand(tracker, context, intent, run)
{
    const startId = tracker.nextId;
    activeTracker = tracker;
    tracker.liveContext = context;
    beginScope(tracker, CAUSE_KINDS.command, commandLabel(intent), null, context);
    try
    {
        return run();
    }
    catch (error)
    {
        rollbackTo(tracker, startId);
        throw error;
    }
    finally
    {
        tracker.causeStack.length = 0;
        tracker.liveContext = null;
        activeTracker = null;
    }
}

/** Open the scope of one queued action about to run. Returns a token for EndActionCause. */
export function BeginActionCause(context, action)
{
    const tracker = liveTracker(context);
    if (!tracker)
    {
        return null;
    }
    const knownId = tracker.subjectIds.get(action);
    if (knownId === undefined)
    {
        return beginScope(tracker, CAUSE_KINDS.action, actionLabel(action), action, context);
    }
    tracker.causeStack.push(knownId);
    return {
        tracker,
        context,
        id: knownId,
    };
}

/** Close an action scope; whatever it queued is caused by it. */
export function EndActionCause(token)
{
    closeScopeTaggingQueue(token);
}

/** Give every action queued so far its cause, before the next one is shifted off the queue. */
export function TagQueuedActions(context)
{
    const tracker = liveTracker(context);
    if (tracker)
    {
        tagQueuedActions(tracker, context);
    }
}

/** Open the scope of one event being scanned for triggers. */
export function BeginEventCause(context, event)
{
    const tracker = liveTracker(context);
    if (!tracker)
    {
        return null;
    }
    tagQueuedActions(tracker, context);
    return beginScope(tracker, CAUSE_KINDS.event, eventLabel(event), event, context);
}

export function EndEventCause(token)
{
    endScope(token);
}

/** Open the scope of one trigger firing: its gate key and the carrier (origin) it came from. */
export function BeginTriggerCause(context, key, origin = null)
{
    const tracker = liveTracker(context);
    if (!tracker)
    {
        return null;
    }
    tagQueuedActions(tracker, context);
    return beginScope(tracker, CAUSE_KINDS.trigger, triggerLabel(key, origin), null, context);
}

/** Close a trigger scope; the actions it enqueued are caused by it. */
export function EndTriggerCause(token)
{
    closeScopeTaggingQueue(token);
}

/**
 * Carry the causes of a queue through a copy of the combat, so an action left waiting by a
 * reaction or a choice keeps its cause when the next command resumes it.
 */
export function CarryQueueCauses(source, copy)
{
    const tracker = trackersByCombat.get(source) ?? liveTracker(source);
    if (!tracker)
    {
        return;
    }
    carryActionCauses(tracker, source.queue, copy.queue);
    carryActionCauses(tracker, source.reactionResume?.queue, copy.reactionResume?.queue);
}

function carryActionCauses(tracker, sourceActions, copiedActions)
{
    if (!Array.isArray(sourceActions) || sourceActions.length !== copiedActions?.length)
    {
        return;
    }
    sourceActions.forEach((action, index) =>
    {
        const causeId = tracker.subjectIds.get(action);
        if (causeId !== undefined)
        {
            tracker.subjectIds.set(copiedActions[index], causeId);
        }
    });
}

// ---------------------------------------------------------------------------------------------
// Read API
// ---------------------------------------------------------------------------------------------

/** The cause id of an event or action object, or null when it was not tracked. */
export function CauseIdOf(combat, subject)
{
    const tracker = trackersByCombat.get(combat);
    return tracker
        ? idOfSubject(tracker, subject)
        : null;
}

/** One cause record by id (a copy), or null when unknown or evicted. */
export function CauseRecord(combat, causeId)
{
    const found = trackersByCombat.get(combat)?.records.get(causeId);
    return found
        ? copyRecord(found)
        : null;
}

/**
 * The causes of an event (an event object or a cause id), root first, ending with the event.
 * When the oldest record's `causedBy` is not null the older causes were evicted by the cap.
 */
export function CauseChain(combat, eventOrId)
{
    const tracker = trackersByCombat.get(combat);
    if (!tracker)
    {
        return [];
    }
    const chain = [];
    let nextId = idOfSubject(tracker, eventOrId);
    while (nextId !== null && chain.length < tracker.maxChainLength)
    {
        const found = tracker.records.get(nextId);
        if (!found)
        {
            break;
        }
        chain.unshift(copyRecord(found));
        nextId = found.causedBy;
    }
    return chain;
}

/** The records caused directly by an event, action or command (an object or a cause id). */
export function CauseChildren(combat, eventOrId)
{
    const tracker = trackersByCombat.get(combat);
    const parent = tracker?.records.get(idOfSubject(tracker, eventOrId));
    if (!parent)
    {
        return [];
    }
    return parent.children
        .map((childId) => tracker.records.get(childId))
        .filter(Boolean)
        .map(copyRecord);
}
