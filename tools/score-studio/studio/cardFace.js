// A card face as the studio draws it: the game's face under the card's live id.
// The custom art layers sit over it, with the combat-power rank badge on the art.
import { fitCardFace } from '../../../src/ui/components/card.js';
import { cardShapeCssProperties } from '../../../src/ui/models/CardSizeModel.js';
import { GlobalCardArtHtml } from '../../../src/ui/cardArtLayers.js';
import { GlobalCardArtSprites } from '../../../src/ui/globalCardArtLayers.js';
import { RankName } from '../../../src/model/combatPower.js';
import { state } from './studioState.js';
import {
    EscapeHtml,
} from './studioCore.js';
import { RomanFor } from './naming.js';
import {
    LIVE_ID_PREFIX,
    LiveCardIdFor,
    ScoreCardEntry,
} from './cardModel.js';
import { StudioText } from '../studioText.js';
import { BuildCardFace, faceRegistries } from './cardFaceBuild.js';
import designConfig from './designComponents.json' with { type: 'json' };

const CARD_SHAPE_PROPS = cardShapeCssProperties();
const RANK_BADGE_CLASS = 'studio-rank-badge';
const RANK_BADGE_SELECTOR = `:scope > .${RANK_BADGE_CLASS}`;
const BadgeText = Object.freeze({
    unranked: 'editorDock.rankBadge.unranked',
    title: 'editorDock.rankBadge.title',
    was: 'editorDock.rankBadge.was',
});
export const RankShift = Object.freeze({
    same: 'same',
    up: 'up',
    down: 'down',
});
const CUSTOM_LAYER_OVERLAY_CLASS = 'studio-custom-layer-overlay';
const MUTED_CLASS = 'studio-muted';
const FACE_ERROR_STYLE = 'padding:10px;text-align:center;';
const ElementTag = Object.freeze({
    inline: 'span',
    block: 'div',
});
// The gallery card under its live id may be a live copy; the rank badge reads the studio card.
function studioCardFor(def)
{
    const id = String(def.id || '');
    const studioId = id.startsWith(LIVE_ID_PREFIX)
        ? def.id.slice(LIVE_ID_PREFIX.length)
        : def.id;
    return state.cards.find(card => card.id === studioId) || def;
}

// naming.roman stops at X; a rank past it (Max Rank raised in Weights) shows as its number.
function rankBadgeText(rank)
{
    const rankNumber = rank
        ? String(rank)
        : StudioText(BadgeText.unranked);
    return RomanFor(rank) || rankNumber;
}

// The card's combat-power rank as a badge on the art.
// Colour shows the move against the repo baseline.
function rankBadgeParts(def, sc)
{
    const card = studioCardFor(def);
    const score = sc || ScoreCardEntry(card);
    const base = state.baselineRanks[card.id];
    const shift = RankShiftOf(score.rank, base);
    const wasText = shift === RankShift.same
        ? ''
        : StudioText(BadgeText.was, { rank: RankName(base) });
    const title = StudioText(BadgeText.title, {
        rank: RankName(score.rank),
        cp: score.cp,
        was: wasText,
    });
    return {
        text: rankBadgeText(score.rank),
        title,
        shift,
    };
}

function rankBadgeIn(container)
{
    const existing = container.querySelector(RANK_BADGE_SELECTOR);
    if (existing)
    {
        return existing;
    }
    const badge = document.createElement(ElementTag.inline);
    badge.className = RANK_BADGE_CLASS;
    container.appendChild(badge);
    return badge;
}

function cardFaceErrorHtml(def, error)
{
    const name = EscapeHtml(def.name);
    const detail = `${EscapeHtml(def.type)} (${EscapeHtml(error.message)})`;
    return `<div style="${FACE_ERROR_STYLE}"><strong>${name}</strong>`
        + `<div class="${MUTED_CLASS}">${detail}</div></div>`;
}

function renderCardFace(
    def,
    liveId,
    container,
    upgraded,
)
{
    const face = BuildCardFace(
        def,
        liveId,
        upgraded,
        container.id === designConfig.previewId,
    );
    if (!face)
    {
        return;
    }
    mountCardFace(face, container);
}

// Shapes the face, adds it, and fits its text once it is laid out.
function mountCardFace(face, container)
{
    for (const [property, value] of Object.entries(CARD_SHAPE_PROPS))
    {
        face.style.setProperty(property, value);
    }
    container.appendChild(face);
    requestAnimationFrame(() =>
    {
        if (face.isConnected)
        {
            fitCardFace(face);
        }
    });
}

function appendLayerOverlay(def, container)
{
    // Simple faces already paint the same rules inside their native artwork viewport.
    if (container.querySelector('[data-card-art="simple"]'))
    {
        return;
    }
    const html = GlobalCardArtHtml(GlobalCardArtSprites(def, faceRegistries));
    if (html)
    {
        const overlay = document.createElement(ElementTag.block);
        overlay.className = CUSTOM_LAYER_OVERLAY_CLASS;
        overlay.innerHTML = html;
        container.appendChild(overlay);
    }
}

export function RankShiftOf(rank, baseRank)
{
    if (baseRank === undefined || baseRank === rank)
    {
        return RankShift.same;
    }
    return rank > baseRank
        ? RankShift.up
        : RankShift.down;
}

export function SetRankBadge(
    container,
    def,
    sc = null,
)
{
    const badge = rankBadgeIn(container);
    try
    {
        const parts = rankBadgeParts(def, sc);
        badge.textContent = parts.text;
        badge.title = parts.title;
        badge.dataset.shift = parts.shift;
    }
    catch
    {
        badge.remove();
    }
}

// One face path for the gallery, inspector, Art preview and sandbox hand.
export function RenderCardWithLayers(
    def,
    container,
    sc = null,
    upgraded = false,
)
{
    container.innerHTML = '';
    // Resolved outside the try so a bad card throws to the caller.
    const liveId = LiveCardIdFor(def);
    try
    {
        renderCardFace(
            def,
            liveId,
            container,
            upgraded,
        );
    }
    catch (error)
    {
        container.innerHTML = cardFaceErrorHtml(def, error);
    }
    appendLayerOverlay(def, container);
    SetRankBadge(
        container,
        def,
        sc,
    );
}
