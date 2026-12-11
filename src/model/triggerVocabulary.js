// src/model/triggerVocabulary.js — the closed trigger vocabulary (SPEC §3.4, §3.6, §3.10) as
// data a Studio editor can render with no hand list: the events, the predicates and the effects,
// each with its words, its arguments (name, type, required) and where the options come from.
// Words and argument names come from the rule vocabulary; argument types from the effect grammar's
// own rules and games/ashenspire/content/triggerArguments.json.
import { effectGrammarConfig } from '../content/generated/effectGrammarConfig.js';
import { triggerArguments } from '../content/generated/triggerArguments.js';
import { RANGES } from './combatRanges.js';
import { COMBINE_MODES } from './modifierStack.js';
import { COMPOSE_SOURCES } from './composeChoices.js';
import { PILES, PILE_POSITIONS, TARGETS } from './schemas.js';
import { AttributeTriggerEvents } from './attributeTriggerEvents.js';
import { RULE_EFFECT_OPS } from './triggerRuleOps.js';
import { VOCAB_KINDS, VocabEntries, VocabEntry } from './ruleVocab.js';

const {
    argumentTypes: ARG_TYPES,
    ruleKinds: RULE_KINDS,
    fields: FIELD_DEFAULTS,
    optionSources: OPTION_SOURCES,
    registrySources: REGISTRY_SOURCES,
    names: NAMES,
} = triggerArguments;
const {
    predicateRules: PREDICATE_RULES,
    enumFieldRules: ENUM_FIELD_RULES,
    booleanFieldRules: BOOLEAN_FIELD_RULES,
    numericEffectFields: NUMERIC_FIELDS,
    commonEffectFields: COMMON_EFFECT_FIELDS,
} = effectGrammarConfig;


const CLOSED_EXPORTS = Object.freeze({
    TARGETS,
    RANGES,
    PILES,
    PILE_POSITIONS,
    COMBINE_MODES,
    COMPOSE_SOURCES,
});

function closedValues(source)
{
    if (source.export)
    {
        return [...CLOSED_EXPORTS[source.export]];
    }
    return source.config
        ? [...effectGrammarConfig[source.config]]
        : undefined;
}

function sourceDescriptor(id, source)
{
    const values = closedValues(source);
    const { alsoClosed, ...rest } = source;
    const builtin = alsoClosed
        ? { builtinValues: [...effectGrammarConfig[alsoClosed]] }
        : {};
    return {
        id,
        ...rest,
        ...builtin,
        ...(values
            ? { values }
            : {}),
    };
}

/** The option sources by id: the file and key a list reads, or the closed values themselves. */
export function TriggerOptionSources()
{
    return Object.fromEntries(
        Object.entries(OPTION_SOURCES)
            .filter(([id]) => id !== NAMES.note)
            .map(([id, source]) => [id, sourceDescriptor(id, source)]),
    );
}

function registrySource(registry)
{
    return REGISTRY_SOURCES[registry] ?? registry;
}

// What a validation rule of the effect grammar says about one argument.
function argumentFromRule(rule)
{
    const kind = RULE_KINDS[rule.kind];
    if (!kind)
    {
        return undefined;
    }
    const sourceName = kind.source === NAMES.registryKind
        ? registrySource(rule.registry)
        : rule[kind.source] ?? kind.source;
    return {
        type: ARG_TYPES[kind.type],
        ...(kind.source
            ? { source: sourceName }
            : {}),
        ...(rule.values
            ? { values: [...rule.values] }
            : {}),
    };
}

function argumentFromRegistry(effectEntry, name)
{
    const registry = effectEntry?.spec?.refs?.[name];
    return registry
        ? {
            type: ARG_TYPES.ref,
            source: registrySource(registry),
        }
        : undefined;
}

function argumentFromEffectRules(op, name)
{
    const enumRule = ENUM_FIELD_RULES.find(rule => rule.op === op && rule.field === name);
    if (enumRule)
    {
        return argumentFromRule({
            ...enumRule,
            kind: enumRule.source
                ? NAMES.sourceEnumKind
                : NAMES.enumKind,
        });
    }
    const isBoolean = BOOLEAN_FIELD_RULES.some(rule => (
        rule.field === name && (!rule.ops || rule.ops.includes(op))
    ));
    if (isBoolean)
    {
        return { type: ARG_TYPES.boolean };
    }
    return NUMERIC_FIELDS.includes(name)
        ? { type: ARG_TYPES.number }
        : undefined;
}

function argumentFromDefaults(name)
{
    const shared = FIELD_DEFAULTS[name];
    return shared
        ? { ...shared }
        : { type: ARG_TYPES.text };
}

function argumentOf(name, found, required)
{
    return {
        name,
        ...(found ?? argumentFromDefaults(name)),
        required: required.includes(name),
    };
}

function predicateArgument(entry, name)
{
    const rule = PREDICATE_RULES[entry.id]?.find(candidate => candidate.field === name);
    const found = rule
        ? argumentFromRule(rule)
        : undefined;
    return argumentOf(name, found, entry.required ?? []);
}

function effectArgument(entry, name)
{
    const found = argumentFromRegistry(entry, name)
        ?? argumentFromEffectRules(entry.id, name);
    return argumentOf(name, found, entry.spec?.required ?? []);
}

function effectArgumentNames(entry)
{
    const { allowed = [], required = [] } = entry.spec ?? {};
    return [...new Set([...required, ...allowed, ...COMMON_EFFECT_FIELDS])]
        .filter(name => name !== NAMES.op);
}

function predicateRow(entry)
{
    return {
        id: entry.id,
        words: entry.words,
        arguments: (entry.fields ?? []).map(name => predicateArgument(entry, name)),
    };
}

function effectRow(entry)
{
    return {
        id: entry.id,
        words: entry.words,
        category: entry.category,
        arguments: effectArgumentNames(entry).map(name => effectArgument(entry, name)),
    };
}

/** The events a rule may wait for, with their words. */
export function TriggerEventRows()
{
    return AttributeTriggerEvents().map(id => ({
        id,
        words: VocabEntry(VOCAB_KINDS.events, id)?.words,
    }));
}

/** Every closed predicate with its words and arguments. */
export function TriggerPredicateRows()
{
    return VocabEntries(VOCAB_KINDS.conditions).map(predicateRow);
}

/** The effects a rule's do may carry as raw effects, with their words and arguments. */
export function TriggerEffectRows()
{
    return RULE_EFFECT_OPS
        .map(id => VocabEntry(VOCAB_KINDS.actions, id))
        .filter(Boolean)
        .map(effectRow);
}

/** The whole closed vocabulary a trigger editor draws its lists from. */
export function TriggerVocabulary()
{
    return {
        events: TriggerEventRows(),
        predicates: TriggerPredicateRows(),
        effects: TriggerEffectRows(),
        optionSources: TriggerOptionSources(),
        targetField: NAMES.targetField,
    };
}
