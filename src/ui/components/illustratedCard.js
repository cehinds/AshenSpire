import { UiPaint } from '../uiPaint.js';
// Renders an illustrated playing card face from CARD_COMPONENTS and balance.illustratedCard.
import { balance } from '../../content/balance.js';
import { CARD_COMPONENTS } from '../../content/cardComponents.generated.js';
import { FACE_EFFECT_LINES } from '../../model/cardFaceProjection.js';
import { assetUrl } from '../assetmap.js';
import { cardArtLayersHtml } from '../cardArtLayers.js';
import {
  CARD_ART_LEGACY,
  CARD_ART_REVIEWED,
  cardArtStyle,
} from '../cardArtStyle.js';
import { playingCardArt } from '../cardArtwork.js';
import { cardCutoutUrl } from '../layeredCardArt.js';
import { UI_COMPONENTS as UI } from '../models/UiComponentId.js';
import { rankAnchor } from './cardLayout.js';
import { cardTagRailHtml } from './cardTagSymbols.js';
import {
  CardFooterWords,
  cardSigilsHtml,
} from './combatSigilView.js';
import { fitIllustratedCards } from './illustratedCardFitter.js';
import { UNBUDGETED_CLAUSE_KINDS } from '../../model/cardFaceProjection.js';
import { FitSettingsFor } from './fitRules.js';
import { FittedLayer, LayerFitFor, PinTargetOf } from './layerFit.js';
import { RulesFaceAttributes, RulesFontScale, RulesTextAlign, RulesTextBoxStyle } from './rulesTextBox.js';
import { esc } from './tooltip.js';
import {
  FaceTintAttribute,
  FaceTintStyle,
} from './tokenStyle.js';

const CARD_CFG = balance.illustratedCard;
const ART_CFG = CARD_CFG.artwork;
const ART_KINDS = ART_CFG.kinds;
const ART_FITS = ART_CFG.fits;
const ART_PROPS = ART_CFG.styleProperties;
const BIND = CARD_CFG.bindings;
const CLIPS = CARD_CFG.clips;
const COSTS = CARD_CFG.costLayouts;
const RULES_CFG = CARD_CFG.rules;
const SIGIL_CFG = CARD_CFG.sigilFooter;
const CSS_NONE = 'none';
const RANK_CFG = CARD_CFG.rankText;
const FACE_LINE_RE = /class="face-line"/;
const FACE_LINE_GLOBAL_RE = /class="face-line"/g;
const FACE_LINE_OPEN_RE = /<span class="face-line"([^>]*)>/g;
const FACE_LINE_TAG_RE = /<span class="face-line"/g;
const SIMPLE_ART_STYLE = ' style="position:relative;display:block;width:100%;'
  + 'height:100%;overflow:hidden;isolation:isolate"';

export const CARD_LAYERS = Object.freeze({ ...CARD_CFG.layers });

export function illustratedArtwork(
  ref,
  id,
  {
    large = false,
    equipmentArt = null,
    extended,
    definition,
    preview,
    registries,
    style,
  } = {},
)
{
  const override = CARD_COMPONENTS.cards[id]?.layers.find(
    layer => layer.bind === BIND.artwork,
  )?.href;
  const study = !override && registries?.roadArt?.(definition);
  if (study) return study;
  const existing = playingCardArt(ref, {
    large,
    extended,
    definition,
    preview,
    registries,
    style,
  });
  const mode = style ?? cardArtStyle();
  const skipUnpainted = !existing
    && definition
    && Object.hasOwn(definition, 'cardTags')
    && mode !== CARD_ART_LEGACY
    && mode !== CARD_ART_REVIEWED;
  if (skipUnpainted)
  {
    return null;
  }
  if (existing?.kind === ART_KINDS.simple || existing?.extended)
  {
    return {
      ...existing,
      equipment: false,
    };
  }
  if (override)
  {
    return {
      path: override,
      kind: ART_KINDS.illustrated,
      equipment: false,
    };
  }
  if (existing?.kind === ART_KINDS.official)
  {
    return {
      ...existing,
      equipment: false,
    };
  }
  if (equipmentArt)
  {
    return {
      path: equipmentArt,
      kind: ART_KINDS.equipment,
      equipment: true,
    };
  }
  return existing
    ? {
      ...existing,
      equipment: false,
    }
    : null;
}

// The parchment rules box grows upward only when the card shows a badge there (art.json, textBox.boxGrow).
export const rulesBoxGrow = (model) =>
{
  const { withBadge, withoutBadge } = RULES_CFG.textBox.boxGrow;
  const grow = model?.rankBadge
    ? withBadge
    : withoutBadge;

  return Math.max(0, Number(grow) || 0);
};

function growBox(layer, grow)
{
  const lift = layer.h * grow;
  return {
    ...layer,
    y: layer.y - lift,
    h: layer.h + lift,
  };
}

/** Computes the panel interior clip polygon for a height scale factor k. */
export function panelInterior(k = 1)
{
  const top = (CLIPS.panelEdgeInsetPercent * k).toFixed(2);
  const bottom = (CLIPS.percentScale - CLIPS.panelEdgeInsetPercent * k).toFixed(2);
  const side = CLIPS.panelSideInsetPercent;
  const right = CLIPS.percentScale - side;
  return `${side}% ${top}%,${right}% ${top}%,${right}% ${bottom}%,${side}% ${bottom}%`;
}

function buildComponentPlane(layer, position, body, clip, zIndex, id = layer.id, cut = null)
{
  const mask = cut ? `clip-path:polygon(${cut});` : '';
  const outerClip = layer.clip ? `clip-path:${clip};` : '';
  return `<div class="ic-plane" data-card-layer="${zIndex}"`
    + ` style="z-index:${zIndex};${outerClip}">`
    + `<div class="ic-layer" data-component="${esc(id)}" style="${position}${mask}">`
    + `${body}</div></div>`;
}

function formatShiftedCost(costs, text)
{
  if (!costs.shift)
  {
    return text;
  }
  const dir = costs.shift < 0 ? 'down' : 'up';
  return `<span class="cost-shift" data-shift="${dir}">${text}</span>`;
}

function buildCardClip(doc)
{
  if (!doc.clipPolygon)
  {
    return CLIPS.defaultPolygon;
  }
  const scale = CLIPS.percentScale;
  const points = doc.clipPolygon.map(([x, y]) => `${x * scale}% ${y * scale}%`).join(',');
  return `polygon(${points})`;
}

function buildCardValues(model, rules)
{
  const typeParts = [
    model.type?.label,
    model.type?.subtype,
    model.type?.abilityLabel,
    model.type?.weaponArt,
  ].filter(Boolean);
  const variable = model.costs.variable;
  const staminaRaw = esc(variable ? COSTS.variableText : model.costs.stamina ?? 0);
  return {
    name: esc(model.name),
    rules,
    tags: esc(typeParts.join(COSTS.typeSeparator)),
    action: esc(variable ? COSTS.variableText : model.costs.action),
    mana: esc(model.costs.mana ?? 0),
    stamina: formatShiftedCost(model.costs, staminaRaw),
  };
}

function prepareRulesMarkup(rules, completeRules)
{
  const faceRules = FACE_LINE_RE.test(rules);
  let faceLineCount = 0;
  const renderedRules = faceRules && !completeRules
    ? rules.replace(FACE_LINE_OPEN_RE, (match, attrs) =>
    {
      if (UNBUDGETED_CLAUSE_KINDS.some(kind => attrs.includes(kind)))
      {
        return match;
      }
      const overflow = faceLineCount++ >= RULES_CFG.maxCompactLines;
      const flag = overflow ? ' data-face-overflow="true"' : '';
      return `<span class="face-line"${attrs}${flag}>`;
    })
    : rules;
  if (faceRules && completeRules)
  {
    faceLineCount = (rules.match(FACE_LINE_GLOBAL_RE) || []).length;
  }
  return {
    faceRules,
    faceLineCount,
    renderedRules,
  };
}

function fitLayer(layer, context)
{
  const fit = LayerFitFor(layer.id);
  if (!fit || context.fitting)
  {
    return layer;
  }
  const { doc } = context;
  const source = doc.layers.find(candidate => candidate.id === PinTargetOf(fit));
  const base = source
    ? resolveLayerGeometry(source, {
      ...context,
      fitting: true,
    })
    : null;

  return FittedLayer(layer, base, fit, doc.width);
}

function resolveLayerGeometry(source, context)
{
  const { doc, model, equipmentArtwork, faceRules } = context;
  let layer = equipmentArtwork && source.bind === BIND.artwork
    ? {
      ...source,
      ...doc.equipmentArtwork,
    }
    : source;
  if (faceRules && layer.bind === BIND.rules)
  {
    layer = {
      ...layer,
      autoFit: true,
      maxLines: FACE_EFFECT_LINES,
    };
  }
  if (model.faceType && layer.bind === BIND.tags)
  {
    layer = {
      ...layer,
      fontSize: RULES_CFG.faceTypeFontSize,
      minFontSize: RULES_CFG.faceTypeMinFontSize,
      maxFontSize: RULES_CFG.faceTypeFontSize,
      fontWeight: RULES_CFG.faceTypeFontWeight,
      maxLines: RULES_CFG.faceTypeMaxLines,
      autoFit: true,
    };
  }
  if (model.sigils)
  {
    const lift = doc.height * SIGIL_CFG.liftRatio;
    if (layer.id === BIND.panel || layer.bind === BIND.rules)
    {
      layer = {
        ...layer,
        y: layer.y - lift,
      };
    }
    if (layer.bind === BIND.artwork)
    {
      layer = {
        ...layer,
        h: layer.h - lift,
      };
    }
    if (layer.bind === BIND.tags)
    {
      layer = {
        ...layer,
        x: doc.width * SIGIL_CFG.xRatio,
        y: doc.height * SIGIL_CFG.yRatio,
        w: doc.width * SIGIL_CFG.wRatio,
        h: doc.height * SIGIL_CFG.hRatio,
      };
    }
  }
  if (layer.id === BIND.panel || layer.bind === BIND.rules)
  {
    layer = growBox(layer, rulesBoxGrow(model));
  }
  layer = fitLayer(layer, context);
  const override = context.componentOverrides?.[layer.id];
  if (override && typeof override === 'object')
  {
    const pct = CLIPS.percentScale;
    const dx = Number.isFinite(override.x) ? (doc.width * override.x) / pct : 0;
    const dy = Number.isFinite(override.y) ? (doc.height * override.y) / pct : 0;
    layer = {
      ...layer,
      x: layer.x + dx,
      y: layer.y + dy,
      opacity: Number.isFinite(override.opacity) ? override.opacity : layer.opacity,
      _override: override,
    };
  }
  return layer;
}

function buildOverrideFilter(override, baseHue)
{
  const parts = [];
  const hue = Number.isFinite(override?.hue) ? override.hue : baseHue;
  if (Number.isFinite(hue) && hue !== 0)
  {
    parts.push(`hue-rotate(${hue}deg)`);
  }
  if (Number.isFinite(override?.saturate) && override.saturate !== CLIPS.percentScale)
  {
    parts.push(`saturate(${override.saturate}%)`);
  }
  if (Number.isFinite(override?.brightness) && override.brightness !== CLIPS.percentScale)
  {
    parts.push(`brightness(${override.brightness}%)`);
  }
  if (Number.isFinite(override?.contrast) && override.contrast !== CLIPS.percentScale)
  {
    parts.push(`contrast(${override.contrast}%)`);
  }
  if (Number.isFinite(override?.glowRadius) && override.glowRadius > 0)
  {
    const color = override.glowColor || UiPaint.illustratedCard.defaultGlow;
    parts.push(`drop-shadow(0 0 ${override.glowRadius}px ${color})`);
  }
  return parts.length ? parts.join(' ') : CSS_NONE;
}

function buildOverrideTransform(override, baseRotation, isFooter)
{
  if (!override)
  {
    return isFooter || !baseRotation ? CSS_NONE : `rotate(${baseRotation}deg)`;
  }
  const parts = [];
  const rotation = Number.isFinite(override.rotation) ? override.rotation : (baseRotation || 0);
  if (rotation !== 0)
  {
    parts.push(`rotate(${rotation}deg)`);
  }
  const baseScale = Number.isFinite(override.scale) ? override.scale : 1;
  const sx = (Number.isFinite(override.scaleX) ? override.scaleX : baseScale)
    * (override.flipX ? -1 : 1);
  const sy = (Number.isFinite(override.scaleY) ? override.scaleY : baseScale)
    * (override.flipY ? -1 : 1);
  if (sx !== 1 || sy !== 1)
  {
    parts.push(`scale(${sx}, ${sy})`);
  }
  return parts.length ? parts.join(' ') : CSS_NONE;
}

function buildLayerPositionStyle(layer, doc, isFooter)
{
  const pct = CLIPS.percentScale;
  const override = layer._override || null;
  const filter = override
    ? buildOverrideFilter(override, isFooter ? 0 : layer.hue)
    : (isFooter || !layer.hue || !Number.isFinite(layer.hue)
      ? CSS_NONE
      : `hue-rotate(${layer.hue}deg)`);
  const transform = buildOverrideTransform(override, layer.rotation, isFooter);
  const blend = override?.blendMode && override.blendMode !== 'normal'
    ? `mix-blend-mode:${esc(override.blendMode)};`
    : '';
  return `left:${layer.x / doc.width * pct}%;top:${layer.y / doc.height * pct}%;`
    + `width:${layer.w / doc.width * pct}%;height:${layer.h / doc.height * pct}%;`
    + `opacity:${layer.opacity};filter:${filter};transform:${transform};${blend}`;
}

function resolveCustomSrc(raw)
{
  if (typeof raw !== 'string' || !raw.trim())
  {
    return null;
  }
  const trimmed = raw.trim();
  if (/^(?:https?:|data:image\/|\/)/i.test(trimmed))
  {
    return trimmed;
  }
  return assetUrl(trimmed);
}

function buildImageLayerBody(layer, context)
{
  const { painting, artworkKind, artworkPosition, artworkComposition, glyph } = context;
  const isArt = layer.bind === BIND.artwork;
  const customHref = !isArt ? layer._override?.href : null;
  const href = isArt
    ? (painting === null ? null : painting || layer.href)
    : (customHref || layer.href);
  if (!href)
  {
    return `<span class="ic-glyph">${glyph}</span>`;
  }
  const pct = CLIPS.percentScale;
  const useTrim = !customHref && layer.trim;
  const [x, y, w, h] = useTrim ? layer.trim : [0, 0, layer.imageWidth || 1, layer.imageHeight || 1];
  const crop = useTrim
    ? `width:${layer.imageWidth / w * pct}%;height:${layer.imageHeight / h * pct}%;`
      + `left:${-x / w * pct}%;top:${-y / h * pct}%;`
    : 'width:100%;height:100%;left:0;top:0;';
  const composition = isArt ? artworkComposition : null;
  const fit = customHref
    ? ART_FITS.contain
    : layer.fit === ART_FITS.cover
      ? ART_FITS.cover
      : layer.fit === ART_FITS.contain || isArt
        ? ART_FITS.contain
        : ART_FITS.fill;
  const src = customHref
    ? resolveCustomSrc(customHref)
    : composition?.componentArt
      ? cardCutoutUrl(href)
      : assetUrl(href);
  const artAttrs = isArt
    ? ` class="playing-card-art" data-card-art="${esc(artworkKind)}"`
    : '';
  const posStyle = isArt && artworkPosition
    ? `${ART_PROPS.objectPosition}:${esc(artworkPosition)};`
    : '';
  const bgStyle = composition?.componentArt?.backgroundStyle;
  const combinedFilter = [composition?.filter, bgStyle?.filter].filter(Boolean).join(' ');
  const filterStyle = combinedFilter
    ? `${ART_PROPS.filter}:${esc(combinedFilter)};`
    : '';
  const bgOpacityStyle = bgStyle?.opacity !== undefined
    ? `${ART_PROPS.opacity}:${esc(bgStyle.opacity)};`
    : '';
  const bgTransformStyle = bgStyle?.transform
    ? `${ART_PROPS.transformOrigin}:${ART_CFG.backgroundTransformOrigin};`
      + `${ART_PROPS.transform}:${esc(bgStyle.transform)};`
    : '';
  const wrapperStyle = composition?.kind === ART_KINDS.simple ? SIMPLE_ART_STYLE : '';
  const overlays = composition ? cardArtLayersHtml(composition) : '';
  return `<span class="ic-image"${wrapperStyle}>`
    + `<img${artAttrs} alt="" aria-hidden="true" src="${esc(src)}"`
    + ` style="${crop}${posStyle}${filterStyle}${bgOpacityStyle}${bgTransformStyle}`
    + `${ART_PROPS.objectFit}:${fit}" />`
    + `${overlays}</span>`;
}

function buildTextLayerBody(layer, context)
{
  const { doc, values, faceRules, completeRules, renderedRules, roomyRules } = context;
  const textBox = FitSettingsFor(context.model.type?.id, undefined, undefined, context.model.id);
  const isRules = layer.bind === BIND.rules;
  const toIdle = html => html.replace(FACE_LINE_TAG_RE, '<span data-reading-line');
  const roomyPair = isRules && faceRules && !completeRules && roomyRules
    ? `<template data-face-roomy>${toIdle(roomyRules)}</template>`
      + `<template data-face-compact>${toIdle(renderedRules)}</template>`
    : '';
  const text = isRules
    ? renderedRules + roomyPair
    : values[layer.bind] ?? esc(layer.text || '');
  const authoredFontSize = layer.fontSize || RULES_CFG.defaultFontSize;
  const baseFontSize = isRules
    ? authoredFontSize * RulesFontScale(textBox)
    : authoredFontSize;
  const authoredAlign = layer.align || RULES_CFG.defaultAlign;
  const shownAlign = isRules
    ? RulesTextAlign(authoredAlign, textBox)
    : authoredAlign;
  const authoredSize = `${baseFontSize / doc.width * CLIPS.percentScale}cqw`;
  const shrinkSize = isRules
    ? `font-size:calc(${authoredSize} - var(--ic-rules-shrink, 0px));`
    : '';
  const font = `font-family:${esc(layer.font || RULES_CFG.defaultFontFamily)};`
    + `font-size:${authoredSize};${shrinkSize}`
    + `font-weight:${esc(layer.fontWeight || RULES_CFG.defaultFontWeight)};`
    + `text-align:${esc(shownAlign)};`
    + `color:${esc(layer.color || RULES_CFG.defaultColor)};`;
  const clamp = layer.maxLines
    ? `display:-webkit-box;-webkit-box-orient:vertical;`
      + `-webkit-line-clamp:${Math.max(1, Math.floor(layer.maxLines))};height:auto;`
    : '';
  const outline = layer.outline
    ? `text-shadow:1px 1px 0 ${esc(layer.outline)},-1px -1px 0 ${esc(layer.outline)};`
    : '';
  const faceLinesAttr = faceRules && isRules ? ' data-face-lines="true"' : '';
  return `<div class="ic-text" data-card-binding="${esc(layer.bind || layer.id)}"`
    + ` data-min-font="${isRules ? baseFontSize : layer.minFontSize || baseFontSize}"`
    + ` data-max-font="${layer.maxFontSize || baseFontSize}"`
    + ` data-auto-fit="${layer.autoFit === true}" data-max-lines="${layer.maxLines || 1}"`
    + `${faceLinesAttr} style="${font}${clamp}${outline}">${text}</div>`;
}

function renderOneLayer(source, context)
{
  const { doc, model, clip } = context;
  const layer = resolveLayerGeometry(source, context);
  const isFooter = layer.bind === BIND.tags && Boolean(model.sigils);
  const position = buildLayerPositionStyle(layer, doc, isFooter);
  const body = isFooter
    ? cardSigilsHtml(model.sigils, context.componentOverrides)
    : layer.type === 'image'
      ? buildImageLayerBody(layer, context)
      : buildTextLayerBody(layer, context);
  if (isFooter)
  {
    return `<div class="ic-plane"><div class="ic-layer"`
      + ` data-component="${esc(layer.id)}" style="${position}">${body}</div></div>`;
  }
  const interior = CLIPS.interiors[layer.id];
  if (interior)
  {
    const inside = layer.id === BIND.panel && layer.h > source.h
      ? panelInterior(source.h / layer.h)
      : interior;
    const outside = `evenodd,0% 0%,100% 0%,100% 100%,0% 100%,0% 0%,${inside},${inside.split(',')[0]}`;
    const fillLayer = layer.id === BIND.base ? CARD_LAYERS.background : CARD_LAYERS.fills;
    const trimId = layer.id === BIND.base ? BIND.cardTrimId : `${layer.id}${BIND.trimSuffix}`;
    return buildComponentPlane(layer, position, body, clip, fillLayer, layer.id, inside)
      + buildComponentPlane(layer, position, body, clip, CARD_LAYERS.trim, trimId, outside);
  }
  const zIndex = layer.bind === BIND.artwork
    ? CARD_LAYERS.art
    : layer.type === 'text'
      ? CARD_LAYERS.text
      : CARD_LAYERS.icons;
  return buildComponentPlane(layer, position, body, clip, zIndex);
}

function buildRankBadgeHtml(doc, model, override)
{
  if (!model.rankBadge)
  {
    return '';
  }
  const pct = CLIPS.percentScale;
  const panel = doc.layers.find(layer => layer.id === BIND.panel);
  const lift = model.sigils ? doc.height * SIGIL_CFG.liftRatio : 0;
  const panelTop = panel
    ? growBox({ ...panel, y: panel.y - lift }, rulesBoxGrow(model)).y
    : doc.height * SIGIL_CFG.fallbackPanelTopRatio;
  const anchor = rankAnchor(doc, { ...panel, y: panelTop });
  const box = anchor?.box;
  const text = anchor?.text;
  // Keep the vertical offset when the fitter reanchors the badge to the panel.
  const dx = Number.isFinite(override?.x) ? override.x : 0;
  const dy = Number.isFinite(override?.y) ? override.y : 0;
  const scale = Number.isFinite(override?.scale) && override.scale > 0
    ? `scale:${override.scale};`
    : '';
  const inset = box ? (box.y - panelTop) / doc.height * pct + dy : 0;
  const boxStyle = box
    ? `left:${box.x / doc.width * pct + dx}%;top:${box.y / doc.height * pct + dy}%;`
      + `width:${box.w / doc.width * pct}%;height:${box.h / doc.width * pct}cqw;transform:none;${scale}`
    : '';
  const textSizeCqw = text && box
    ? box.h * text.h / pct / RANK_CFG.heightDivisor / doc.width * pct
    : 0;
  const textStyle = text
    ? ` style="position:absolute;left:${text.x}%;top:${text.y}%;width:${text.w}%;`
      + `height:${text.h}%;display:grid;place-items:center;`
      + `font-size:clamp(${RANK_CFG.minFontPx}px,${textSizeCqw}cqw,${RANK_CFG.maxFontPx}px);"`
    : '';
  return `<span class="card-rank" data-card-layer="${CARD_LAYERS.rank}"`
    + ` data-panel-inset="${inset}" title="${esc(model.rankHelp)}" style="${boxStyle}">`
    + `<span class="card-rank-bar" data-component="${UI.cardRankBar}" aria-hidden="true"></span>`
    + `<span class="card-rank-text" data-component="${UI.cardRankText}"${textStyle}>`
    + `${esc(model.rankBadge)}</span></span>`;
}

export function illustratedCardHtml(
  model,
  {
    rules,
    painting,
    equipmentArtwork = false,
    artworkKind = ART_KINDS.illustrated,
    artworkPosition = null,
    artworkComposition = null,
    glyph,
    completeRules = false,
    rulesOverflow = false,
    roomyRules = null,
    componentOverrides = null,
  },
)
{
  const doc = CARD_COMPONENTS.cards[model.id] || CARD_COMPONENTS.template;
  const clip = buildCardClip(doc);
  const values = buildCardValues(model, rules);
  const costLayout = Number(model.costs.mana) > 0 ? COSTS.staminaMana : COSTS.staminaOnly;
  const costLayers = doc.costLayouts?.[costLayout]?.layers || {};
  const portraitArt = artworkComposition?.fit === ART_FITS.cover
    || painting?.startsWith(CARD_CFG.artwork.extendedPathPrefix);
  const { faceRules, faceLineCount, renderedRules } = prepareRulesMarkup(rules, completeRules);
  const context = {
    doc,
    model,
    clip,
    values,
    painting,
    equipmentArtwork,
    artworkKind,
    artworkPosition,
    artworkComposition,
    glyph,
    faceRules,
    completeRules,
    renderedRules,
    roomyRules,
    componentOverrides,
  };
  const visibleLayers = doc.layers
    .map(layer => ({
      ...layer,
      ...costLayers[layer.id],
      ...(portraitArt && layer.bind === BIND.artwork
        ? { visible: true, fit: ART_FITS.cover, trim: null }
        : {}),
      ...(componentOverrides?.[layer.id]?.visible !== undefined
        ? { visible: componentOverrides[layer.id].visible }
        : {}),
    }))
    .filter(layer => layer.visible !== false);
  const layersHtml = visibleLayers.map(source => renderOneLayer(source, context)).join('');
  const tagsOverride = componentOverrides?.[BIND.tags] || null;
  const showFooter = Boolean(model.sigils) && tagsOverride?.visible !== false;
  const backdrops = `<div class="card-title-fade" data-card-layer="${CARD_LAYERS.backdrops}"`
    + ' aria-hidden="true"></div>'
    + (showFooter
      ? `<div class="card-footer-backdrop" data-card-layer="${CARD_LAYERS.backdrops}"`
        + ' aria-hidden="true"></div>'
      : '');
  const footerTrimStyle = (() =>
  {
    const base = `z-index:${CARD_LAYERS.footerTrim};`;
    if (!tagsOverride)
    {
      return base;
    }
    const pct = CLIPS.percentScale;
    const originX = (SIGIL_CFG.xRatio + SIGIL_CFG.wRatio / 2) * pct;
    const originY = (SIGIL_CFG.yRatio + SIGIL_CFG.hRatio / 2) * pct;
    const tx = Number.isFinite(tagsOverride.x) ? tagsOverride.x : 0;
    const ty = Number.isFinite(tagsOverride.y) ? tagsOverride.y : 0;
    const xform = buildOverrideTransform(tagsOverride, 0, false);
    const parts = [];
    if (tx !== 0 || ty !== 0)
    {
      parts.push(`translate(${tx}%, ${ty}%)`);
    }
    if (xform !== CSS_NONE)
    {
      parts.push(xform);
    }
    const filter = buildOverrideFilter(tagsOverride, 0);
    const opacity = Number.isFinite(tagsOverride.opacity) ? `opacity:${tagsOverride.opacity};` : '';
    const transformCss = parts.length
      ? `transform-origin:${originX}% ${originY}%;transform:${parts.join(' ')};`
      : '';
    const filterCss = filter !== CSS_NONE ? `filter:${filter};` : '';
    return base + opacity + transformCss + filterCss;
  })();
  const footerTrim = showFooter
    ? `<div class="ic-plane" data-card-layer="${CARD_LAYERS.footerTrim}"`
      + ` style="${footerTrimStyle}">${CARD_CFG.actionBaseFrameSvg}</div>`
    : '';
  const railHtml = cardTagRailHtml(model.sideTags, model.range, {
    footerWords: CardFooterWords(model.sigils),
  });
  const rankHtml = buildRankBadgeHtml(doc, model, componentOverrides?.[UI.cardRankBar]);
  const faceTextBox = FitSettingsFor(model.type?.id, undefined, undefined, model.id);
  const faceAttributes = RulesFaceAttributes(model.type?.id, faceTextBox, model.id);
  const hasHiddenRules = !completeRules
    && (rulesOverflow || faceLineCount > RULES_CFG.maxCompactLines);
  return `<div class="illustrated-card-face" data-card-layout-id="${esc(model.id)}"`
    + ` data-cost-layout="${costLayout}" aria-label="${esc(model.name)}"`
    + ` data-design-width="${doc.width}" data-full-rules="${completeRules}"`
    + ` data-rules-hidden="${hasHiddenRules}" data-rules-overflow="${hasHiddenRules}"`
    + `${FaceTintAttribute(model.sigils?.tint)}${faceAttributes}`
    + ` style="--illustrated-ratio:${doc.width}/${doc.height}${RulesTextBoxStyle(faceTextBox)}`
    + `${FaceTintStyle(model.sigils?.tint)}">`
    + `${layersHtml}${backdrops}${footerTrim}${railHtml}${rankHtml}</div>`;
}

export { fitIllustratedCards };
