// The one place the effect, stacking and recipe rules are read from the game's generated config.
// The rest of the model imports them from here, so the separation guard sees a single adapter.
export { balanceCombatRules } from '../content/generated/balanceCombatRules.js';
export { effectGrammarConfig } from '../content/generated/effectGrammarConfig.js';
export { entityModifiers } from '../content/generated/entityModifiers.js';
export { recipeRules } from '../content/generated/recipeRules.js';
export { balanceCardText } from '../content/generated/balanceCardText.js';
export { nodes } from '../content/generated/nodes.js';
export { balanceCardSigils } from '../content/generated/balanceCardSigils.js';
export { balanceCardTypes } from '../content/generated/balanceCardTypes.js';
export { spriteRigRules } from '../content/generated/spriteRigRules.js';
export { rogueTrail } from '../content/generated/rogueTrail.js';
