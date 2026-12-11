// src/ui/authoredHitReactions.js — the game's authored hit reactions, ready to play one hit.
// Binds the content data (src/content/hitReactions.js, combatFeel hitFxInternals) to the pure
// helpers in src/model/hitReactionPlayback.js, which may not import game content.
import { combatFeel } from '../content/generated/combatFeel.js';
import { HIT_REACTION_CATALOG, HIT_REACTIONS } from '../content/hitReactions.js';
import { HitReactionPlayback } from '../model/hitReactionPlayback.js';

const PLAYBACK = HitReactionPlayback({
    reactions: HIT_REACTIONS,
    catalog: HIT_REACTION_CATALOG,
    internals: combatFeel.hitFxInternals,
});

export const {
    ResolveHit,
    HitFloaterClass,
    HitFloaterLook,
    HitSoundCues,
    HitTintFilter,
    HitReactionCssVars,
    HitReactionSquashes,
    CombatFeelIssues,
} = PLAYBACK;
