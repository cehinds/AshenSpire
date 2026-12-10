// Shared tactical numbers and tag riders; balance exposes these same objects.
// Authored in games/ashenspire/content/combatIntent.json, combatMatchups.json and
// combatExpansionMatchups.json (notes in games/ashenspire/content/CONTENT-NOTES.md,
// "Combat matchups"); content-build compiles them to src/content/generated/.
// Edit the JSON, not this file. The "$note" keys are the [NOTE] blocks.
import { combatIntent } from './generated/combatIntent.js';
import { combatMatchups } from './generated/combatMatchups.js';
import { combatExpansionMatchups } from './generated/combatExpansionMatchups.js';
export { combatIntent, combatMatchups, combatExpansionMatchups };
