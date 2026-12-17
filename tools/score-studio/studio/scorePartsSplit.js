// The parts of a card's score as the Score Breakdown reports them: the scorer scales an all-enemies
// card's damage, Poise and enemy statuses by the enemy count inside each part, so the points that
// multiplier adds are reported as their own part. The scorer is untouched; the parts still sum to Raw.
import splitConfig from './scorePartsSplit.json' with { type: 'json' };
import { ScoreCard } from '../../../src/model/combatPower.js';
import { AreaEnemies } from './scoringRules.js';

const AREA_PART_KEY = splitConfig.areaPartName;

function areaTagOf(scoring)
{
    return scoring.cardModel?.areaTag || splitConfig.defaultAreaTag;
}

function singleTargetFace(face)
{
    const tags = face.tags.filter(tag =>
        !splitConfig.targetingTagPrefixes.some(prefix => tag.startsWith(prefix))
    );
    return {
        ...face,
        tags: [
            ...tags,
            splitConfig.singleTargetTag,
        ],
    };
}

/** The key of the separate part holding the points the all-enemies multiplier adds. */
export const AreaPartKey = AREA_PART_KEY;

/** How many enemies an all-enemies card scores against. */
export function AreaEnemyCount(scoring)
{
    return AreaEnemies(scoring);
}

/**
 * The scorer's parts with the all-enemies share lifted out of them into one part of its own:
 * each part keeps what it scores against a single enemy, and the multiplier's points stand alone.
 */
export function PartsWithAreaSplit(scored, scoring)
{
    const face = scored.face;
    const parts = scored.parts || {};
    if (!face.tags.includes(areaTagOf(scoring)))
    {
        return parts;
    }
    const single = ScoreCard(singleTargetFace(face), scoring).parts;
    const keys = new Set([
        ...Object.keys(parts),
        ...Object.keys(single),
    ]);
    const split = {};
    let areaPoints = 0;
    for (const key of keys)
    {
        const base = single[key] || 0;
        areaPoints += (parts[key] || 0) - base;
        if (base)
        {
            split[key] = base;
        }
    }
    if (areaPoints)
    {
        split[AREA_PART_KEY] = areaPoints;
    }
    return split;
}
