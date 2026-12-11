// src/content/hitReactions.js — the authored hit reactions and their block kinds, as data.
// Rules: games/ashenspire/content/combatFeel.json reactions. Block kinds and vocab:
// content/config/ui/presentation/hitReactionBlocks.json. src/model/authoredHitReactions.js
// resolves them for one hit.
import { combatFeel } from './generated/combatFeel.js';
import { uiConfig } from '../config/generated/ui.js';

export const HIT_REACTION_CATALOG = uiConfig.presentation.hitReactionBlocks.components;

export const HIT_REACTIONS = combatFeel.reactions;
