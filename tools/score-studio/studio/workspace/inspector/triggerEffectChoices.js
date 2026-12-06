// The effects a trigger's + Add offers: the Effects section's list without the effects a
// trigger cannot use (config triggersSection.hiddenEffects), since a trigger has no played card
// to ask the player a question.
import inspector from '../config/inspector.json' with { type: 'json' };
import { DefaultChoiceDeps, FeatureChoices } from './featureChoices.js';

const { triggersSection } = inspector;

/** { value, label, hint } entries for + Add on a trigger. */
export function TriggerEffectChoices(deps = DefaultChoiceDeps)
{
    return FeatureChoices(triggersSection.addPrefixes, deps)
        .filter((choice) => !triggersSection.hiddenEffects.includes(choice.value));
}
