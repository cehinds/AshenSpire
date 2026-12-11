// src/content/hitReactions.js — the authored hit reactions, ready to resolve for one hit.
// Rules: games/ashenspire/content/combatFeel.json reactions. Block kinds and vocab:
// content/config/ui/presentation/hitReactionBlocks.json.
import { combatFeel } from './generated/combatFeel.js';
import { uiConfig } from '../config/generated/ui.js';
import { ReactionEvent, ResolveReaction } from '../model/hitReaction.js';

export const HIT_REACTION_CATALOG = uiConfig.presentation.hitReactionBlocks.components;

export const HIT_REACTIONS = combatFeel.reactions;

const { hitEvent, sides } = HIT_REACTION_CATALOG.vocab;
const { cssVars, pxUnit } = combatFeel.hitFxInternals;

/**
 * ResolveHit(hit?) → the reaction one hit plays, before the player's settings gate it.
 * @param {object} hit { type, hurtsPlayer, hp, maxHp, crit, blocked, damageType, palette }.
 * @returns {object} The ResolveReaction result.
 */
export function ResolveHit({ type = hitEvent, hurtsPlayer = true, hp = 1, ...rest } = {})
{
    const side = hurtsPlayer
        ? sides.player
        : sides.enemy;
    const event = ReactionEvent({
        ...rest,
        event: type,
        side,
        hp,
    });
    return ResolveReaction(event, HIT_REACTIONS, HIT_REACTION_CATALOG);
}

const SILHOUETTE_FILTER_ID = 'hit-silhouette';
const COLOR_TOKEN = '{color}';
const OPACITY_TOKEN = '{opacity}';
const DATA_URI_PREFIX = 'data:image/svg+xml,';
const SILHOUETTE_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><filter id="'
    + SILHOUETTE_FILTER_ID
    + '"><feFlood flood-color="{color}" flood-opacity="{opacity}"/>'
    + '<feComposite in2="SourceAlpha" operator="in"/></filter></svg>';
const SIZE_PLACEHOLDER = /\{size\}/;
const { auto, floaterClass, semitonesPerOctave, octaveRatio } = HIT_REACTION_CATALOG.vocab;

// A pitch that moves by this many semitones changes by this fraction of its frequency.
const semitoneFraction = (semitones) => octaveRatio ** (semitones / semitonesPerOctave) - 1;

/**
 * HitFloaterClass(reaction, autoClass) → the damage number's classes: autoClass for size auto.
 * @param {object} reaction A gated reaction.
 * @param {string} autoClass The classes the hit's own size would give.
 * @returns {string} The classes to float the number with.
 */
export function HitFloaterClass(reaction, autoClass)
{
    const size = reaction.blocks.floater?.size ?? auto;
    return size === auto
        ? autoClass
        : floaterClass.replace(SIZE_PLACEHOLDER, size);
}

/**
 * HitFloaterLook(reaction) → the colour and size multiplier the damage number takes from its block.
 * @param {object} reaction A gated reaction.
 * @returns {{ tint: string, scale: number }} An empty tint keeps the number's own colour.
 */
export function HitFloaterLook(reaction)
{
    const floater = reaction.blocks.floater;
    return {
        tint: floater?.color ?? '',
        scale: floater?.scale ?? 1,
    };
}

/**
 * HitSoundCues(reaction) → what to play, with a null cue standing for the hit's own tier sound.
 * @param {object} reaction A gated reaction.
 * @returns {Array<{ cue: string|null, options: object }>} One entry per sound block; `options`
 *   holds the gain and, as a fraction of the pitch, the spread (left out when it is 0).
 */
export function HitSoundCues(reaction)
{
    return (reaction.blocks.sound ?? []).map((block) => ({
        cue: block.cue === auto
            ? null
            : block.cue,
        options: {
            gain: block.gain,
            ...(block.pitchSpread > 0
                ? { pitchSpread: semitoneFraction(block.pitchSpread) }
                : {}),
        },
    }));
}

/**
 * HitTintFilter(flash) -> the CSS filter a picture figure shows for a flash block.
 * @param {object} flash A flash block ({ color, opacity, filter }) or undefined.
 * @returns {string} The block's own filter; with none, a filter that paints its colour as a solid
 *   silhouette (the same look as the canvas mask); '' when there is neither.
 */
export function HitTintFilter(flash)
{
    if (flash?.filter)
    {
        return flash.filter;
    }
    if (!flash?.color)
    {
        return '';
    }
    const markup = SILHOUETTE_SVG
        .replace(COLOR_TOKEN, flash.color)
        .replace(OPACITY_TOKEN, String(flash.opacity ?? 1));
    return `url("${DATA_URI_PREFIX}${encodeURIComponent(markup)}#${SILHOUETTE_FILTER_ID}")`;
}

/**
 * HitReactionCssVars(reaction) → the custom properties the hit keyframes read, as { name: value }.
 * @param {object} reaction A gated reaction.
 * @returns {object} CSS variable names to values.
 */
export function HitReactionCssVars(reaction)
{
    const { scale, offset } = reaction.blocks;
    const flash = reaction.blocks.flash ?? reaction.gated?.flash;
    const tintFilter = HitTintFilter(flash);
    const tintShare = reaction.blocks.flash && tintFilter
        ? flash.to
        : 0;
    const push = `${offset?.dx ?? 0}${pxUnit}`;
    return {
        [cssVars.knockbackEnemy]: push,
        [cssVars.knockbackPlayer]: push,
        [cssVars.knockbackEnemyHeavy]: push,
        [cssVars.knockbackPlayerHeavy]: push,
        [cssVars.tintFilter]: tintFilter,
        [cssVars.tintEnd]: String(tintShare),
        [cssVars.squashX]: String(scale?.x ?? 1),
        [cssVars.squashY]: String(scale?.y ?? 1),
        [cssVars.squashOrigin]: scale?.origin ?? '',
    };
}

/**
 * HitReactionSquashes(reaction) → whether the reaction changes the figure's size at all.
 * @param {object} reaction A gated reaction.
 * @returns {boolean} False for a missing block or a 1 by 1 one.
 */
export function HitReactionSquashes(reaction)
{
    const { scale } = reaction.blocks;
    return Boolean(scale) && (scale.x !== 1 || scale.y !== 1);
}
