// src/content/combatFeel.js — how hard a hit feels, as data (SPEC §7.4, D51).
// The hit reaction rules are authored in games/ashenspire/content/combatFeel.json reactions and
// built from the block kinds in content/config/ui/presentation/hitReactionBlocks.json
// (src/content/hitReactions.js resolves them). content-build compiles the JSON to
// src/content/generated/combatFeel.js. This file keeps the two damage-number shares.
import { combatFeel } from './generated/combatFeel.js';
import { HIT_REACTION_CATALOG, HIT_REACTIONS } from './hitReactions.js';
import { HitReactionIssues } from '../model/hitReaction.js';

export const BIG_HIT_SHARE = combatFeel.bigHitShare;
export const HUGE_HIT_SHARE = combatFeel.hugeHitShare;

/**
 * CombatFeelIssues(reactions?, catalog?) → a list of problems, each naming its rule; [] is valid.
 * @param {object[]} reactions The hit reaction rules.
 * @param {object} catalog The block kinds.
 * @returns {string[]} The problems.
 */
export function CombatFeelIssues(reactions = HIT_REACTIONS, catalog = HIT_REACTION_CATALOG)
{
    return HitReactionIssues(reactions, catalog);
}
