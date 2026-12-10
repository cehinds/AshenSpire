// The rule builder's WHEN, IF and DO lists built from the closed trigger vocabulary, so a new
// event, predicate, effect or argument in the engine shows here with no list kept by hand.
import config from './triggerVocabSchema.json' with { type: 'json' };
import {
    TriggerEffectRows,
    TriggerEventRows,
    TriggerPredicateRows,
} from '../../../src/model/triggerVocabulary.js';
import { SourceItemsOf } from './triggerOptionLists.js';
import { TriggerRuleVocab } from '../../../src/model/triggerRuleText.js';
import { Capitalise } from './studioCore.js';

const FIRST = 0;
const SELECT = config.fieldTypes.enum;
const NUMBER = config.fieldTypes.number;
const WORD_START = new RegExp(config.camelSplitPattern, config.camelSplitFlags);

function titleCase(words)
{
    return words
        .split(config.wordSeparator)
        .map(word => Capitalise(word))
        .join(config.wordSeparator);
}

function argumentLabel(name)
{
    return titleCase(name.replace(WORD_START, config.camelSplitJoin).toLowerCase());
}

function optionsOf(argument, attributes)
{
    if (argument.values)
    {
        return argument.values.map(value => (
            {
                id: value,
                label: titleCase(value),
            }
        ));
    }
    return () => SourceItemsOf(argument.source, attributes);
}

function fieldOf(argument, attributes)
{
    const type = config.fieldTypes[argument.type];
    if (!type)
    {
        return null;
    }
    const isChoice = type === SELECT;
    return {
        key: argument.name,
        label: argumentLabel(argument.name),
        type,
        required: argument.required,
        ...(isChoice
            ? { options: optionsOf(argument, attributes) }
            : {}),
    };
}

// A row can be picked only when every required argument has a field editor to fill it.
function isEditable(row)
{
    return row.arguments
        .filter(argument => argument.required)
        .every(argument => Boolean(config.fieldTypes[argument.type]));
}

function rowOf(row, attributes)
{
    return {
        id: row.id,
        label: titleCase(row.words),
        fields: row.arguments
            .map(argument => fieldOf(argument, attributes))
            .filter(Boolean),
    };
}

/**
 * { whenOptions, doOptions, predicates, effects } read from the vocabulary; attributes() feeds
 * ref lists and attributeOps are the do options the attribute rules already offer.
 */
export function VocabSchema(attributes, attributeOps)
{
    const eventKeywords = TriggerRuleVocab({}).events;
    const effectRows = TriggerEffectRows();
    const effects = effectRows.map(row => rowOf(row, attributes));
    const pickable = new Set(effectRows.filter(isEditable).map(row => row.id));
    const known = new Set(attributeOps.map(option => option.id));
    return {
        attributeOpIds: [...known],
        doOptions: [
            ...attributeOps,
            ...effects
                .filter(effect => !known.has(effect.id) && pickable.has(effect.id))
                .map(effect => (
                    {
                        id: effect.id,
                        label: effect.label,
                    }
                )),
        ],
        whenOptions: TriggerEventRows().map(row => (
            {
                id: row.id,
                label: eventKeywords[row.id] ?? titleCase(row.words),
            }
        )),
        predicates: TriggerPredicateRows()
            .filter(isEditable)
            .map(row => rowOf(row, attributes)),
        effects,
    };
}

/** The key/value pairs a new predicate or effect needs: each required field's first choice. */
export function RequiredDefaults(fields)
{
    return Object.fromEntries(fields
        .filter(field => field.required)
        .map(field => [field.key, defaultOf(field)]));
}

function defaultOf(field)
{
    if (field.type === NUMBER)
    {
        return config.defaultNumber;
    }
    if (field.type === SELECT)
    {
        const choices = Array.isArray(field.options)
            ? field.options
            : field.options?.() ?? [];
        return choices[FIRST]?.id ?? '';
    }
    return '';
}
