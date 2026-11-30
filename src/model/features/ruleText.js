// A feature's rules in plain words, from the sentences in methods.json and the event and entity
// words in features.json. Studio's rule panel and the generated guide.md both use it.
import { FillTemplate } from '../textTemplate.js';

const METHOD_KEY = 'method';
const FEATURE_PARAM_TYPE = 'featureId';
const ENTITY_PARAM_TYPE = 'entity';
const QUANTITY_PARAM_TYPE = 'quantity';
const OWN_FEATURE_TOKEN = 'feature';
const NO_STATUS_NAMES = new Map();

// A feature's own name, else the name its status row shows, else the id itself.
function featureName(catalog, featureId, statusNames)
{
    return catalog.features[featureId]?.name ?? statusNames.get(featureId) ?? featureId;
}

function paramWord(catalog, type, value, statusNames)
{
    if (type === FEATURE_PARAM_TYPE)
    {
        return featureName(catalog, value, statusNames);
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

function isNamedRow(row, rowKeys)
{
    const id = row?.[rowKeys.idKey];
    const name = row?.[rowKeys.nameKey];
    return typeof id === 'string' && typeof name === 'string';
}

// Status id to the name its row shows, for a status that has a row but no feature file.
export function StatusNames(rows, rowKeys)
{
    if (!Array.isArray(rows) || !rowKeys)
    {
        return NO_STATUS_NAMES;
    }
    const named = rows.filter(row => isNamedRow(row, rowKeys));
    return new Map(named.map(row =>
    {
        return [
            row[rowKeys.idKey],
            row[rowKeys.nameKey],
        ];
    }));
}

// One step, such as "lose 1 Ward", in plain words.
export function StepSentence(catalog, feature, step, statusNames = NO_STATUS_NAMES)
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
        words[name] = paramWord(catalog, type, step[name], statusNames);
    }
    return FillTemplate(method.sentence, words);
}

// One line per rule: "When it takes damage: Ward health soaks the rest 1:1."
export function RuleSentences(catalog, feature, statusNames = NO_STATUS_NAMES)
{
    const words = catalog.parent.mechanicFolders ?? {};
    const join = words.sentenceJoin;
    return (feature.rules ?? []).map(rule =>
    {
        const sentences = (rule.do ?? []).map(step =>
        {
            return StepSentence(catalog, feature, step, statusNames);
        });
        return FillTemplate(words.ruleLine, {
            event: catalog.parent.events?.[rule.on] ?? rule.on,
            sentences: sentences.join(join),
        });
    });
}
