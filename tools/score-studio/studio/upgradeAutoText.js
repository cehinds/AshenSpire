import { TextFromEffects } from './effectText.js';
import {
    SetUpgradeEffectTarget,
    SetUpgradeText,
    UpgradedView,
} from './upgradeEdit.js';
import { UpgradeOf } from './upgradeBlock.js';
import { OnStudioEvent, StudioEventNames } from './studioEvents.js';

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

export function SetUpgradeAutoText(definition, on)
{
    autoByCard.set(definition.id, on);
}

/** Drops the card's stored Auto choice, so its mode is read from its upgrade text again. */
export function ForgetUpgradeAutoText(definition)
{
    autoByCard.delete(definition.id);
}

// An Undo or Redo restores the text but not this per-session choice, so the mode is read from
// the restored text again: the effects' own text means Auto, anything else means custom.
OnStudioEvent(StudioEventNames.historyStep, () => autoByCard.clear());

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
