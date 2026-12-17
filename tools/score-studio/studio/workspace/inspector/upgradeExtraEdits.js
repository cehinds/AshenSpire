// The edits behind the Upgrades section's + Add, ×, text, Auto and Preview. They join the table
// of Studio-only edits (studioEdits.js).
import inspector from '../config/inspector.json' with { type: 'json' };
import { state } from '../../studioState.js';
import {
    AddUpgradeEffect,
    AddUpgradeStatus,
    RemoveUpgradeEffect,
    SetUpgradeText,
} from '../../upgradeEdit.js';
import { SetUpgradeAutoText } from '../../upgradeAutoText.js';
import { UpgradePreview } from '../../upgradePreview.js';
import { RedrawInspector } from './inspectorRedraw.js';
import { MutateCardAsTyped, MutateUpgrade } from './upgradeMutation.js';

const { effectPrefix, statusPrefix } = inspector.studioSections.upgradeExtras;

function addUpgradeFeature(def, value)
{
    if (value.startsWith(effectPrefix))
    {
        AddUpgradeEffect(def, value.slice(effectPrefix.length));
        return;
    }
    if (value.startsWith(statusPrefix))
    {
        AddUpgradeStatus(def, value.slice(statusPrefix.length), state.scoring);
    }
}

/** The upgrade edits by action id; each names its card and takes its value last. */
export const UpgradeExtraEdits = Object.freeze({
    upgradeAdd: (cardId, value) => MutateUpgrade(cardId, (def) => addUpgradeFeature(def, value)),
    upgradeRemove: (cardId, index) => MutateUpgrade(
        cardId,
        (def) => RemoveUpgradeEffect(def, index),
    ),
    upgradeText: (cardId, text) =>
    {
        SetUpgradeAutoText({ id: cardId }, false);
        MutateCardAsTyped(cardId, (def) => SetUpgradeText(def, text));
    },
    // Turning Auto on rewrites the text from the upgraded effects in the same step.
    upgradeAuto: (cardId, on) =>
    {
        SetUpgradeAutoText({ id: cardId }, on);
        MutateUpgrade(cardId, () => undefined);
    },
    upgradePreview: (cardId, on) =>
    {
        UpgradePreview.upgraded = Boolean(on);
        RedrawInspector();
    },
});
