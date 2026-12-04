import { TextFromEffects } from './effectText.js';
import {
    SetUpgradeEffectTarget,
    SetUpgradeText,
    UpgradedView,
} from './upgradeEdit.js';
import { UpgradeOf } from './upgradeBlock.js';

const autoByCard = new Map();

export function IsUpgradeAutoText(definition)
{
    if (autoByCard.has(definition.id))
    {
        return autoByCard.get(definition.id);
    }
    const written = definition.upgrade?.textTemplate;
    return !written || written === TextFromEffects(UpgradedView(definition));
}

// Auto on is not stored: it is read from the text (Auto writes the effects' text in the same
// step), so an Undo that restores custom text also restores the custom mode.
export function SetUpgradeAutoText(definition, on)
{
    if (on)
    {
        autoByCard.delete(definition.id);
        return;
    }
    autoByCard.set(definition.id, false);
}

export function SyncUpgradeText(definition, autoBefore)
{
    if (autoBefore && definition.upgrade)
    {
        SetUpgradeText(definition, TextFromEffects(UpgradedView(definition)));
    }
}

export function SetUpgradeNumber(
    definition,
    index,
    field,
    value,
)
{
    const autoBefore = IsUpgradeAutoText(definition);
    UpgradeOf(definition).effects[index][field] = value;
    SyncUpgradeText(definition, autoBefore);
}

export function SetUpgradeTarget(
    definition,
    index,
    target,
)
{
    const autoBefore = IsUpgradeAutoText(definition);
    SetUpgradeEffectTarget(
        definition,
        index,
        target,
    );
    SyncUpgradeText(definition, autoBefore);
}
