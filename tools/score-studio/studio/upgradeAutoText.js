// The upgraded card's text kept written from its upgraded effects (Auto), and the number edit that
// keeps it so. Auto is per card; a card with no text of its own is Auto.
import { TextFromEffects } from './effectText.js';
import {
    SetUpgradeEffectTarget,
    SetUpgradeText,
    UpgradedView,
} from './upgradeEdit.js';
import { UpgradeOf } from './upgradeBlock.js';

const autoByCard = new Map();

/** Whether the upgraded card's text is kept written from its upgraded effects. */
export function IsUpgradeAutoText(definition)
{
    if (autoByCard.has(definition.id))
    {
        return autoByCard.get(definition.id);
    }
    const written = definition.upgrade?.textTemplate;
    return !written || written === TextFromEffects(UpgradedView(definition));
}

/** Records the card's own choice for upgrade Auto text. */
export function SetUpgradeAutoText(definition, on)
{
    autoByCard.set(definition.id, on);
}

/** Rewrites the upgraded text from the upgraded effects when it was Auto before the edit. */
export function SyncUpgradeText(definition, autoBefore)
{
    if (autoBefore && definition.upgrade)
    {
        SetUpgradeText(definition, TextFromEffects(UpgradedView(definition)));
    }
}

/** Sets one number of the upgraded card's effect; Auto text follows it. */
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

/** Sets one upgraded effect's target; Auto text follows it. */
export function SetUpgradeTarget(
    definition,
    index,
    target,
)
{
    const autoBefore = IsUpgradeAutoText(definition);
    SetUpgradeEffectTarget(definition, index, target);
    SyncUpgradeText(definition, autoBefore);
}

