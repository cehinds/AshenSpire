import config from './triggerBuilder.json' with { type: 'json' };

const codes = config.codes;

export function ReactionAt(root, pointer)
{
    return pointer.reduce((value, key) => value?.[key], root);
}

export function ReactionSelectionIndex(owner, index, reactionId)
{
    const fallback = owner.kind === codes.card ? 0 : owner.rules.length;
    if (reactionId)
    {
        const matched = owner.rules.findIndex((rule) => rule.reactionId === reactionId);
        return matched >= 0 ? matched : fallback;
    }
    return Number.isInteger(index) && index >= 0 && index <= owner.rules.length
        ? index : fallback;
}

export function ReplaceReaction(root, owner, index, trigger)
{
    const copy = structuredClone(root);
    const pointer = [...owner.pointer];
    const key = pointer.pop();
    let parent = copy;
    for (const part of pointer)
    {
        parent[part] ??= {};
        parent = parent[part];
    }
    const rules = [...(parent[key] || [])];
    if (!Number.isInteger(index) || index < 0 || index > rules.length)
    {
        throw new Error(codes.unknownIndex);
    }
    if (trigger === null)
    {
        if (index === rules.length)
        {
            throw new Error(codes.unknownIndex);
        }
        rules.splice(index, 1);
    }
    else
    {
        rules[index] = structuredClone(trigger);
    }
    if (trigger === null && !rules.length)
    {
        delete parent[key];
    }
    else
    {
        parent[key] = rules;
    }
    return copy;
}

export function MoveReactionEffect(effects, from, to)
{
    const copy = [...effects];
    if (from < 0 || to < 0 || from >= copy.length || to >= copy.length)
    {
        return copy;
    }
    const [effect] = copy.splice(from, 1);
    copy.splice(to, 0, effect);
    return copy;
}

export function ReactionDropIndex(text, scope)
{
    try
    {
        const payload = JSON.parse(text);
        const index = payload?.index;
        if (payload?.listId !== scope.listId || payload.kind !== scope.kind
            || index !== scope.activeIndex || !Number.isInteger(index)
            || index < 0 || index >= scope.length)
        {
            return null;
        }
        return index;
    }
    catch
    {
        return null;
    }
}

export function ReactionProblems(owner, trigger, source, references)
{
    const problems = [];
    const cardLifecycle = config.cardLifecycles[owner.lifecycle];
    const events = owner.kind === codes.card ? [cardLifecycle?.event]
        : [...config.events, ...([codes.status, codes.stance].includes(owner.kind)
            ? config.statusEvents : [])];
    if (!events.includes(trigger.on))
    {
        problems.push(config.text.invalidEvent);
    }
    if (!Array.isArray(trigger.do) || !trigger.do.length)
    {
        return [...problems, config.text.noGameplay];
    }
    for (const effect of trigger.do)
    {
        const operation = config.operations[effect.op];
        if (!operation)
        {
            problems.push(config.text.scriptUnsupported);
            continue;
        }
        if (typeof effect[operation.value] !== codes.number
            || !Number.isFinite(effect[operation.value]))
        {
            problems.push(config.text.invalidAmount);
        }
        if (operation.event === trigger.on && trigger.once !== true
            && !(Number.isInteger(trigger.limitPerTurn) && trigger.limitPerTurn > 0))
        {
            problems.push(config.text.selfFeedback);
        }
    }
    if (source?.kind && (!config.originEvents[source.kind]?.includes(trigger.on)
        || !references[source.kind]?.some((row) => row.id === source.id)))
    {
        problems.push(config.text.invalidSource);
    }
    if (source === codes.owner && !config.ownerSourceEvents.includes(trigger.on))
    {
        problems.push(config.text.invalidSource);
    }
    if (owner.kind === codes.enemy && trigger.limitPerTurn !== undefined)
    {
        problems.push(config.text.invalidEvent);
    }
    if (owner.kind === codes.card
        && (trigger.once !== undefined || trigger.limitPerTurn !== undefined
            || trigger.if !== undefined || source !== codes.any))
    {
        problems.push(config.text.invalidSource);
    }
    return [...new Set(problems)];
}

export function ReactionSourcePredicate(owner, source)
{
    if (source === codes.owner)
    {
        return { p: codes.eventSourceIsOwner };
    }
    if (!source || source === codes.any)
    {
        return null;
    }
    return { p: codes.eventOriginIs, kind: source.kind, id: source.id };
}

export function ReactionVisualEvents(trigger)
{
    return [...new Set((trigger.do || []).map((effect) =>
    {
        return config.operations[effect.op]?.event;
    }).filter(Boolean))];
}
