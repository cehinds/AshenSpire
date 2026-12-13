import { UiPaint } from '../content/uiPaint.js';
import { cardCutoutUrl } from './layeredCardArt.js';
import { CARD_ART_ELEMENTS } from './cardArtComposition.js';
import { balance } from '../content/balance.js';
import { reviewedCardArtCatalog } from '../content/reviewedCardArt.generated.js';

const TINT_CFG = balance.cardArt.tintFilters;
const DEFAULT_TINT_SCALE = balance.cardArt.etherealElementScale;

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const color = value => typeof value === 'string' && /^(#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})|var\(--[a-z][a-z\d-]*\))$/i.test(value) ? value : UiPaint.cardArtLayers.fallback;
// Hand-authored, deterministic marks stay around the perimeter; no SVG IDs,
// scripts, external resources, animation or generated geometry on each render.
const MOTIFS = Object.freeze({
  rings: '<ellipse cx="50" cy="51" rx="40" ry="34"/><path d="M13 54a37 30 0 0 1 28-32M61 82a38 31 0 0 0 27-25"/>',
  embers: '<path d="M17 73q-5-6 0-12 4 6 0 12ZM82 39q-4-5 0-10 3 5 0 10Z"/><path d="m23 48 1-4m53 29 1-4m-59 8 1-3m63-23 1-3m-53-29 1-3"/>',
  bolts: '<path d="m18 27 5 12-8 6 8 10-6 7m65-30-7 12 8 5-7 13 6 7m-62 11 7-5m49-53-5 5"/>',
  shards: '<path d="m12 66 6-9 7 14-10 4Zm61-34 8-8 5 12-10 4ZM73 79l8-8 5 8-6 5M18 32l4-8 5 10Z"/>',
  crystals: '<path d="M17 35v14m-6-10 12 6m-12 0 12-6M79 65v16m-7-12 14 8m-14 0 14-8M24 77l3-6 3 6-3 6Zm51-50 3-6 3 6-3 6Z"/>',
  ripples: '<path d="M22 26q-19 22 0 46m5-40q-12 16 0 33m51-32q18 22 0 43m-5-36q11 15 0 29"/><circle cx="25" cy="80" r="2"/>',
  orbits: '<ellipse cx="50" cy="54" rx="39" ry="28" transform="rotate(-28 50 54)"/><path d="m18 64 4-4 4 4-4 4Zm54-32 4-4 4 4-4 4Z"/>',
  rays: '<path d="M18 30 25 37m-13 8 9 3m62-18-7 7m12 8-9 3M22 77l6-7m49 7-6-7M45 19h10m-5-5v10"/><path d="M19 60a33 29 0 0 0 63 0"/>',
  wisps: '<path d="M14 73q13-9 4-21t5-26M82 29q-12 12-3 25t-4 28M24 80q9-5 5-11"/><circle cx="14" cy="41" r="1"/><circle cx="86" cy="68" r="1.5"/>',
  drops: '<path d="M20 30q-9 12 0 12t0-12ZM79 68q-7 10 0 10t0-10Z"/>',
  fractures: '<path d="m17 34 5 8-6 4 8 8-5 7m60 0-5 7 8 5-6 7"/>',
  stars: '<path d="m19 31 1 5 5 1-5 1-1 5-1-5-5-1 5-1Zm61 39 1 5 5 1-5 1-1 5-1-5-5-1 5-1Z"/>',
  sprouts: '<path d="M20 75V61q-9-5-9-11 10 0 9 11 0-10 10-12 0 10-10 15m59-35v15q-8-3-9-9 9-1 9 9 0-9 8-11 1 7-8 11"/>',
});

export function cardArtLayersHtml(composition) {
  if (composition?.kind !== 'simple') return '';
  const treatment = composition.componentArt?.backgroundColor;
  // Keep this outside the component stage's stacking context: blend only with
  // the existing background image, before any object/effect PNG is painted.
  const background = treatment ? `<span data-art-background-color="${esc(treatment.id)}" style="position:absolute;inset:0;background:${color(treatment.color)};mix-blend-mode:color;pointer-events:none"></span>` : '';
  const components = componentLayersHtml(composition.componentArt);
  const layers = (composition.layers || []).slice(0, 3).map((layer, index) => {
    const theme = layer.kind === 'element' && Object.hasOwn(CARD_ART_ELEMENTS, layer.id) && CARD_ART_ELEMENTS[layer.id];
    const motif = Object.hasOwn(MOTIFS, layer.motif) && MOTIFS[layer.motif];
    if (!motif) return '';
    const tint = color(theme?.color || layer.color);
    const glow = theme ? `<span style="position:absolute;inset:0;background:radial-gradient(ellipse at 15% 65%,${color(theme.glow)}24,transparent 42%),radial-gradient(ellipse at 85% 30%,${color(theme.glow)}1c,transparent 40%)"></span>` : '';
    return `${glow}<svg data-art-${theme ? 'element' : 'status'}="${esc(layer.id)}" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;overflow:hidden;color:${tint};opacity:${theme ? '.34' : '.42'}" fill="none" stroke="currentColor" stroke-width="${theme ? '.55' : '.8'}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><g${!theme && index > 1 ? ` transform="translate(0 ${index % 2 ? 7 : -7})"` : ''}>${motif}</g></svg>`;
  }).join('');
  return layers || components ? `<span data-card-art-layers aria-hidden="true" style="position:absolute;inset:0;display:block;overflow:hidden;pointer-events:none;border-radius:inherit">${background}${components}${layers}</span>` : '';
}

// A uniformly scaled 512×640 stage keeps shaft alignment and PNG aspect ratios
// identical in square thumbnails, the short hand crop, and full inspection cards.
const tintFilterId = (polarity, strength) => `card-stat-tint-${polarity}-${strength === 1 ? 'chevrons' : 'object'}`;
const tintDefinitionsId = 'card-stat-tint-definitions';
const SAFE_ELEMENT_RE = /[^a-z0-9_-]/gi;
const SAFE_HEX_RE = /[^a-f0-9]/gi;
const LEADING_HASH_RE = /^#/;
const SHORT_HEX_RE = /^[0-9a-f]{3,4}$/i;
const ALPHA_HEX_RE = /^[0-9a-f]{8}$/i;
const FULL_HEX_RE = /^[0-9a-f]{6}$/i;

const etherealTintFilterId = (element, hex) =>
  `${TINT_CFG.etherealFilterPrefix}${String(element || '').replace(SAFE_ELEMENT_RE, '')}${TINT_CFG.dash}${String(hex || '').replace(SAFE_HEX_RE, '')}`;
const layerTintFilterId = (hex) =>
  `${TINT_CFG.layerFilterPrefix}${String(hex || '').replace(SAFE_HEX_RE, '').toLowerCase()}`;

function hexToRgbUnit(hex) {
  let clean = typeof hex === TINT_CFG.stringType ? hex.trim().replace(LEADING_HASH_RE, '') : '';
  if (SHORT_HEX_RE.test(clean)) {
    clean = clean.slice(0, TINT_CFG.shortHexLen).split('').map(ch => ch + ch).join('');
  } else if (ALPHA_HEX_RE.test(clean)) {
    clean = clean.slice(0, TINT_CFG.fullHexLen);
  }
  if (!FULL_HEX_RE.test(clean)) return null;
  const { channelShift, blueOffset, fullHexLen, hexRadix, rgbMax } = TINT_CFG;
  return [
    parseInt(clean.slice(0, channelShift), hexRadix) / rgbMax,
    parseInt(clean.slice(channelShift, blueOffset), hexRadix) / rgbMax,
    parseInt(clean.slice(blueOffset, fullHexLen), hexRadix) / rgbMax,
  ];
}

function installColorMatrixTintFilter(definitionsId, id, hex, scale = DEFAULT_TINT_SCALE) {
  const doc = globalThis.document;
  const rgb = hexToRgbUnit(hex);
  if (!doc?.body || !rgb) return null;
  const containerSel = `${TINT_CFG.hash}${definitionsId}`;
  let svg = doc.body.querySelector(containerSel);
  if (!svg) {
    doc.body.insertAdjacentHTML(
      TINT_CFG.insertAfterBegin,
      `${TINT_CFG.svgOpenPrefix}${definitionsId}${TINT_CFG.svgOpenSuffix}`,
    );
    svg = doc.body.querySelector(containerSel);
  }
  const defs = svg?.querySelector(TINT_CFG.defsTag);
  const filterSel = `${TINT_CFG.hash}${id}`;
  if (defs && !defs.querySelector(filterSel)) {
    const weights = TINT_CFG.luminanceWeights;
    const matrix = rgb.flatMap(channel => [
      ...weights.map(weight => (weight * channel * scale).toFixed(TINT_CFG.matrixDecimals)),
      0, 0,
    ]).concat(0, 0, 0, 1, 0).join(TINT_CFG.space);
    defs.insertAdjacentHTML(
      TINT_CFG.insertBeforeEnd,
      `${TINT_CFG.filterOpenPrefix}${id}${TINT_CFG.filterMatrixPrefix}${matrix}${TINT_CFG.filterClose}`,
    );
  }
  return id;
}

function installEtherealTintFilter(element, hex, scale = DEFAULT_TINT_SCALE) {
  return installColorMatrixTintFilter(
    TINT_CFG.etherealDefinitionsId,
    etherealTintFilterId(element, hex),
    hex,
    scale,
  );
}

function installLayerTintFilter(hex, scale = DEFAULT_TINT_SCALE) {
  return installColorMatrixTintFilter(
    TINT_CFG.layerDefinitionsId,
    layerTintFilterId(hex),
    hex,
    scale,
  );
}

function installStatTintFilters() {
  const doc = globalThis.document;
  if (!doc?.body || doc.body.querySelector(`${TINT_CFG.hash}${tintDefinitionsId}`)) return;
  const { object, polarities } = reviewedCardArtCatalog.proceduralModifiers;
  const weights = TINT_CFG.luminanceWeights;
  // Split the source alpha between the light and rim palettes. Adding the
  // complementary pieces preserves antialiased and translucent pixels.
  const filters = Object.entries(polarities).map(([polarity, { rgb, scale }]) => {
    const matrix = strength => rgb.flatMap((channel, row) => [
      ...weights.map((weight, col) => (weight * channel * scale * strength + (row === col ? 1 - strength : 0)).toFixed(TINT_CFG.matrixDecimals)),
      0, 0,
    ]).concat(0, 0, 0, 1, 0).join(TINT_CFG.space);
    const id = strength => tintFilterId(polarity, strength);
    return `${TINT_CFG.filterOpenPrefix}${id(1)}${TINT_CFG.filterMatrixPrefix}${matrix(1)}${TINT_CFG.filterClose}` +
      `<filter id="${id(object.tintStrength)}" primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB">
        <feMorphology in="SourceAlpha" operator="erode" radius="${object.edgeWidth}" result="interior"/>
        <feComposite in="SourceAlpha" in2="interior" operator="arithmetic" k2="1" k3="-1"/>
        <feGaussianBlur stdDeviation="${object.edgeSoftness}" result="edgeMask"/>
        <feColorMatrix in="SourceGraphic" type="matrix" values="${matrix(object.tintStrength)}" result="lightTint"/>
        <feComposite in="lightTint" in2="edgeMask" operator="out" result="bodyTint"/>
        <feColorMatrix in="SourceGraphic" type="matrix" values="${matrix(object.edgeTintStrength)}" result="strongTint"/>
        <feComposite in="strongTint" in2="edgeMask" operator="in" result="edgeTint"/>
        <feComposite in="bodyTint" in2="edgeTint" operator="arithmetic" k2="1" k3="1"/>
      </filter>`;
  }).join('');
  // One shared set per document keeps the markup stable across card refreshes.
  doc.body.insertAdjacentHTML(
    TINT_CFG.insertAfterBegin,
    `<svg id="${tintDefinitionsId}" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute;pointer-events:none"><defs>${filters}</defs></svg>`,
  );
}

function componentLayersHtml(art) {
  if (!art) return '';
  const images = art.sprites.filter(layer => layer.id !== balance.cardArt.fixedLayer).map(layer => {
    let spriteCss = layer.css;
    if (layer.modifierTint) {
      installStatTintFilters();
      const { polarity, strength } = layer.modifierTint;
      const filter = `${TINT_CFG.urlPrefix}${tintFilterId(polarity, strength)}${TINT_CFG.urlSuffix}`;
      spriteCss = { ...spriteCss, filter: [filter, spriteCss.filter].filter(Boolean).join(TINT_CFG.space) };
    }
    if (layer.layerTint) {
      const { color: tintHex, scale } = layer.layerTint;
      const id = installLayerTintFilter(tintHex, scale);
      if (id) {
        // After any stat tint: CSS filters run in order and the stat matrix would repaint the hue.
        const filter = `${TINT_CFG.urlPrefix}${id}${TINT_CFG.urlSuffix}`;
        spriteCss = { ...spriteCss, filter: [spriteCss.filter, filter].filter(Boolean).join(TINT_CFG.space) };
      }
    } else if (layer.etherealTint) {
      const { element, color: tintHex, scale } = layer.etherealTint;
      const id = installEtherealTintFilter(element, tintHex, scale);
      if (id) {
        const filter = `${TINT_CFG.urlPrefix}${id}${TINT_CFG.urlSuffix}`;
        spriteCss = { ...spriteCss, filter: [filter, spriteCss.filter].filter(Boolean).join(TINT_CFG.space) };
      }
    }
    const tintAttr = layer.layerTint
      ? `${TINT_CFG.tintAttrPrefix}${esc(layer.layerTint.color)}${TINT_CFG.tintAttrSuffix}`
      : '';
    const css = Object.entries(spriteCss).map(([key, value]) => `${key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}:${value}`).join(';');
    return `<img data-card-art-component="${esc(layer.assetId)}" data-art-layer="${esc(layer.id)}"${tintAttr} alt="" aria-hidden="true" draggable="false" src="${esc(cardCutoutUrl(layer.path))}" style="${esc(css)}" />`;
  }).join('');
  return `<span data-art-composition="${esc(art.code)}" style="position:absolute;inset:0;container-type:size;pointer-events:none"><span style="position:absolute;left:50%;top:50%;width:min(100cqw,80cqh);height:min(125cqw,100cqh);transform:translate(-50%,-50%)">${images}</span></span>`;
}

/** A missing cutout must not leave a floating glow or an empty background. */
export function bindCardComponentFailures(host, baseImage) {
  for (const image of host.querySelectorAll('[data-card-art-component]')) {
    image.addEventListener('error', () => {
      if (host.contains(image)) baseImage.dispatchEvent(new Event('error'));
    }, {once:true});
  }
}
