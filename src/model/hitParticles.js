// src/model/hitParticles.js — where the pieces of a particles block fly, with no DOM.
// The numbers it needs live in the hit reaction catalog (vocab.particles and the count limit).

/**
 * particleOffsets(block, victimIsEnemy, catalog, random) → { dx, dy } in px for each piece.
 * The fan is split into one slot per piece; each piece flies at a random angle inside its slot.
 * "away" flies from the attacker: right from an enemy, left from the player.
 * @param {object} block A particles block.
 * @param {boolean} victimIsEnemy Whether the struck figure is an enemy.
 * @param {object} catalog The block catalog.
 * @param {() => number} random A 0 to 1 source.
 * @returns {{ dx: number, dy: number }[]} One row per piece, at most the catalog's count limit.
 */
export function particleOffsets(block, victimIsEnemy, catalog, random)
{
    const { away, particles } = catalog.vocab;
    const limit = catalog.kinds.particles.params.count.max;
    const count = Math.min(Math.floor(block.count), limit);
    const awayAngle = victimIsEnemy
        ? particles.awayRightDeg
        : particles.awayLeftDeg;
    const centre = block.angleDeg === away
        ? awayAngle
        : block.angleDeg;
    const slot = block.spreadDeg / count;
    const start = centre - block.spreadDeg * particles.halfShare;
    return Array.from({ length: Math.max(count, 0) }, (unused, index) =>
    {
        const radians = (start + (index + random()) * slot) * Math.PI / particles.halfTurnDeg;
        return {
            dx: Math.cos(radians) * block.distancePx,
            dy: -Math.sin(radians) * block.distancePx,
        };
    });
}
