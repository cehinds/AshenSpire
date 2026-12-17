// src/content/combatExpansionLore.js — authored in games/ashenspire/content/combatExpansionLore.json;
// content-build compiles it to src/content/generated/combatExpansionLore.js. Edit the JSON,
// not this file. The comment that lived here is in games/ashenspire/content/CONTENT-NOTES.md under
// "## Combat expansion tables".
import { ApplyWorldPreset, WorldTables } from '../config/worldPresets.js';
import { combatExpansionLore as original } from './generated/combatExpansionLore.js';
const { passages } = ApplyWorldPreset(WorldTables.lore, {});
export const combatExpansionLore = passages
    ? Object.fromEntries(Object.entries(original).map(([key, text]) => [key, passages[key] ?? text]))
    : original;
