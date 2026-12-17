// A card face as the studio draws it: the game's face under the card's live id.
// The custom art layers sit over it, with the combat-power rank badge on the art.
import { renderCard, fitCardFace } from '../../../src/ui/components/card.js';
import { cardShapeCssProperties } from '../../../src/ui/models/CardSizeModel.js';
import { reviewedCardArtCatalog } from '../../../src/content/reviewedCardArt.generated.js';
import { RankName } from '../../../src/model/combatPower.js';
import { state } from './studioState.js';
import {
    EscapeHtml,
    SafeNum,
    studioCardOverrides,
    studioRegistries,
} from './studioCore.js';
import { RomanFor } from './naming.js';
import {
    CardOwnRulesFor,
    ProjectEditedCard,
} from './cardText.js';
import {
    LIVE_ID_PREFIX,
    LiveCardIdFor,
    ScoreCardEntry,
} from './cardModel.js';
import { MatchingCustomLayers } from './artLayers.js';
import { TextGroup } from './kit/text.js';
import { DomTag } from './kit/dom.js';
import { BuildCardFace } from './cardFaceBuild.js';
import selection from './faceSelection.json' with { type: 'json' };
import faceConfig from './cardFace.json' with { type: 'json' };

const CARD_SHAPE_PROPS = cardShapeCssProperties();
const ALLOWED_BLEND_MODES = new Set(faceConfig.allowedBlendModes);
const DEFAULT_BLEND_MODE = faceConfig.defaultBlendMode;
const LayerDefault = Object.freeze(faceConfig.layerDefault);
const PERCENT = faceConfig.percent;
const PERCENT_UNIT = faceConfig.percentUnit;
const RANK_BADGE_CLASS = faceConfig.rankBadgeClass;
const RANK_BADGE_SELECTOR = faceConfig.rankBadgeSelector;
const badgeText = TextGroup(faceConfig.rankBadgeTextGroup);
export const RankShift = Object.freeze(faceConfig.rankShift);
const CUSTOM_LAYER_OVERLAY_CLASS = faceConfig.customLayerOverlayClass;
const MUTED_CLASS = faceConfig.mutedClass;
const FACE_ERROR_STYLE = faceConfig.faceErrorStyle;
const LayerStyle = Object.freeze(faceConfig.layerStyle);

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
        : badgeText.unranked();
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
        : badgeText.was({ rank: RankName(base) });
    const title = badgeText.title({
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
    const badge = document.createElement(DomTag.Span);
    badge.className = RANK_BADGE_CLASS;
    const face = container.querySelector(selection.faceSelector) ?? container;
    face.appendChild(badge);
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

function layerOpacity(layer)
{
    const percent = Math.max(0, Math.min(PERCENT, SafeNum(layer.opacity, LayerDefault.opacity)));
    return String(percent / PERCENT);
}

function layerImage(layer, asset)
{
    const image = document.createElement(DomTag.Image);
    const size = `${SafeNum(layer.scale, LayerDefault.scale)}${PERCENT_UNIT}`;
    image.src = asset.path;
    image.alt = '';
    Object.assign(image.style, {
        position: LayerStyle.position,
        left: `${SafeNum(layer.x, LayerDefault.x)}${PERCENT_UNIT}`,
        top: `${SafeNum(layer.y, LayerDefault.y)}${PERCENT_UNIT}`,
        width: size,
        height: size,
        objectFit: LayerStyle.objectFit,
        transform: LayerStyle.transform,
        opacity: layerOpacity(layer),
        mixBlendMode: ALLOWED_BLEND_MODES.has(layer.blendMode)
            ? layer.blendMode
            : DEFAULT_BLEND_MODE,
        zIndex: String(Math.round(SafeNum(layer.zIndex, LayerDefault.zIndex))),
        pointerEvents: LayerStyle.pointerEvents,
    });
    return image;
}

function appendLayerOverlay(def, container)
{
    const layers = MatchingCustomLayers(def);
    if (!layers.length)
    {
        return;
    }
    const overlay = document.createElement(DomTag.Div);
    overlay.className = CUSTOM_LAYER_OVERLAY_CLASS;
    for (const layer of layers)
    {
        const asset = reviewedCardArtCatalog.assets[layer.assetId];
        if (asset)
        {
            overlay.appendChild(layerImage(layer, asset));
        }
    }
    container.appendChild(overlay);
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

function positionRankBadge(badge, def)
{
    const config = faceConfig.rankTransform;
    const part = selection.parts.find((item) => item.id === config.part);
    const values = def.art?.components?.[part?.componentId];
    badge.style.setProperty(config.offsetX, SafeNum(values?.x, 0) + PERCENT_UNIT);
    badge.style.setProperty(config.offsetY, SafeNum(values?.y, 0) + PERCENT_UNIT);
    badge.style.scale = String(SafeNum(values?.scale, 1));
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
        positionRankBadge(badge, def);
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
