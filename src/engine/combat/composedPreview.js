import { damageReceipt } from '../../model/fixCoreMechanics.js';
import { applyStatus } from '../statuses.js';
import * as R from '../abilityRiders.js';
import {
    ExpandedPreviewContacts,
    previewExpandedActions,
} from '../combatExpansionActions.js';

// What a preview row of a composed effect (repeat, if/else, for each, chance) reports: the rows of
// the children it would run, and their total when they all deal or apply the same kind of amount.
const NONE = 0;
const ONE = 1;

export const NOT_FOUND = NONE - ONE;
export const NO_AMOUNT = NONE;
export const ONE_ENTRY = ONE;
export const TOP_DEPTH = NONE;
export const COMPOSE_STEP = ONE;
export const NO_INDEX = NOT_FOUND;

export function IsComposedOp(combat, op)
{
    return composeRules(combat).previewOps.includes(op);
}

function composeRules(combat)
{
    return combat.registries.balance.combatRules.compose;
}

export function MaxComposeDepth(combat)
{
    return composeRules(combat).maxDepth;
}

// A damage row's amount is one hit; what it deals is all its hits.
function amountOf(row, damageOp)
{
    return row.op === damageOp && Number.isFinite(row.totalDamage)
        ? row.totalDamage
        : row.value;
}

function totalOf(running, damageOp)
{
    const kinds = new Set(running.map(({ row }) => row.op));
    const numeric = running.every(({ row }) => Number.isFinite(row.value));
    if (!running.length)
    {
        return NONE;
    }
    return kinds.size === ONE && numeric
        ? running.reduce((sum, { row }) => sum + amountOf(row, damageOp), NONE)
        : null;
}

/** Fills a composed row: its children's rows and, when they agree on a kind, their total. */
export function ComposedEntry(combat, entry, planned)
{
    entry.children = planned.map(({ row }) => row).filter(Boolean);
    entry.value = totalOf(
        planned.filter(({ holds, row }) => holds && row),
        composeRules(combat).damageOp,
    );
}

/** What a composed child's step adds to its meta: the row it walks and its path in the card. */
export function StepMeta(step)
{
    const { each, effectPath } = step.meta;
    return {
        ...(each ? { each } : {}),
        effectPath,
    };
}

/** Apply accepted grants to the detached preview with the same stack rules as play. */
export function ProjectStatus({ combat, action, statusTarget, stacks })
{
    const { effect, card, source } = action;
    const tags = [...(effect.tags ?? []), ...(card.cardTags ?? card.tags ?? [])];
    applyStatus(
        combat,
        statusTarget,
        effect.status,
        stacks,
        source,
        { tags },
    );
}

/** Plan once per aimed enemy and look up repeated children by their position in the tree. */
export function ExpandedCardPreview({
    combat,
    card,
    preparedEffects,
    charges,
    shownCost,
    withoutPlayedCard,
})
{
    const p = combat.player;
    const expandedPreviewTargets = new Map();
    const previewTree = preparedEffects.some(effect => IsComposedOp(combat, effect.op));
    const expandedRow = (enemy, effect, meta) => (
        {
            effect,
            source: p,
            owner: p,
            target: enemy,
            card: card,
            meta: {
                ...R.beforeAbilityPlay(combat, p),
                energySpent: shownCost,
                ...meta,
            },
        }
    );
    const expandedPlan = (enemy, actions, heldCharges) => previewExpandedActions(combat, actions, {
        source: p,
        target: enemy,
        carrier: card,
        heldCharges,
        previewTree,
    });
    const wholeCardPlan = (enemy) =>
    {
        const used = new Set();
        const actions = preparedEffects.map((effect, index) => expandedRow(
            enemy,
            effect,
            { abilityEffectIndex: index },
        ));
        R.AttachInCardOrder(combat, actions, charges, used);
        return expandedPlan(enemy, actions, { charges, applied: [...used] });
    };
    // Keep the top-level receipt intact. Each nested group spends the same target's
    // remaining defences when the detached action queue reaches it.
    return (enemy, effectIndex, slot = null) =>
    {
        if (!expandedPreviewTargets.has(enemy.id))
        {
            expandedPreviewTargets.set(enemy.id, withoutPlayedCard(() => wholeCardPlan(enemy)));
        }
        let row = expandedPreviewTargets.get(enemy.id)[effectIndex];
        for (const index of slot?.path ?? [])
        {
            row = row?.previewChildren?.[index];
        }
        const planned = previewTree
            ? ExpandedPreviewContacts(row)
            : row;
        const contacts = planned.filter(contact => contact.id === enemy.id);
        const hitDamages = contacts.map(contact => contact.amount);
        return {
            damage: hitDamages[NO_AMOUNT] || NO_AMOUNT,
            hits: hitDamages.length,
            hitDamages,
            totalDamage: hitDamages.reduce((sum, n) => sum + n, NO_AMOUNT),
            avoidance: contacts[NO_AMOUNT]?.receipt?.avoidance,
            damageReceipt: damageReceipt(
                enemy.id,
                contacts.map(contact =>
                    contact.receipt.damageReceipt?.hits?.[contact.index]
                    || contact.receipt.damageReceipt?.hits?.[NO_AMOUNT]
                ).filter(Boolean),
            ),
        };
    };
}

// The play takes its card out of the hand before its effects run, so a walk over the hand
// must not meet it; the card goes back where it was, whatever the read does.
export function WithoutPlayedCard(
    hand,
    inst,
    read,
)
{
    const at = hand.indexOf(inst);
    if (at === NOT_FOUND)
    {
        return read();
    }
    hand.splice(at, ONE_ENTRY);
    try
    {
        return read();
    }
    finally
    {
        hand.splice(at, NO_AMOUNT, inst);
    }
}
