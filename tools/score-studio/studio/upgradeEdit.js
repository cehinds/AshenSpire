// Edits to a card's own upgrade block, written exactly as the game reads it.
// The game merges the block over the card (upgradedDefinition): effects and keywords replace the
// card's lists whole, so a change to either starts from a copy of the card's own list.
import editConfig from './upgradeEdit.json' with { type: 'json' };
import { IsTargetlessOp, NewEffect, NewStatusEffect } from './featureDefaults.js';
import { UpgradeOf } from './upgradeBlock.js';

const TEXT_FIELD = editConfig.textField;
const CostPool = Object.freeze({
    sp: 'sp',
    mp: 'mp',
});

function ownEffects(definition)
{
    const upgrade = UpgradeOf(definition);
    upgrade.effects ||= structuredClone(definition.effects || []);
    return upgrade.effects;
}

function ownKeywords(definition)
{
    const upgrade = UpgradeOf(definition);
    upgrade.keywords ||= [...(definition.keywords || [])];
    return upgrade.keywords;
}

/** The pools whose cost an upgrade can change. */
export const UpgradeCostPools = CostPool;

/** The card as the game plays it upgraded: the block merged over the card. */
export function UpgradedView(definition)
{
    const upgrade = definition.upgrade || {};
    return {
        ...definition,
        ...upgrade,
        effects: upgrade.effects ?? definition.effects,
        keywords: upgrade.keywords ?? definition.keywords ?? [],
        textTemplate: upgrade.textTemplate ?? definition.textTemplate,
    };
}

/** The number the upgraded card costs in the pool, or null when the upgrade leaves it alone. */
export function UpgradeCostOf(definition, pool)
{
    const field = editConfig.costFields[pool].find(name =>
        typeof definition.upgrade?.[name] === 'number'
    );
    return field
        ? definition.upgrade[field]
        : null;
}

// Clearing marks the upgrade as designer-edited only when there is an upgrade to edit.
function clearUpgradeFields(definition, fields)
{
    if (!definition.upgrade)
    {
        return;
    }
    definition._upgradeEdited = true;
    fields.forEach(field => delete definition.upgrade[field]);
}

/** Sets the upgraded card's cost in the pool; null or '' puts it back to the card's own. */
export function SetUpgradeCost(
    definition,
    pool,
    value,
)
{
    const fields = editConfig.costFields[pool];
    if (value === null || value === '' || value === undefined)
    {
        clearUpgradeFields(definition, fields);
        return;
    }
    const amount = Math.min(
        editConfig.costMax,
        Math.max(editConfig.costMin, Number(value) || 0),
    );
    const upgrade = UpgradeOf(definition);
    const charged = editConfig.chargedFields[pool];
    fields
        .filter(field => charged.includes(field) || definition[field] !== undefined)
        .forEach(field =>
        {
            upgrade[field] = amount;
        });
}

/** Adds a new effect of op to the upgraded card. */
export function AddUpgradeEffect(definition, op)
{
    ownEffects(definition).push(NewEffect(definition, op));
}

/** Adds a new applyStatus effect to the upgraded card. */
export function AddUpgradeStatus(definition, status, scoring)
{
    ownEffects(definition).push(NewStatusEffect(status, scoring));
}

/** Sets the target on one upgraded effect when that op accepts a target. */
export function SetUpgradeEffectTarget(
    definition,
    index,
    target,
)
{
    const effect = ownEffects(definition)[index];
    if (!effect || IsTargetlessOp(effect.op))
    {
        return;
    }
    effect.target = target;
}

/** Removes the upgraded card's effect at index. */
export function RemoveUpgradeEffect(definition, index)
{
    ownEffects(definition).splice(index, 1);
}

/** Adds the keyword to the upgraded card, or removes it when it already has it. */
export function ToggleUpgradeKeyword(definition, keyword)
{
    const keywords = ownKeywords(definition);
    const at = keywords.indexOf(keyword);
    if (at >= 0)
    {
        keywords.splice(at, 1);
        return;
    }
    keywords.push(keyword);
}

/** Sets the upgraded card's text; an empty text puts it back to the card's own. */
export function SetUpgradeText(definition, text)
{
    if (!text)
    {
        clearUpgradeFields(definition, [TEXT_FIELD]);
        return;
    }
    UpgradeOf(definition).textTemplate = text;
}

/** Drops an upgrade block that changes nothing, so a card with no upgrade keeps none. */
export function PruneEmptyUpgrade(definition)
{
    if (definition.upgrade && !Object.keys(definition.upgrade).length)
    {
        delete definition.upgrade;
    }
}
