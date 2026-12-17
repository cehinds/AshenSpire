import { configuredModule } from '../model/profileModule.js';
import {
    armsAsCoreCounter,
    isSpellCounter,
    configuredStance,
    StanceTag,
} from '../model/profileStance.js';
import { TriangleRules, COUNTER_MANEUVER } from '../model/stanceTriangle.js';
import { profileDamageReceipt } from './gameProfileCombat.js';
import {
    previewDamageHits,
    damagePreviewState,
    previewAttackerView,
} from './combatDamagePreview.js';
import { expandedEnemyMove, enemyMoveCarrier } from './combatCardTactics.js';
import { CounterBlockGrant } from './combatMatchups.js';
import { PreviewHitBlocked } from './previewPrevention.js';
import { CounterAnswersEvadedHits } from '../model/preventionRules.js';
import { counterCoversAttack } from './combatReactions.js';
import { rememberCombatStance } from './concurrentStances.js';
import {
    counterRuleActive,
    counterReturnSpent,
    counterBeats,
    counterStacksAfterCard,
    counterReturn,
    CounterHitAnswers,
} from './counterRule.js';
import { counterStackCount } from './guardStacks.js';
import { FixCoreCounterStacks } from '../model/fixCoreMechanics.js';
import { EnemyMoveOf } from '../model/enemyMoveSet.js';
import { enemyMoveDamage } from '../model/state.js';

// A hit Evade takes for certain has no chance to connect (Core Evade is a held stack).
const CERTAIN_MISS = 0;

// Under the triangle the forecast stands the defender in the row the play really enters: the
// card's triangle stance and its tag (setProfileStance), not the old maneuver.
export function TriangleCounterRow(ctx, card, legacyRow)
{
    if (!TriangleRules(ctx))
    {
        return legacyRow;
    }
    const carrier = card || { combatProfile: legacyRow };
    const tag = StanceTag(carrier, ctx);
    return {
        ...legacyRow,
        maneuver: configuredStance(carrier, ctx),
        ...(tag ? { tag } : {}),
    };
}

/** Forecasts a Counter from a revealed attack, using its committed move on detached combatants. */
export function CounterPreviewAgainst(ctx, enemy, intent, card = null, projected = null, baseHp = 0)
{
    if (
        !counterRuleActive(ctx) || !enemy?.alive || !intent || intent.hidden
        || intent.revealed === false || enemy.intent?.damage == null
    )
    {
        return null;
    }
    const maneuver = intent.profile?.maneuver;
    if (!maneuver)
    {
        return null;
    }
    // Distinguish a revealed but uncovered attack from one the observer cannot read.
    if (card && !counterCoversAttack(ctx, card, intent.profile, 'damage'))
    {
        return { uncovered: true };
    }
    if (card && configuredModule(ctx, 'stances') && !armsAsCoreCounter(ctx, card))
    {
        return { uncovered: true };
    }
    // The card-stack rule has no owner-cycle limit: every landed covered hit answers while stacks remain.
    if (
        !FixCoreCounterStacks(ctx) && counterReturnSpent(ctx.player)
        && !(ctx.reactionRules?.contactPolicy === 'perHit' && ctx.phase === 'enemy' && card)
    )
    {
        return { uncovered: true, spent: true };
    }
    const move = expandedEnemyMove(
        enemy,
        EnemyMoveOf(ctx.registries, enemy, intent.moveId) || {},
        intent.moveId,
        ctx,
    );
    const carrier = enemyMoveCarrier(enemy, move, intent.moveId, ctx);
    // Live plays the move's current damage (enemyMoveActions), so the return is priced from it too;
    // an id the registry cannot resolve keeps the intent's own damage.
    const moveDamage = enemyMoveDamage(enemy, move) ?? enemy.intent.damage;
    // Price against the defender after the card's immediate defense and stance entry.
    const base = projected || ctx.player;
    const spell = card && isSpellCounter(card);
    const legacyRow = spell
        ? {
            maneuver: configuredStance(card),
            camp: 'spell',
            range: card.combatProfile?.range || 'reach',
        }
        : { maneuver: COUNTER_MANEUVER, camp: 'physical', range: 'melee' };
    const defender = {
        ...base,
        combatStance: TriangleCounterRow(ctx, card, legacyRow),
    };
    // Many Forms retains the stance the defender leaves.
    rememberCombatStance(ctx, defender, base.combatStance);
    if (projected)
    {
        ctx = { ...ctx, player: projected };
    }
    const hits = ctx.reactionRules?.contactPolicy === 'perHit'
        ? 1
        : Math.max(1, Math.floor(enemy.intent.hits ?? 1));
    const advantaged = counterBeats(ctx, maneuver);
    const state = damagePreviewState(ctx, defender);
    let prevented = null;
    let missedHits = 0;
    let returnsPriced = 0;
    const total = { hp: 0, poise: 0, block: 0 };
    let incoming = 0;
    // A new Counter adds its resulting Block as stacks before contact.
    const cardStacks = FixCoreCounterStacks(ctx);
    // A projected defender has already received the card's immediate stack grant and any intervening turn-end grants.
    const stacks = projected && cardStacks
        ? counterStackCount(projected)
        : card
        ? counterStacksAfterCard(ctx.player, base.block, ctx, card)
        : counterStackCount(ctx.player);
    let held = stacks;
    const perHit = [];
    for (let hit = 0; hit < hits; hit++)
    {
        // Later contacts see earlier Reflect, Poise and stance changes on the detached state.
        const view = previewAttackerView(state, enemy);
        // A hit Invulnerability or Decoy blocks lands nothing: the Counter neither spends nor returns.
        const blocked = PreviewHitBlocked(state, state.defender, view.previewCtx, {
            source: enemy,
            attacker: view.attacker,
            carrier,
            amount: enemy.intent.damage,
        });
        if (blocked)
        {
            prevented = blocked;
            missedHits += 1;
            continue;
        }
        const probe = profileDamageReceipt(
            view.previewCtx,
            view.attacker,
            state.defender,
            moveDamage,
            carrier,
        );
        const seen = probe.damageReceipt?.hits?.[0]?.incoming ?? 0;
        // A hit Evade takes answers only when counter.answerEvadedHits says so, as live.
        const evaded = probe.hitChance === CERTAIN_MISS;
        missedHits += evaded
            ? 1
            : 0;
        // Card-stack rule (same predicate as counterReturnForReceipt): a hit answers only while stacks are held and it has incoming damage; each answered hit spends consumePerHit.
        const answersHit = !evaded || CounterAnswersEvadedHits(ctx);
        const answered = answersHit && (!cardStacks || CounterHitAnswers(held, seen));
        const row = !answered
            ? { hp: 0, poise: 0, block: 0 }
            : cardStacks
            ? counterReturn(ctx, seen, advantaged, { stacks: held, base: baseHp })
            : counterReturn(ctx, seen, advantaged, {
                stacks,
                base: returnsPriced === 0 ? baseHp : 0,
            });
        if (answered && cardStacks)
        {
            perHit.push({ incoming: seen, stacksBefore: held, hp: row.hp, poise: row.poise });
            held = Math.max(0, held - cardStacks.consumePerHit);
        }
        const granted = CounterBlockGrant(state.previewCtx, state.defender, row.block);
        state.defender.block = (state.defender.block || 0) + granted;
        const landed = previewDamageHits(
            ctx,
            enemy,
            defender,
            moveDamage,
            carrier.tags || [],
            carrier,
            1,
            state,
        );
        // An attacker killed by Reflect cannot receive the Counter.
        if (landed.attackerDead)
        {
            return { uncovered: true, attackerDies: true };
        }
        // As live, the base is paid on the first answered hit that returns or carries damage.
        const paidBase = answered && (row.hp > 0 || seen > 0);
        returnsPriced += paidBase
            ? 1
            : 0;
        incoming += answersHit
            ? seen
            : 0;
        total.hp += row.hp;
        total.poise += row.poise;
        total.block += granted;
    }
    // No hit landed: the action is avoided live, so the Counter is neither spent nor returns.
    if (missedHits === hits)
    {
        return { uncovered: true, prevented };
    }
    return {
        incoming,
        advantaged,
        hits,
        stacks,
        base: baseHp,
        ...total,
        ...(cardStacks ? { perHit } : {}),
    };
}
