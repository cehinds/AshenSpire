// The effects a trigger's + Add offers: the Effects section's list without the actions the
// actions vocabulary hides from triggers (flags.hiddenInTriggerPicker), since a trigger has no
// played card to ask the player a question.
import inspector from '../config/inspector.json' with { type: 'json' };
import { VOCAB_KINDS, VocabIdsWhere } from '../../../../../src/model/ruleVocab.js';
import { DefaultChoiceDeps, FeatureChoices } from './featureChoices.js';

const { triggersSection } = inspector;
const HIDDEN_FLAG = triggersSection.hiddenFlagPath;
const EFFECT_PREFIX = triggersSection.addPrefixes[0];

function hiddenChoiceValues()
{
    return VocabIdsWhere(VOCAB_KINDS.actions, HIDDEN_FLAG, true)
        .map((actionId) => `${EFFECT_PREFIX}${actionId}`);
}

/** { value, label, hint } entries for + Add on a trigger. */
export function TriggerEffectChoices(deps = DefaultChoiceDeps)
{
    const hidden = hiddenChoiceValues();
    return FeatureChoices(triggersSection.addPrefixes, deps)
        .filter((choice) => !hidden.includes(choice.value));
}
