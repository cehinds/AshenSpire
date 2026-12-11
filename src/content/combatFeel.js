// src/content/combatFeel.js — how hard a hit feels, as data (SPEC §7.4, D51).
// The hit reaction rules are authored in games/ashenspire/content/combatFeel.json reactions and
// built from the block kinds in content/config/ui/presentation/hitReactionBlocks.json
// (src/model/authoredHitReactions.js resolves and checks them). content-build compiles the JSON
// to src/content/generated/combatFeel.js. This file keeps the two damage-number shares.
import { combatFeel } from './generated/combatFeel.js';

export const BIG_HIT_SHARE = combatFeel.bigHitShare;
export const HUGE_HIT_SHARE = combatFeel.hugeHitShare;
