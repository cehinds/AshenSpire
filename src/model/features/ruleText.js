// A feature's rules in plain words, from the sentences in methods.json and the event and entity
// words in features.json. Studio's rule panel and the generated guide.md both use it.
import { FillTemplate } from '../textTemplate.js';

const METHOD_KEY = 'method';
const FEATURE_PARAM_TYPE = 'featureId';
const ENTITY_PARAM_TYPE = 'entity';
const QUANTITY_PARAM_TYPE = 'quantity';
const OWN_FEATURE_TOKEN = 'feature';

function featureName(catalog, featureId)
{
    return catalog.features[featureId]?.name ?? featureId;
}

function paramWord(catalog, type, value)
{
    if (type === FEATURE_PARAM_TYPE)
    {
        return featureName(catalog, value);
    }
    if (type === ENTITY_PARAM_TYPE)
    {
        return catalog.parent.entityWords?.[value] ?? value;
    }
    if (type === QUANTITY_PARAM_TYPE)
    {
        return catalog.methods.quantities?.[value] ?? value;
    }
    return value;
}

// One step, such as "lose 1 Ward", in plain words.
export function StepSentence(catalog, feature, step)
{
    const method = catalog.methods.methods[step[METHOD_KEY]];
    if (!method)
    {
        return String(step[METHOD_KEY]);
    }
    const words = {
        [OWN_FEATURE_TOKEN]: feature.name ?? feature.id,
    };
    for (const [name, type] of Object.entries(method.params ?? {}))
    {
        words[name] = paramWord(catalog, type, step[name]);
    }
    return FillTemplate(method.sentence, words);
}

// One line per rule: "When it takes damage: Ward health soaks the rest 1:1."
export function RuleSentences(catalog, feature)
{
    const words = catalog.parent.mechanicFolders ?? {};
    const join = words.sentenceJoin;
    return (feature.rules ?? []).map(rule =>
    {
        const sentences = (rule.do ?? []).map(step => StepSentence(catalog, feature, step));
        return FillTemplate(words.ruleLine, {
            event: catalog.parent.events?.[rule.on] ?? rule.on,
            sentences: sentences.join(join),
        });
    });
}
