// src/ui/hitBodyKeyframes.js — writes a hit reaction's offset and scale blocks as CSS keyframes.
// The texts come from the catalog's vocab.keyframes; one rule is written per distinct motion.
import { bodyKeyframes, fillTemplate } from '../model/hitReaction.js';
import { HIT_REACTION_CATALOG } from '../content/hitReactions.js';

const templates = HIT_REACTION_CATALOG.vocab.keyframes;
const written = new Map();
let sheet = null;

function percentText(share)
{
    return String(Number((share * templates.percentScale).toFixed(templates.digits)));
}

function frameText(stop)
{
    const transform = fillTemplate(templates.transform, {
        dx: stop.dx,
        dy: stop.dy,
        x: stop.x,
        y: stop.y,
    });
    return fillTemplate(templates.frame, {
        percent: percentText(stop.share),
        transform,
    });
}

function ensureSheet()
{
    if (!sheet)
    {
        sheet = document.createElement(templates.sheetTag);
        (document.head ?? document.body).appendChild(sheet);
    }
    return sheet;
}

function nameFor(frames)
{
    if (!written.has(frames))
    {
        const name = `${templates.namePrefix}${written.size}`;
        ensureSheet().appendChild(document.createTextNode(fillTemplate(templates.rule, {
            name,
            frames,
        })));
        written.set(frames, name);
    }
    return written.get(frames);
}

/**
 * hitBodyAnimationName(reaction) → the keyframes name for the reaction's body motion, or ''
 * when the reaction moves nothing.
 */
export function hitBodyAnimationName(reaction)
{
    const stops = bodyKeyframes(reaction);
    if (stops.length === 0)
    {
        return '';
    }
    return nameFor(stops.map(frameText).join(templates.frameJoin));
}
