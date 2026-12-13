// A headless fight around one fixture card with an optional pending damage charge, read three
// ways: the preview rows, the damage the play deals and the plan's per-damage amounts.
import fixture from '../fixtures/composed-preview-charges.json' with { type: 'json' };
import base from '../fixtures/codex-findings.json' with { type: 'json' };
import { grantAbilityCharge } from '../../src/engine/abilityRiders.js';
import { previewCard } from '../../src/engine/combat.js';
import { FIRST, StartFight, PlayFirstCard } from './codex-fixture-fight.mjs';

export const MODES = [{}, base.expandedOptions];
export const LAST = -1;

function fight(effects, options, withCharge, scenario = {})
{
    const crowded = scenario.blockEnemy !== undefined;
    const combat = StartFight({
        triggers: [],
        effects: structuredClone(effects),
    }, {
        ...options,
        ...(crowded ? { enemyIds: base.twoEnemyIds } : {}),
    });
    if (crowded)
    {
        combat.enemies[scenario.blockEnemy].block = scenario.blockAmount;
    }
    if (withCharge)
    {
        grantAbilityCharge(combat.player, structuredClone(fixture.chargeDamage));
    }
    return combat;
}

export function ShownRows(effects, options, withCharge, scenario)
{
    const combat = fight(effects, options, withCharge, scenario);
    return previewCard(combat, combat.piles.hand[FIRST].instanceId).values;
}

export function PlayedDamage(effects, options, withCharge, scenario)
{
    const combat = fight(effects, options, withCharge, scenario);
    PlayFirstCard(combat);
    return combat.eventLog
        .filter(event => event.type === fixture.damageEvent)
        .map(event => event.amount);
}

export function Total(amounts)
{
    return amounts.reduce((sum, amount) => sum + amount, FIRST);
}

/** The Health the first enemy loses to the play: what an expanded preview row reports. */
export function PlayedHealthLoss(effects, options, withCharge, scenario)
{
    const combat = fight(effects, options, withCharge, scenario);
    const before = combat.enemies[FIRST].hp;
    PlayFirstCard(combat);
    return before - combat.enemies[FIRST].hp;
}
