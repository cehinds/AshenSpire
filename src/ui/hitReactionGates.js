// src/ui/hitReactionGates.js — the one table of gate checks a hit reaction's blocks name.
// A gate is on when its player setting blocks the kinds that list it; the names and what each
// reads are in content/config/ui/presentation/hitReactionBlocks.json gates.
import { effectsOff, FxOff, motionOff } from './performance.js';
import { reducedMotionRequested } from './motion.js';
import { HIT_REACTION_CATALOG } from '../content/hitReactions.js';
import { ResolveHit } from '../model/authoredHitReactions.js';
import { WithoutGatedKinds } from '../model/hitReaction.js';

const bodyHasClass = (name) => globalThis.document?.body?.classList.contains(name) === true;

const GATE_SOURCES = {
    fxOff: (arg) => FxOff(arg),
    effectsOff: () => effectsOff(),
    motionOff: (arg) => motionOff(arg),
    reducedMotion: () => reducedMotionRequested(),
    bodyClass: (arg) => bodyHasClass(arg),
};

/**
 * GateIsOn(name) → whether the player's settings block the kinds behind this gate.
 * @param {string} name A gate name from the block catalog.
 * @returns {boolean} True when the gate blocks.
 */
export function GateIsOn(name)
{
    const gate = HIT_REACTION_CATALOG.gates[name];
    return GATE_SOURCES[gate.source](gate.arg);
}

/**
 * GatedReaction(resolved) → the reaction without the kinds the current settings switch off.
 * @param {object} resolved A ResolveReaction result.
 * @returns {object} The gated reaction.
 */
export function GatedReaction(resolved)
{
    return WithoutGatedKinds(resolved, HIT_REACTION_CATALOG, GateIsOn);
}

/**
 * GatedHit(hit?) → the reaction one hit plays under the current settings.
 * @param {object} hit See ResolveHit.
 * @returns {object} The gated reaction.
 */
export function GatedHit(hit)
{
    return GatedReaction(ResolveHit(hit));
}
