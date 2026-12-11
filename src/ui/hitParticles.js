// src/ui/hitParticles.js — the pieces a hit's particles blocks throw, as CSS-animated nodes.
// Each node removes itself when its life is over; the blocks arrive already gated by the player's
// settings (Effects, Hit sparks, Reduced motion, Reduce flashes), so nothing here re-checks them.
import { particleOffsets } from '../model/hitParticles.js';
import { fillTemplate } from '../model/hitReaction.js';
import { HIT_REACTION_CATALOG } from '../content/hitReactions.js';
import { PARTICLE } from '../content/hitFx.js';

const particle = PARTICLE;
const { cssVars } = particle;
const NO_ITEMS = [];

function makePiece(layer, box, offset, block)
{
    const piece = document.createElement(particle.tag);
    piece.classList.add(particle.className);
    piece.classList.add(fillTemplate(particle.shapeClass, { shape: block.shape }));
    piece.style.left = `${box.left + box.width * particle.originX}${particle.pxUnit}`;
    piece.style.top = `${box.top + box.height * particle.originY}${particle.pxUnit}`;
    const values = {
        [cssVars.dx]: `${offset.dx}${particle.pxUnit}`,
        [cssVars.dy]: `${offset.dy}${particle.pxUnit}`,
        [cssVars.ms]: `${block.lifeMs}${particle.msUnit}`,
        [cssVars.size]: `${block.sizePx}${particle.pxUnit}`,
        [cssVars.color]: block.color,
    };
    for (const [name, value] of Object.entries(values))
    {
        piece.style.setProperty(name, value);
    }
    layer.appendChild(piece);
    setTimeout(() => piece.remove(), block.lifeMs);
    return piece;
}

/**
 * spawnHitParticles(layer, anchor, reaction, measureBox, random?) → the nodes made ([] when none).
 * @param {Element} layer The fx layer.
 * @param {Element} anchor The struck figure.
 * @param {object} reaction A gated reaction.
 * @param {Function} measureBox Gives the anchor's box in the layer's pixels.
 * @param {() => number} [random] A 0 to 1 source.
 */
export function spawnHitParticles(layer, anchor, reaction, measureBox, random = Math.random)
{
    const blocks = reaction.blocks.particles ?? NO_ITEMS;
    if (!layer || !anchor || blocks.length === 0)
    {
        return [];
    }
    const box = measureBox(layer, anchor);
    const victimIsEnemy = Boolean(anchor.closest(particle.victimSelector));
    return blocks.flatMap((block) => particleOffsets(block, victimIsEnemy, HIT_REACTION_CATALOG, random)
        .map((offset) => makePiece(layer, box, offset, block)));
}

/** clearHitParticles(layer) → removes every piece in the layer, as a click-skip does for floaters. */
export function clearHitParticles(layer)
{
    for (const piece of layer?.querySelectorAll?.(particle.selector) ?? NO_ITEMS)
    {
        piece.remove();
    }
}
