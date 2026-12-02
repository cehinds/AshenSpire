import { COMBAT_EFFECT_ART } from '../content/combatEffectArt.js';

export const CombatVisualKinds = Object.freeze(Object.keys(COMBAT_EFFECT_ART));
export const CombatVisualEvents = Object.freeze({
    damageDealt: ['source', 'target'],
    statusApplied: ['source', 'target'],
    healed: ['target'],
    blockGained: ['target'],
    manaRestored: ['target'],
    staminaRecovered: ['target'],
    relicTriggered: [],
});

const ORIGIN_REGISTRIES = Object.freeze({
    card: 'cards',
    relic: 'relics',
    status: 'statuses',
    stance: 'stances',
});
const BINDING_KEYS = new Set(['id', 'on', 'origin', 'visuals', 'status']);
const VISUAL_KEYS = new Set(['kind', 'recipient']);

export function EventOriginMatches(event, origin)
{
    if (!origin || typeof origin.id !== 'string')
    {
        return false;
    }
    if (origin.kind === 'card')
    {
        return event.cardId === origin.id;
    }
    if (origin.kind === 'move')
    {
        return event.moveId === origin.id;
    }
    if (origin.kind === 'relic' && event.type === 'relicTriggered')
    {
        return event.relicId === origin.id;
    }
    return event.triggeredBy?.kind === origin.kind && event.triggeredBy.id === origin.id;
}

function originExists(origin, bundle)
{
    if (!origin || Object.keys(origin).some((key) => !['kind', 'id'].includes(key)))
    {
        return false;
    }
    const registry = ORIGIN_REGISTRIES[origin?.kind];
    if (registry)
    {
        return (bundle[registry] || []).some((entry) => entry.id === origin.id);
    }
    return origin?.kind === 'move' && (bundle.enemyMoves || []).some((move) =>
    {
        return move.id === origin.id;
    });
}

function visualProblems(visual, recipients)
{
    if (!visual || typeof visual !== 'object')
    {
        return ['Expected a visual kind and recipient.'];
    }
    const problems = Object.keys(visual)
        .filter((key) => !VISUAL_KEYS.has(key)).map((key) => `Unknown visual field: ${key}`);
    if (!CombatVisualKinds.includes(visual.kind))
    {
        problems.push(`Unknown visual kind: ${visual.kind}`);
    }
    if (!recipients.includes(visual.recipient))
    {
        problems.push(`Receipt cannot identify recipient: ${visual.recipient}`);
    }
    return problems;
}

export function CombatVisualBindingProblems(bindings, bundle)
{
    if (!Array.isArray(bindings))
    {
        return ['Expected a visual binding list.'];
    }
    const problems = [];
    const ids = new Set();
    for (const binding of bindings)
    {
        const at = binding?.id || '<binding>';
        const recipients = CombatVisualEvents[binding?.on];
        if (!binding || typeof binding !== 'object')
        {
            problems.push(`${at}: Expected a binding object.`);
            continue;
        }
        const unknown = Object.keys(binding).filter((key) => !BINDING_KEYS.has(key));
        if (unknown.length || !binding.id || ids.has(binding.id))
        {
            problems.push(`${at}: Unknown fields, missing or duplicate binding ID.`);
        }
        ids.add(binding.id);
        if (!recipients || !recipients.length || !originExists(binding.origin, bundle))
        {
            problems.push(`${at}: Unsupported event or unknown origin reference.`);
        }
        if (!Array.isArray(binding.visuals) || !binding.visuals.length)
        {
            problems.push(`${at}: Choose at least one visual.`);
            continue;
        }
        if (binding.status && !(bundle.statuses || []).some((row) => row.id === binding.status))
        {
            problems.push(`${at}: Unknown status reference.`);
        }
        for (const visual of binding.visuals)
        {
            problems.push(...visualProblems(visual, recipients || []).map((text) => `${at}: ${text}`));
        }
    }
    return problems;
}

function confirmed(event)
{
    return event.type === 'statusApplied' ? event.stacks > 0 : event.amount > 0;
}

function recipientId(event, recipient)
{
    if (recipient === 'source')
    {
        return event.sourcePlayerId || event.sourceId;
    }
    return event.targetPlayerId || event.targetId;
}

/** Pure receipt projection; the caller supplies the active profile registry. */
export function CombatVisualPlans(event, registries, stock = [])
{
    const plans = [...stock];
    const seen = new Set(plans.map((plan) => JSON.stringify([plan.kind, plan.targetId])));
    if (!confirmed(event))
    {
        return plans;
    }
    for (const binding of registries?.combatVisualBindings || [])
    {
        if (binding.on !== event.type || !EventOriginMatches(event, binding.origin)
            || binding.status && binding.status !== event.status)
        {
            continue;
        }
        for (const visual of binding.visuals)
        {
            const targetId = recipientId(event, visual.recipient);
            const key = JSON.stringify([visual.kind, targetId]);
            if (targetId && !seen.has(key))
            {
                seen.add(key);
                plans.push({ kind: visual.kind, targetId });
            }
        }
    }
    return plans;
}
