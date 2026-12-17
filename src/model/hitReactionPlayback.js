// src/model/hitReactionPlayback.js — hit reaction rules, ready to play one hit: resolve it, then
// read the floater, sound and CSS it asks for. Pure: the caller passes the authored data in
// (src/ui/authoredHitReactions.js binds the game's own). The resolver is src/model/hitReaction.js.
import { HitReactionIssues, ReactionEvent, ResolveReaction } from './hitReaction.js';
import { FillTemplate } from './textTemplate.js';

const SIZE_PLACEHOLDER = /\{size\}/;

// A pitch that moves by this many semitones changes by this fraction of its frequency.
function SemitoneFraction(vocab, semitones)
{
    return vocab.octaveRatio ** (semitones / vocab.semitonesPerOctave) - 1;
}

function ResolveHitWith(authored, { type, hurtsPlayer = true, hp = 1, ...rest } = {})
{
    const { hitEvent, sides } = authored.catalog.vocab;
    const eventType = type === undefined
        ? hitEvent
        : type;
    const side = hurtsPlayer
        ? sides.player
        : sides.enemy;
    const event = ReactionEvent({
        ...rest,
        event: eventType,
        side,
        hp,
    });
    return ResolveReaction(event, authored.reactions, authored.catalog);
}

function HitFloaterClassWith(authored, reaction, autoClass)
{
    const { auto, floaterClass } = authored.catalog.vocab;
    const size = reaction.blocks.floater?.size ?? auto;
    return size === auto
        ? autoClass
        : floaterClass.replace(SIZE_PLACEHOLDER, size);
}

function HitFloaterLook(reaction)
{
    const floater = reaction.blocks.floater;
    return {
        tint: floater?.color ?? '',
        scale: floater?.scale ?? 1,
    };
}

function HitSoundCuesWith(authored, reaction)
{
    const vocab = authored.catalog.vocab;
    return (reaction.blocks.sound ?? []).map((block) => ({
        cue: block.cue === vocab.auto
            ? null
            : block.cue,
        options: {
            gain: block.gain,
            ...(block.pitchSpread > 0
                ? { pitchSpread: SemitoneFraction(vocab, block.pitchSpread) }
                : {}),
        },
    }));
}

function HitTintFilterWith(authored, flash)
{
    if (flash?.filter)
    {
        return flash.filter;
    }
    if (!flash?.color)
    {
        return '';
    }
    const silhouette = authored.internals.silhouette;
    const markup = FillTemplate(silhouette.markup, {
        id: silhouette.filterId,
        color: flash.color,
        opacity: flash.opacity ?? 1,
    });
    return FillTemplate(silhouette.urlTemplate, {
        markup: encodeURIComponent(markup),
        id: silhouette.filterId,
    });
}

function HitReactionCssVarsWith(authored, reaction)
{
    const { cssVars, pxUnit } = authored.internals;
    const { scale, offset } = reaction.blocks;
    const flash = reaction.blocks.flash ?? reaction.gated?.flash;
    const tintFilter = HitTintFilterWith(authored, flash);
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

function HitReactionSquashes(reaction)
{
    const { scale } = reaction.blocks;
    return Boolean(scale) && (scale.x !== 1 || scale.y !== 1);
}

/**
 * HitReactionPlayback(authored) → the hit reaction helpers, bound to one game's authored data.
 * @param {{ reactions: object[], catalog: object, internals: object }} authored The reaction
 *   rules, the block kinds (with vocab) and the hit FX internals (cssVars, pxUnit, silhouette).
 * @returns {object} ResolveHit(hit?), HitFloaterClass(reaction, autoClass),
 *   HitFloaterLook(reaction), HitSoundCues(reaction), HitTintFilter(flash),
 *   HitReactionCssVars(reaction), HitReactionSquashes(reaction) and
 *   CombatFeelIssues(reactions?, catalog?), which checks the authored rules by default.
 */
export function HitReactionPlayback(authored)
{
    return Object.freeze({
        ResolveHit: (hit) => ResolveHitWith(authored, hit),
        HitFloaterClass: (reaction, autoClass) =>
            HitFloaterClassWith(authored, reaction, autoClass),
        HitFloaterLook,
        HitSoundCues: (reaction) => HitSoundCuesWith(authored, reaction),
        HitTintFilter: (flash) => HitTintFilterWith(authored, flash),
        HitReactionCssVars: (reaction) => HitReactionCssVarsWith(authored, reaction),
        HitReactionSquashes,
        CombatFeelIssues: (reactions = authored.reactions, catalog = authored.catalog) =>
            HitReactionIssues(reactions, catalog),
    });
}
