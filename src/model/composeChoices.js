// A card that holds a choose-one effect asks the player which option to play before it plays,
// the same way a card of named modes does. The chosen option's effects replace the choose-one
// effect, so the engine only ever runs plain effects. Names come from the effect grammar config.
import { effectGrammarConfig } from '../content/generated/effectGrammarConfig.js';
import { balanceCombatRules } from '../content/generated/balanceCombatRules.js';

const { nested: NESTED } = effectGrammarConfig;
const FIRST = 0;
const NONE = [];
const SOURCE_ROWS = balanceCombatRules.compose.sources;

/** The ids a for-each effect can walk over (combatRules.compose.sources). */
export const COMPOSE_SOURCES = Object.keys(SOURCE_ROWS).filter(id => SOURCE_ROWS[id] instanceof Object);

function isChooseOne(effect)
{
    return effect?.op === NESTED.chooseOneOp;
}

/** The options of the card's choose-one effect as { id, name }, or none. */
export function ChooseOneOptions(def)
{
    const effect = (def?.effects ?? NONE).find(isChooseOne);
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

/** The card with each choose-one effect replaced by the chosen option's effects (default: first). */
export function ExpandChooseOne(def, chosen)
{
    if (!(def?.effects ?? NONE).some(isChooseOne))
    {
        return def;
    }
    return {
        ...def,
        effects: def.effects.flatMap(effect => (
            isChooseOne(effect)
                ? optionEffects(effect, chosen)
                : [effect]
        )),
    };
}
