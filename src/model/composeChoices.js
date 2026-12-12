// A card that holds a choose-one effect asks the player which option to play before it plays,
// the same way a card of named modes does. The chosen option's effects replace the choose-one
// effect, so the engine only ever runs plain effects. Names come from the effect grammar config.
import {
    balanceCombatRules,
    effectGrammarConfig,
} from './effectConfig.js';

const { nested: NESTED } = effectGrammarConfig;
const FIRST = 0;
const ONE_ROUND = 1;
const NONE = [];
const SOURCE_ROWS = balanceCombatRules.compose.sources;

/** The ids a for-each effect can walk over (combatRules.compose.sources). */
export const COMPOSE_SOURCES = Object.keys(SOURCE_ROWS).filter(id => SOURCE_ROWS[id] instanceof Object);

function isChooseOne(effect)
{
    return effect?.op === NESTED.chooseOneOp;
}

function optionLists(effect)
{
    return (effect?.[NESTED.optionsField] ?? NONE)
        .map(option => option?.[NESTED.optionEffectsField] ?? NONE);
}

function childLists(effect)
{
    return [
        ...NESTED.effectLists.map(field => effect?.[field] ?? NONE),
        ...optionLists(effect),
    ];
}

/**
 * Every effect in the list, each followed by the effects nested in it (then, else, do and the
 * options of a choose-one). For analysis only: execution runs each effect once, where it sits.
 */
export function EffectsDeep(effects)
{
    return (effects ?? NONE).flatMap(effect => [
        effect,
        ...childLists(effect).flatMap(EffectsDeep),
    ]);
}

function firstChooseOne(effects)
{
    return EffectsDeep(effects).find(isChooseOne) ?? null;
}

/** The options of the card's first choose-one effect, however deep it nests, as { id, name }. */
export function ChooseOneOptions(def)
{
    const effect = firstChooseOne(def?.effects);
    return (effect?.[NESTED.optionsField] ?? NONE).map(option => (
        {
            id: option[NESTED.optionIdField],
            name: option[NESTED.optionNameField],
        }
    ));
}

function optionEffects(effect, chosen)
{
    const options = effect[NESTED.optionsField] ?? NONE;
    const picked = options.find(option => option[NESTED.optionIdField] === chosen) ?? options[FIRST];
    return picked?.[NESTED.optionEffectsField] ?? NONE;
}

// A chosen option runs where its choose-one stood; the wrapper's own gates (if, once per turn)
// stay with it, checked once, by running the option inside a one-round repeat that carries them.
function chosenRun(effect, chosen)
{
    const effects = expandList(optionEffects(effect, chosen), chosen);
    const gates = NESTED.gateFields.filter(field => effect[field] !== undefined);
    if (!gates.length)
    {
        return effects;
    }
    return [
        {
            op: NESTED.repeatOp,
            times: ONE_ROUND,
            ...Object.fromEntries(gates.map(field => [field, effect[field]])),
            [NESTED.repeatBodyField]: effects,
        },
    ];
}

function expandList(effects, chosen)
{
    return effects.flatMap(effect => (
        isChooseOne(effect)
            ? chosenRun(effect, chosen)
            : [expandEffect(effect, chosen)]
    ));
}

function expandEffect(effect, chosen)
{
    const lists = NESTED.effectLists.filter(field => Array.isArray(effect?.[field]));
    if (!lists.length)
    {
        return effect;
    }
    return {
        ...effect,
        ...Object.fromEntries(lists.map(field => [field, expandList(effect[field], chosen)])),
    };
}

/** The card with each choose-one effect, at any depth, replaced by the chosen option's effects. */
export function ExpandChooseOne(def, chosen)
{
    if (!firstChooseOne(def?.effects))
    {
        return def;
    }
    return {
        ...def,
        effects: expandList(def.effects, chosen),
    };
}
