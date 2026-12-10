// src/model/combatMechanics.js — pure resolver for parent->child combat mechanic definitions.
// Compiled defaults live in src/content/generated/combatMechanics.js (from games/ashenspire/content/mechanics/*.json).
// Score Studio and tests may pass an in-memory authored map to ResolveMechanicsTable to preview edits live.

import { combatMechanics as GENERATED_MECHANICS } from '../content/generated/combatMechanics.js';
import { PoiseEnabled } from './simpleCombatFlags.js';

const BLOCK_BREAK_MECHANIC = 'blockBreak';

function assertMechanicKeys(value, path, seen = new WeakSet())
{
    if (!value || typeof value !== 'object' || seen.has(value))
    {
        return;
    }
    seen.add(value);
    for (const [key, child] of Object.entries(value))
    {
        if (key === '__proto__')
        {
            throw new Error(path + ': unsupported own __proto__ key');
        }
        assertMechanicKeys(child, path + '.' + key, seen);
    }
}

const cloneValue = (value) => (value && typeof value === 'object' ? structuredClone(value) : value);

/**
 * Resolve a raw map of `{ [id]: { extends?: parentId, ...fields } }` into:
 *   - `resolved`: effective field values per mechanic id (inheriting any omitted field from its parent chain)
 *   - `authored`: raw authored entries (without resolved parent fields)
 *   - `inheritedFrom`: per mechanic id, `{ [field]: sourceMechanicId }` for every field inherited from an ancestor
 *   - `parents`: `{ [id]: parentId | null }`
 * Refuses unknown parents and inheritance cycles by name.
 */
export function ResolveMechanicsTable(rawEntries = {})
{
    assertMechanicKeys(rawEntries, 'mechanics');
    const authored = {};
    const parents = {};
    for (const [id, entry] of Object.entries(rawEntries || {}))
    {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry))
        {
            throw new Error(`mechanics/${id}: entry must be a JSON object`);
        }
        if (
            entry.extends !== undefined && entry.extends !== null
            && (typeof entry.extends !== 'string' || !entry.extends.trim())
        )
        {
            throw new Error(`mechanics/${id}: 'extends' must be a non-empty mechanic id string`);
        }
        authored[id] = cloneValue(entry);
        parents[id] = entry.extends || null;
    }

    const resolved = {};
    const inheritedFrom = {};
    const visiting = new Set();

    const resolveOne = (id) =>
    {
        if (Object.hasOwn(resolved, id))
        {
            return resolved[id];
        }
        if (visiting.has(id))
        {
            throw new Error(`mechanics/${id}: inheritance cycle detected`);
        }
        const entry = authored[id];
        const parentId = parents[id];
        if (parentId && !Object.hasOwn(authored, parentId))
        {
            throw new Error(`mechanics/${id}: unknown parent '${parentId}'`);
        }
        visiting.add(id);
        const parentResolved = parentId ? resolveOne(parentId) : null;
        const parentInherited = parentId ? inheritedFrom[parentId] : null;
        visiting.delete(id);

        const out = {};
        const from = {};
        if (parentResolved)
        {
            for (const [key, value] of Object.entries(parentResolved))
            {
                out[key] = cloneValue(value);
                from[key] = parentInherited && Object.hasOwn(parentInherited, key)
                    ? parentInherited[key]
                    : parentId;
            }
        }
        for (const [key, value] of Object.entries(entry))
        {
            if (key === 'extends')
            {
                continue;
            }
            out[key] = cloneValue(value);
            delete from[key];
        }
        resolved[id] = out;
        inheritedFrom[id] = from;
        return out;
    };

    for (const id of Object.keys(authored))
    {
        resolveOne(id);
    }
    return { resolved, authored, inheritedFrom, parents };
}

/** Active combat mechanics table from a combat/run/profile context, or the compiled default. */
export function CombatMechanicsOf(ctx = null)
{
    return ctx?.combatMechanics || ctx?.gameProfile?.combatMechanics || GENERATED_MECHANICS;
}

/** Effective resolved row for `id` (or null if absent). */
export function MechanicRule(id, ctx = null)
{
    const table = CombatMechanicsOf(ctx);
    return table?.resolved && Object.hasOwn(table.resolved, id) ? table.resolved[id] : null;
}

/** True when a card carries an active Wither limit under the current combat mechanics table. */
export function EffectiveWitherLimit(def, ctx = null)
{
    const rule = MechanicRule('wither', ctx);
    if (rule && rule.enabled === false)
    {
        return null;
    }
    if (Number.isSafeInteger(def?.wither) && def.wither >= 1)
    {
        return def.wither;
    }
    return null;
}

/** Effective costGrowth config for a card, inheriting defaults from `costGrowth` / `costGrowth.shared`. */
export function EffectiveCostGrowth(def, ctx = null, ruleId = 'costGrowth')
{
    if (!def?.costGrowth)
    {
        return null;
    }
    const parentRule = MechanicRule(ruleId, ctx)
        || (ruleId !== 'costGrowth' ? MechanicRule('costGrowth', ctx) : null);
    const raw = def.costGrowth;
    const isShared = raw.perCard === true || raw.scope === 'card'
        || (raw.scope === undefined && raw.perCard === undefined && parentRule?.scope === 'card');
    const baseRule = isShared ? (MechanicRule(ruleId + '.shared', ctx) || parentRule) : parentRule;
    if (baseRule && baseRule.enabled === false)
    {
        return null;
    }
    const stamina = raw.stamina ?? baseRule?.stamina ?? 0;
    const mana = raw.mana ?? baseRule?.mana ?? 0;
    if (!(stamina > 0) && !(mana > 0))
    {
        return null;
    }
    return {
        ...raw,
        stamina,
        mana,
        perUse: raw.perUse ?? baseRule?.perUse ?? 1,
        max: raw.max ?? baseRule?.maxSteps ?? 3,
        uncapped: raw.uncapped ?? baseRule?.uncapped ?? false,
        perCard: isShared,
        scope: isShared ? 'card' : 'instance',
    };
}

/**
 * Effective Pierce guard-interaction rules, inheriting from `guardInteraction` -> `pierce`.
 * Returns null when disabled via `guardInteraction.enabled === false` or `pierce.enabled === false`.
 * Preserves historical per-fight saved `fixCoreRules.pierce` defaults without backfilling newer keys.
 */
export function EffectivePierceRules(fixCoreRulesObj = null, ctx = null)
{
    const rule = MechanicRule('pierce', ctx);
    if (rule && rule.enabled === false)
    {
        return null;
    }
    if (fixCoreRulesObj)
    {
        return {
            enabled: true,
            mode: rule?.mode || 'bypass',
            ...(fixCoreRulesObj.pierce || {}),
            ...((ctx?.combatMechanics || ctx?.gameProfile?.combatMechanics) ? rule : {}),
        };
    }
    return { ...(rule || {}) };
}

/**
 * Effective Smash-vs-Defensive guard-interaction rules, inheriting from `guardInteraction` -> `smashVsDefensive`.
 * Returns null when disabled via `guardInteraction.enabled === false` or `smashVsDefensive.enabled === false`.
 * Preserves historical per-fight saved `fixCoreRules.smashVsDefensive` defaults without backfilling newer keys.
 * Attaches the resolved `blockBreak` sibling rule as `flatBreak` for `"flatBreak"` and `"both"` modes.
 */
export function EffectiveSmashGuardRules(fixCoreRulesObj = null, ctx = null)
{
    const rule = MechanicRule('smashVsDefensive', ctx);
    if (rule && rule.enabled === false)
    {
        return null;
    }
    const flatBreak = MechanicRule('blockBreak', ctx);
    const resolvedFlat = flatBreak && flatBreak.enabled !== false ? flatBreak : null;
    if (fixCoreRulesObj)
    {
        return {
            enabled: true,
            mode: rule?.mode || 'multiplier',
            ...(fixCoreRulesObj.smashVsDefensive || {}),
            ...((ctx?.combatMechanics || ctx?.gameProfile?.combatMechanics) ? rule : {}),
            flatBreak: resolvedFlat,
        };
    }
    return {
        ...(rule || {}),
        flatBreak: resolvedFlat,
    };
}

// With Poise off, a Block-break bonus does not apply when the rule says it needs Poise.
/** True when a hit's Block-break bonus applies under the rules and profile of `context`. */
export function BlockBreakBonusActive(context = null)
{
    const rule = MechanicRule(BLOCK_BREAK_MECHANIC, context);
    if (rule && rule.enabled === false)
    {
        return false;
    }
    return rule?.requiresPoise !== true || PoiseEnabled(context);
}

/**
 * Flat Block removed before normal Block absorption (when `blockBreak` is enabled).
 * Reads explicit `carrier.breakBlock` / `carrier.blockBreak` (if > 0) or derives from `smashRule.mode` (`"flatBreak"` | `"both"`).
 */
export function EffectiveBlockBreakAmount(carrier, rawAmount = 0, smashRule = null, ctx = null)
{
    if (!BlockBreakBonusActive(ctx))
    {
        return 0;
    }
    const explicit = Number(carrier?.breakBlock ?? carrier?.blockBreak);
    if (Number.isFinite(explicit) && explicit > 0)
    {
        return Math.floor(explicit);
    }
    if (
        smashRule && (smashRule.mode === 'flatBreak' || smashRule.mode === 'both')
        && smashRule.flatBreak
    )
    {
        const ratio = Number(smashRule.flatBreak.blockBreakRatio) || 0;
        return Math.max(0, Math.floor(Math.max(0, Number(rawAmount) || 0) * ratio));
    }
    return 0;
}

/** Flat Poise removed on a landed hit when `blockBreak` is enabled. */
export function EffectivePoiseBreakAmount(carrier, context = null)
{
    const blockBreakRule = MechanicRule('blockBreak', context);
    if (blockBreakRule && blockBreakRule.enabled === false)
    {
        return 0;
    }

    const explicitAmount = Number(carrier?.breakPoise);
    const hasExplicitAmount = Number.isFinite(explicitAmount) && explicitAmount > 0;

    return hasExplicitAmount
        ? Math.floor(explicitAmount)
        : 0;
}

/**
 * Resolved protection pipeline config (`protection` -> `protection.<mode>`).
 * Returns null when disabled via `protection.enabled === false` or the child's `enabled === false`.
 * Falls back to compiled defaults when a partial custom mechanics table omits `protection`.
 */
export function EffectiveProtectionPipeline(pipelineId, context = null)
{
    if (!pipelineId)
    {
        return null;
    }

    const pipelineRule = MechanicRule(pipelineId, context);
    if (pipelineRule)
    {
        return pipelineRule.enabled === false
            ? null
            : pipelineRule;
    }

    const parentRule = MechanicRule('protection', context);
    if (parentRule && parentRule.enabled === false)
    {
        return null;
    }

    const defaultRule = GENERATED_MECHANICS?.resolved?.[pipelineId] || null;
    return defaultRule && defaultRule.enabled !== false
        ? defaultRule
        : null;
}
