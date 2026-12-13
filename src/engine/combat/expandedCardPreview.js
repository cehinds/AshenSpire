import { damageReceipt } from '../../model/fixCoreMechanics.js';
import * as R from '../abilityRiders.js';
import {
    CreateExpandedSimulation,
    previewExpandedActions,
    PreviewExpandedStep,
} from '../combatExpansionActions.js';

function expandedRow(
    context,
    enemy,
    effect,
    meta,
)
{
    const {
        combat,
        player,
        action,
        shownCost,
    } = context;
    return {
        effect,
        source: player,
        owner: player,
        target: enemy,
        card: action.card,
        meta: {
            ...R.beforeAbilityPlay(combat, player),
            energySpent: shownCost,
            ...meta,
        },
    };
}

function wholeCardPlan(context, enemy)
{
    const {
        combat,
        player,
        preparedEffects,
        charges,
        action,
    } = context;
    const used = new Set();
    const actions = preparedEffects.map((effect, index) =>
        expandedRow(
            context,
            enemy,
            effect,
            { abilityEffectIndex: index },
        )
    );
    R.AttachInCardOrder(
        combat,
        actions,
        charges,
        used,
    );
    return previewExpandedActions(
        combat,
        actions,
        {
            source: player,
            target: enemy,
            carrier: action.card,
            heldCharges: {
                charges,
                applied: [...used],
            },
        },
    );
}

// Plan the children together, carrying the charge each receives in card order.
function childGroupPlan(
    context,
    groupRuns,
    enemy,
    group,
)
{
    const { combat, player } = context;
    if (!groupRuns.has(enemy.id))
    {
        groupRuns.set(enemy.id, CreateExpandedSimulation(combat));
    }
    const rows = group.effects.map((effect, index) => (
        expandedRow(
            context,
            enemy,
            effect,
            group.rowMetas[index],
        )
    ));
    return PreviewExpandedStep(
        combat,
        groupRuns.get(enemy.id),
        rows,
        {
            source: player,
            target: enemy,
            carrier: context.action.card,
            heldCharges: {
                charges: context.charges,
                applied: group.heldApplied,
            },
        },
        group.commit,
    );
}

function summarizeContacts(enemy, contacts)
{
    const hitDamages = contacts.map(contact => contact.amount);
    return {
        damage: hitDamages[0] || 0,
        hits: hitDamages.length,
        hitDamages,
        totalDamage: hitDamages.reduce((sum, amount) => sum + amount, 0),
        avoidance: contacts[0]?.receipt?.avoidance,
        damageReceipt: damageReceipt(
            enemy.id,
            contacts.map(contact =>
                contact.receipt.damageReceipt?.hits?.[contact.index]
                || contact.receipt.damageReceipt?.hits?.[0]
            ).filter(Boolean),
        ),
    };
}

/**
 * Plans expanded hits once per enemy while keeping consecutive composed groups on the same
 * detached simulation, so a later group sees the Block consumed by the earlier one.
 * @param {object} context Card, prepared effects, costs and charges for this preview.
 * @returns {Function} Reads hit amounts and receipts by enemy and effect or composed slot.
 */
export function CreateExpandedCardPreview(context)
{
    const expandedPreviewTargets = new Map();
    const groupRuns = new Map();
    return (
        enemy,
        effectIndex,
        slot = null,
    ) =>
    {
        if (!slot && !expandedPreviewTargets.has(enemy.id))
        {
            expandedPreviewTargets.set(enemy.id, wholeCardPlan(context, enemy));
        }
        if (slot && !slot.group.plans.has(enemy.id))
        {
            slot.group.plans.set(
                enemy.id,
                childGroupPlan(
                    context,
                    groupRuns,
                    enemy,
                    slot.group,
                ),
            );
        }
        const planned = slot
            ? slot.group.plans.get(enemy.id)
            : expandedPreviewTargets.get(enemy.id);
        const contacts = planned[
            slot
                ? slot.index
                : effectIndex
        ].filter(contact => contact.id === enemy.id);
        return summarizeContacts(enemy, contacts);
    };
}
