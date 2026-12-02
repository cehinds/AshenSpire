import { COMBAT_EFFECT_ART } from '../content/combatEffectArt.js';
import { EventOriginMatches, EventOriginReferenceExists } from './eventOrigin.js';
import { gameProfileCatalog } from '../content/generated/gameProfiles.js';
export { EventOriginMatches } from './eventOrigin.js';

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

const BINDING_KEYS = new Set([
    'id',
    'on',
    'origin',
    'visuals',
    'status',
    'reactionId',
    'propertyTag',
    'profileCore',
]);
const VISUAL_KEYS = new Set(['kind', 'recipient']);

function originExists(origin, bundle)
{
    if (!origin || Object.keys(origin).some((key) => !['kind', 'id'].includes(key)))
    {
        return false;
    }
    return EventOriginReferenceExists(origin, bundle);
}

function originShape(origin)
{
    return origin && typeof origin.id === 'string' && origin.id.trim()
        && ['card', 'move', 'relic', 'status', 'stance', 'enemy'].includes(origin.kind)
        && Object.keys(origin).every((key) => ['kind', 'id'].includes(key));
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

function reactionExists(binding, bundle, authored)
{
    if (!binding.reactionId)
    {
        return binding.reactionId === undefined;
    }
    const { kind, id } = binding.origin || {};
    const candidates = [...authored];
    const tables = {
        status: bundle.statuses,
        stance: bundle.stances,
        enemy: bundle.enemies,
        card: bundle.cards,
    };
    const table = tables[kind];
    const definition = (table || []).find((row) => row.id === id);
    if (kind === 'card')
    {
        candidates.push(...Object.values(definition?.reactionIds || {}).map((reactionId) =>
        {
            return { kind, id, reactionId };
        }));
    }
    const hooks = ['status', 'stance'].includes(kind) ? definition?.hooks : definition?.phases;
    candidates.push(...(hooks || []).map((rule) =>
    {
        return { kind, id, reactionId: rule.reactionId };
    }));
    for (const rule of bundle.propertyRules || [])
    {
        const assigned = (bundle.tagging || []).some((row) => row.family === kind
            && row.objectId === id && row.tagId === rule.tag);
        if (assigned)
        {
            candidates.push(...(rule.triggers || []).map((trigger) =>
            {
                return { kind, id, propertyTag: rule.tag, reactionId: trigger.reactionId };
            }));
        }
    }
    return typeof binding.reactionId === 'string' && candidates.some((row) =>
    {
        return row.kind === kind && row.id === id && row.reactionId === binding.reactionId
            && (!binding.propertyTag || row.propertyTag === binding.propertyTag);
    });
}

export function CombatVisualBindingProblems(bindings, bundle, authored = [], shapeOnly = false)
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
        const scoped = binding.profileCore !== undefined;
        if (scoped && !Object.hasOwn(gameProfileCatalog.bundles, binding.profileCore))
        {
            problems.push(`${at}: Unknown profile core reference.`);
        }
        if (!recipients || !recipients.length || !originShape(binding.origin)
            || !shapeOnly && !originExists(binding.origin, bundle))
        {
            problems.push(`${at}: Unsupported event or unknown origin reference.`);
        }
        if (binding.reactionId !== undefined
            && (typeof binding.reactionId !== 'string' || !binding.reactionId.trim()))
        {
            problems.push(`${at}: Invalid reaction ID.`);
        }
        if (!shapeOnly && !reactionExists(binding, bundle, authored))
        {
            problems.push(`${at}: Unknown reaction reference.`);
        }
        if (!Array.isArray(binding.visuals) || !binding.visuals.length)
        {
            problems.push(`${at}: Choose at least one visual.`);
            continue;
        }
        if (!shapeOnly && binding.status
            && !(bundle.statuses || []).some((row) => row.id === binding.status))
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
            || binding.reactionId && binding.reactionId !== event.triggeredBy?.reactionId
            || binding.propertyTag && binding.propertyTag !== event.triggeredBy?.propertyTag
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
