import editConfig from './upgradeEdit.json' with { type: 'json' };
import {
    IsTargetlessOp,
    NewEffect,
    NewStatusEffect,
} from './featureDefaults.js';
import { UpgradeOf } from './upgradeBlock.js';

const TEXT_FIELD = editConfig.textField;
const VALUE_FIELDS = editConfig.valueFields;
const TARGET_FIELD = editConfig.targetField;
const LIMIT_FIELDS = editConfig.limitFields;
const MIN_LIMIT = editConfig.minLimit;
const SIGNATURE_SEPARATOR = editConfig.signatureSeparator;
const TRIGGER_OPS_SEPARATOR = editConfig.triggerOpsSeparator;
const TRIGGER_EVENT_SEPARATOR = editConfig.triggerEventSeparator;
const CostPool = Object.freeze({ ...editConfig.costPools });

// Effects and keywords replace the card's lists whole when merged, so edits copy them first.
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

function ownTriggers(definition)
{
    const upgrade = UpgradeOf(definition);
    upgrade.triggers ||= structuredClone(definition.triggers || []);
    return upgrade.triggers;
}

function clearUpgradeFields(definition, fields)
{
    if (!definition.upgrade)
    {
        return;
    }
    definition._upgradeEdited = true;
    fields.forEach(field => delete definition.upgrade[field]);
}

export const UpgradeCostPools = CostPool;

export function UpgradedView(definition)
{
    const upgrade = definition.upgrade || {};
    const triggers = upgrade.triggers ?? definition.triggers;
    const view = {
        ...definition,
        ...upgrade,
        effects: upgrade.effects ?? definition.effects,
        keywords: upgrade.keywords ?? definition.keywords ?? [],
        textTemplate: upgrade.textTemplate ?? definition.textTemplate,
    };
    if (triggers != null)
    {
        view.triggers = triggers;
    }
    return view;
}

export function UpgradeCostOf(definition, pool)
{
    const field = editConfig.costFields[pool].find(name =>
        Number.isFinite(definition.upgrade?.[name]),
    );
    return field
        ? definition.upgrade[field]
        : null;
}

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

export function AddUpgradeEffect(definition, op)
{
    ownEffects(definition).push(NewEffect(definition, op));
}

export function AddUpgradeStatus(
    definition,
    status,
    scoring,
)
{
    ownEffects(definition).push(NewStatusEffect(status, scoring));
}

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

export function RemoveUpgradeEffect(definition, index)
{
    ownEffects(definition).splice(index, 1);
}

export function SetUpgradeTriggerNumber(
    definition,
    triggerIndex,
    doIndex,
    field,
    value,
)
{
    const triggers = ownTriggers(definition);
    const effect = triggers[triggerIndex]?.do?.[doIndex];
    if (!effect)
    {
        return;
    }
    effect[field] = Number(value);
}

export function SetUpgradeTriggerLimit(
    definition,
    triggerIndex,
    limitKind,
    value,
)
{
    const triggers = ownTriggers(definition);
    const trigger = triggers[triggerIndex];
    if (!trigger)
    {
        return;
    }
    const {
        perCombat,
        perTurn,
        once,
    } = LIMIT_FIELDS;
    if (value === null || value === '' || value === undefined)
    {
        if (limitKind === perCombat)
        {
            delete trigger[once];
            delete trigger[perCombat];
        }
        else if (limitKind === perTurn)
        {
            delete trigger[perTurn];
        }
        return;
    }
    const count = Math.max(MIN_LIMIT, Math.round(Number(value) || MIN_LIMIT));
    if (limitKind === perCombat)
    {
        if (count === MIN_LIMIT)
        {
            trigger[once] = true;
            delete trigger[perCombat];
        }
        else
        {
            trigger[perCombat] = count;
            delete trigger[once];
        }
        if (trigger[perTurn] && trigger[perTurn] >= count)
        {
            delete trigger[perTurn];
        }
        return;
    }
    if (limitKind === perTurn)
    {
        trigger[perTurn] = count;
        if (trigger[once])
        {
            delete trigger[once];
        }
        if (trigger[perCombat] && trigger[perCombat] <= count)
        {
            delete trigger[perCombat];
        }
    }
}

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

export function SetUpgradeText(definition, text)
{
    if (!text)
    {
        clearUpgradeFields(definition, [TEXT_FIELD]);
        return;
    }
    UpgradeOf(definition).textTemplate = text;
}

export function PruneEmptyUpgrade(definition)
{
    if (definition.upgrade && !Object.keys(definition.upgrade).length)
    {
        delete definition.upgrade;
    }
}

function effectSignature(effect)
{
    return [
        effect?.op || '',
        effect?.status || '',
        effect?.attribute || '',
    ].join(SIGNATURE_SEPARATOR);
}

function triggerSignature(trigger)
{
    const ops = (trigger?.do || []).map(effectSignature).join(TRIGGER_OPS_SEPARATOR);
    return `${trigger?.on || ''}${TRIGGER_EVENT_SEPARATOR}${ops}`;
}

/** True when upgrade.effects or upgrade.triggers no longer matches the base card's op/trigger shape. */
export function UpgradeDivergesFromBase(definition)
{
    const upgrade = definition?.upgrade;
    if (!upgrade)
    {
        return false;
    }
    if (Array.isArray(upgrade.effects))
    {
        const baseSigs = (definition.effects || []).map(effectSignature);
        const upSigs = upgrade.effects.map(effectSignature);
        if (baseSigs.length !== upSigs.length || baseSigs.some((sig, idx) => sig !== upSigs[idx]))
        {
            return true;
        }
    }
    if (Array.isArray(upgrade.triggers))
    {
        const baseSigs = (definition.triggers || []).map(triggerSignature);
        const upSigs = upgrade.triggers.map(triggerSignature);
        if (baseSigs.length !== upSigs.length || baseSigs.some((sig, idx) => sig !== upSigs[idx]))
        {
            return true;
        }
    }
    return false;
}

function copyNumericOverrides(target, previous)
{
    for (const field of VALUE_FIELDS)
    {
        if (Number.isFinite(previous?.[field]) && field in target)
        {
            target[field] = previous[field];
        }
    }
    if (previous?.[TARGET_FIELD] && !IsTargetlessOp(target.op))
    {
        target[TARGET_FIELD] = previous[TARGET_FIELD];
    }
}

/** Rebases upgrade.effects and upgrade.triggers onto the base card while keeping matching numeric bumps. */
export function SyncUpgradeFromBase(definition)
{
    const upgrade = definition?.upgrade;
    if (!upgrade)
    {
        return;
    }
    if (Array.isArray(upgrade.effects))
    {
        const oldEffects = upgrade.effects;
        const baseEffects = definition.effects || [];
        upgrade.effects = baseEffects.map((effect, idx) =>
        {
            const next = structuredClone(effect);
            const prev = oldEffects[idx];
            if (prev && effectSignature(prev) === effectSignature(next))
            {
                copyNumericOverrides(next, prev);
            }
            return next;
        });
    }
    if (Array.isArray(upgrade.triggers))
    {
        const oldTriggers = upgrade.triggers;
        const baseTriggers = definition.triggers || [];
        if (!baseTriggers.length)
        {
            delete upgrade.triggers;
        }
        else
        {
            upgrade.triggers = baseTriggers.map((trigger, tIdx) =>
            {
                const next = structuredClone(trigger);
                const prev = oldTriggers[tIdx];
                if (prev && prev.on === next.on)
                {
                    const {
                        perCombat,
                        perTurn,
                        once,
                    } = LIMIT_FIELDS;
                    if (prev[perCombat] !== undefined)
                    {
                        next[perCombat] = prev[perCombat];
                        delete next[once];
                    }
                    else if (prev[once] !== undefined)
                    {
                        next[once] = prev[once];
                        delete next[perCombat];
                    }
                    if (prev[perTurn] !== undefined)
                    {
                        next[perTurn] = prev[perTurn];
                    }
                    (next.do || []).forEach((eff, dIdx) =>
                    {
                        const prevEff = prev.do?.[dIdx];
                        if (prevEff && effectSignature(prevEff) === effectSignature(eff))
                        {
                            copyNumericOverrides(eff, prevEff);
                        }
                    });
                }
                return next;
            });
        }
    }
}
