import * as StanceHit from './stanceHit.js';
// Counter attack reach, Accuracy and base Evasion are independent of protection
// coverage and prepared Evade. One committed check gates the entire return.
import { AccuracyFor as accuracyFor } from '../model/combatRoundRules.js';
import {
    Finite as finite,
    AttributesOf,
    TimelineAttrs,
    LevelOf,
} from '../model/combatAttributes.js';
import * as CombatAttributes from '../model/combatAttributes.js';
export { AttributesOf };
export { TimelineAttrs };
export { LevelOf };

const COUNTER_EXPANSION_VERSION = 2;

// Shield's mechanic reader stays here (tools/lib/mechanics-readers.mjs delegates).
export function CounterBaseEvasion(combat, entity)
{
    return CombatAttributes.CounterBaseEvasion(combat, entity);
}

function counterReturnActive(combat, carrier)
{
    return combat.combatExpansionVersion === COUNTER_EXPANSION_VERSION
        && carrier?.counterReturnAttack;
}

export function AttackAccuracy(
    combat,
    source,
    carrier,
)
{
    const level = LevelOf(combat, source);
    return accuracyFor({
        attrs: TimelineAttrs(AttributesOf(combat, source)),
        level,
        tags: carrier?.tags || [],
        accuracy: finite(source?.accuracy),
    });
}

export function CounterAttackPreview(
    combat,
    source,
    target,
    carrier,
)
{
    if (!counterReturnActive(combat, carrier))
    {
        return null;
    }
    return StanceHit.attackHitPreview(
        combat,
        source,
        target,
        carrier,
    );
}

/** Counter replies use the same group Accuracy and Evasion decision as other offense. */
export function ResolveCounterAttack(
    combat,
    source,
    target,
    carrier,
)
{
    if (!counterReturnActive(combat, carrier))
    {
        return null;
    }
    return StanceHit.resolveAttackHit(
        combat,
        source,
        target,
        carrier,
    );
}

// Lowercase names stay for existing importers until they move to the PascalCase names.
export const attributesOf = AttributesOf;
export const timelineAttrs = TimelineAttrs;
export const counterBaseEvasion = CounterBaseEvasion;
export const levelOf = LevelOf;
export const attackAccuracy = AttackAccuracy;
export const counterAttackPreview = CounterAttackPreview;
export const resolveCounterAttack = ResolveCounterAttack;
