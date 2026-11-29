// The Art & Layers tab: the layer list for cards or items, the PNG asset gallery, the Design picker
// and its live preview.
import { reviewedCardArtCatalog } from '../../../src/content/reviewedCardArt.generated.js';
import { ITEM_MOTIF_OPTIONS } from '../itemStudio.js';
import {
    FindGalleryEntity,
    GalleryEntity,
    GalleryKind,
    ToGalleryKind,
} from '../workingContext.js';
import { state } from './studioState.js';
import { EscapeHtml, SafeNum } from './studioCore.js';
import { Toast } from './toast.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import {
    activeEntities,
    GalleryView,
    RenderCardsGrid,
} from './cardGallery.js';
import { RenderInspector } from './inspector.js';
import { RenderItemsGrid } from './itemsGallery.js';
import { RenderItemInspector } from './itemInspector.js';
import {
    ActiveArtLayerIdx,
    ActiveArtLayersObj,
    SetActiveArtLayerIdx,
} from './artLayers.js';

export const ART_PREVIEW_SELECT_ID = 'art-preview-card-select';
const ART_LIVE_PREVIEW_ID = 'art-live-preview';
// The picker's placeholder value when no card or item is active.
const NO_ENTITY_OPTION_VALUE = '';
const NoActiveEntityOption = Object.freeze({
    [GalleryKind.Cards]: 'No card selected',
    [GalleryKind.Items]: 'No item selected',
});
const ITEMS_TARGET = 'items';
const ASSET_GALLERY_LIMIT = 60;
const ITEM_KINDS = Object.freeze([
    'weapon',
    'armour',
    'relic',
]);
const BLEND_MODES = Object.freeze([
    'normal',
    'screen',
    'multiply',
    'overlay',
    'color',
]);
const ITEM_MATCH_OPTIONS = Object.freeze([
    ['trait', 'Trait / Mod'],
    ['element', 'Element'],
    ['poise', 'Poise Rule'],
    ['gearType', 'Weapon Type'],
    ['armourGroup', 'Armour Group'],
    ['rarity', 'Rarity'],
    ['tag', 'Tag'],
    ['default', 'Always (Default)'],
]);
const CARD_MATCH_OPTIONS = Object.freeze([
    ['tag', 'Tag'],
    ['status', 'Status'],
    ['type', 'Card Type'],
    ['default', 'Always (Default)'],
]);
const ITEM_MODE_OPTIONS = Object.freeze([
    ['under', 'Behind item (aura)'],
    ['stack', 'On top (sigil)'],
]);
const CARD_MODE_OPTIONS = Object.freeze([
    ['stack', 'Stack on top'],
    ['replace', 'Replace slot'],
]);
const ITEM_MATCH_PLACEHOLDER = 'e.g. hitBurn,statPoise or weaponPoise>=3';
const CARD_MATCH_PLACEHOLDER = 'e.g. school:fire';
const DEFAULT_TINT = '#c9a227';
const ITEMS_DESCRIPTION = 'Configure layered art for weapons, armours, and relics '
    + '(content/source/itemArtLayers.json). Match by trait, element, poise, weapon type, armour '
    + 'group, rarity, or default, and combine approved cutout PNGs with SVG motifs.';
const CARDS_DESCRIPTION = 'Assign PNG assets to card components, set priority match rules (tag, '
    + 'school, status, type, or default), reorder Z-index layers, and adjust position, scale, '
    + 'opacity, and blend mode. Changes reflect live on the selected card and gallery.';

function attributeIf(on, attribute)
{
    return on
        ? attribute
        : '';
}

export function RenderArtPreviewOnly()
{
    const pickerSelect = document.getElementById(ART_PREVIEW_SELECT_ID);
    const host = document.getElementById(ART_LIVE_PREVIEW_ID);
    const kind = ToGalleryKind(state.artTarget);
    const entity = FindGalleryEntity(
        state,
        kind,
        pickerSelect.value,
    );
    if (!entity)
    {
        host.replaceChildren();
        return;
    }
    GalleryView[kind].renderPreview(entity, host);
}

// The Design picker follows the gallery's active card or item.
function renderArtPicker()
{
    const pickerSelect = document.getElementById(ART_PREVIEW_SELECT_ID);
    pickerSelect.innerHTML = '';
    const pickerKind = ToGalleryKind(state.artTarget);
    const pickerEntities = GalleryEntity[pickerKind];
    const options = pickerEntities.list(state).map((entity) => [
        pickerEntities.idOf(entity),
        GalleryView[pickerKind].optionLabel(entity),
    ]);
    const activeId = activeEntities.get(pickerKind);
    if (!activeId)
    {
        const placeholder = NoActiveEntityOption[pickerKind];
        pickerSelect.appendChild(new Option(placeholder, NO_ENTITY_OPTION_VALUE));
    }
    for (const [value, text] of options)
    {
        pickerSelect.appendChild(new Option(text, value));
    }
    pickerSelect.value = activeId || NO_ENTITY_OPTION_VALUE;
}

function kindCheckHtml(layer, idx, kind)
{
    const kinds = layer.entityKinds || ITEM_KINDS;
    return `<label class="studio-check"><input type="checkbox" data-l-kind="${kind}" `
        + `data-l-idx="${idx}" ${attributeIf(kinds.includes(kind), 'checked')} /> ${kind}</label>`;
}

function kindsHtml(layer, idx, isItems)
{
    if (!isItems)
    {
        return '';
    }
    const checks = ITEM_KINDS.map((kind) => kindCheckHtml(layer, idx, kind)).join('');
    return '<div class="layer-kind-checks" style="grid-column: span 2;">'
        + `<span>Applies to:</span>${checks}</div>`;
}

function optionHtml(value, label, selected)
{
    return `<option value="${value}" ${attributeIf(selected, 'selected')}>${label}</option>`;
}

function selectedOptionsHtml(options, current)
{
    return options
        .map(([value, label]) => optionHtml(value, label, current === value))
        .join('');
}

function motifOptionsHtml(layer)
{
    return ITEM_MOTIF_OPTIONS
        .map((motif) =>
        {
            const selected = attributeIf((layer.motif || '') === motif, 'selected');
            return `<option value="${EscapeHtml(motif)}" ${selected}>${motif || '(none)'}</option>`;
        })
        .join('');
}

// A labelled select in the layer grid, its options on their own line.
function selectLines(label, field, idx, optionsHtml)
{
    return [
        `        <label>${label}`,
        `          <select data-l-field="${field}" data-l-idx="${idx}">`,
        `            ${optionsHtml}`,
        '          </select>',
        '        </label>',
    ];
}

function textFieldHtml(label, field, idx, value, placeholder)
{
    return `<label>${label} <input type="text" data-l-field="${field}" data-l-idx="${idx}" `
        + `value="${EscapeHtml(value)}" placeholder="${placeholder}" /></label>`;
}

function extraItemFieldsHtml(layer, idx, isItems)
{
    if (!isItems)
    {
        return '';
    }
    const tint = textFieldHtml(
        'Tint Color',
        'color',
        idx,
        layer.color || DEFAULT_TINT,
        DEFAULT_TINT,
    );
    const glow = textFieldHtml('Glow Color', 'glow', idx, layer.glow || '', 'optional #hex');
    return [
        '',
        ...selectLines('SVG Motif', 'motif', idx, motifOptionsHtml(layer)),
        `        ${tint}`,
        `        ${glow}`,
    ].join('\n');
}

function numberFieldHtml(label, field, idx, value, range = '')
{
    return `<label>${label} <input type="number" data-l-num="${field}" data-l-idx="${idx}" `
        + `${range}value="${EscapeHtml(value)}" /></label>`;
}

function opacityFieldHtml(layer, idx)
{
    const opacity = EscapeHtml(SafeNum(layer.opacity, 100));
    return '<label style="grid-column: span 2;"><span style="white-space:nowrap;">Opacity '
        + `(<span class="opacity-val">${opacity}%</span>)</span><input type="range" `
        + `data-l-num="opacity" data-l-idx="${idx}" min="0" max="100" `
        + `value="${opacity}" /></label>`;
}

function layerHeadLines(layer, idx, count)
{
    const enabled = attributeIf(layer.enabled !== false, 'checked');
    return [
        '',
        '      <div class="layer-card-head">',
        `        <strong>#${idx + 1} · ${EscapeHtml(layer.name || layer.id)}</strong>`,
        '        <div>',
        `          <label class="studio-toggle"><input type="checkbox" data-l-enabled="${idx}" `
        + `${enabled} /> On</label>`,
        `          <button class="s-btn s-btn-sm" data-l-up="${idx}" `
        + `${attributeIf(idx === 0, 'disabled')}>↑</button>`,
        `          <button class="s-btn s-btn-sm" data-l-down="${idx}" `
        + `${attributeIf(idx === count - 1, 'disabled')}>↓</button>`,
        `          <button class="s-btn s-btn-sm s-btn-warn" data-l-del="${idx}">×</button>`,
        '        </div>',
        '      </div>',
    ];
}

function layerMatchLines(layer, idx, isItems)
{
    const matchOptions = isItems
        ? ITEM_MATCH_OPTIONS
        : CARD_MATCH_OPTIONS;
    const placeholder = isItems
        ? ITEM_MATCH_PLACEHOLDER
        : CARD_MATCH_PLACEHOLDER;
    const matchValue = textFieldHtml(
        'Match Value',
        'matchValue',
        idx,
        layer.matchValue,
        placeholder,
    );
    const assetId = textFieldHtml(
        'PNG Asset ID',
        'assetId',
        idx,
        layer.assetId,
        'click thumbnail →',
    );
    return [
        ...selectLines(
            'Match Rule',
            'matchKind',
            idx,
            selectedOptionsHtml(matchOptions, layer.matchKind),
        ),
        `        ${matchValue}`,
        `        ${assetId}`,
    ];
}

function layerPlacementLines(layer, idx)
{
    const position = 'min="0" max="100" ';
    const scaleRange = 'min="10" max="150" ';
    const scale = numberFieldHtml('Scale %', 'scale', idx, SafeNum(layer.scale, 80), scaleRange);
    return [
        `        ${numberFieldHtml('X %', 'x', idx, SafeNum(layer.x, 50), position)}`,
        `        ${numberFieldHtml('Y %', 'y', idx, SafeNum(layer.y, 50), position)}`,
        `        ${scale}`,
        `        ${numberFieldHtml('Z-Index', 'zIndex', idx, SafeNum(layer.zIndex, 1))}`,
        `        ${opacityFieldHtml(layer, idx)}`,
    ];
}

function layerGridLines(layer, idx, isItems)
{
    const modeOptions = isItems
        ? ITEM_MODE_OPTIONS
        : CARD_MODE_OPTIONS;
    const blendOptions = BLEND_MODES
        .map((mode) => optionHtml(mode, mode, layer.blendMode === mode))
        .join('');
    const nameField = '<label>Name <input type="text" data-l-field="name" '
        + `data-l-idx="${idx}" value="${EscapeHtml(layer.name)}" /></label>`;
    return [
        '      <div class="layer-grid">',
        `        ${kindsHtml(layer, idx, isItems)}`,
        `        ${nameField}`,
        ...layerMatchLines(layer, idx, isItems),
        ...selectLines('Mode', 'mode', idx, selectedOptionsHtml(modeOptions, layer.mode)),
        ...selectLines('Blend Mode', 'blendMode', idx, blendOptions),
        `        ${extraItemFieldsHtml(layer, idx, isItems)}`,
        ...layerPlacementLines(layer, idx),
        '      </div>',
    ];
}

function layerCard(layer, idx, { count, selectedIdx, isItems })
{
    const card = document.createElement('div');
    card.className = 'layer-card' + attributeIf(idx === selectedIdx, ' is-selected');
    card.dataset.layerCardIdx = String(idx);
    card.innerHTML = [
        ...layerHeadLines(layer, idx, count),
        ...layerGridLines(layer, idx, isItems),
    ].join('\n');
    return card;
}

function assignAsset(asset, layers, isItems)
{
    const targetLayer = layers[ActiveArtLayerIdx()] || layers[0];
    if (!targetLayer)
    {
        return;
    }
    PushHistory();
    targetLayer.assetId = asset.id;
    SaveDraft();
    RenderArtTab();
    if (isItems)
    {
        RenderItemsGrid();
        RenderItemInspector();
    }
    else
    {
        RenderCardsGrid();
        RenderInspector();
    }
    Toast(`Assigned ${asset.id} to layer #${ActiveArtLayerIdx() + 1}`);
}

function assetThumb(asset, selectedIdx, layers, isItems)
{
    const thumb = document.createElement('div');
    thumb.className = 'asset-thumb';
    const layerNumber = selectedIdx + 1;
    thumb.title = `${asset.id} — ${asset.name} (click to assign to selected layer #${layerNumber})`;
    const id = EscapeHtml(asset.id);
    thumb.innerHTML = `<img src="${EscapeHtml(asset.path)}" loading="lazy" alt="" />`
        + `<div title="${id}">${id}</div>`;
    thumb.addEventListener('click', () => assignAsset(asset, layers, isItems));
    return thumb;
}

// Asset gallery.
function renderAssetGallery(assets, selectedIdx, layers, isItems)
{
    const query = document.getElementById('asset-search').value.trim().toLowerCase();
    const gallery = document.getElementById('asset-gallery');
    gallery.innerHTML = '';
    const shown = assets
        .filter((asset) => !query || `${asset.id} ${asset.name}`.toLowerCase().includes(query))
        .slice(0, ASSET_GALLERY_LIMIT);
    for (const asset of shown)
    {
        gallery.appendChild(assetThumb(asset, selectedIdx, layers, isItems));
    }
}

function renderArtTargetChrome(isItems)
{
    document.getElementById('btn-art-target-cards')?.classList.toggle('is-active', !isItems);
    document.getElementById('btn-art-target-items')?.classList.toggle('is-active', isItems);
    const description = document.getElementById('art-layers-desc');
    if (description)
    {
        description.textContent = isItems
            ? ITEMS_DESCRIPTION
            : CARDS_DESCRIPTION;
    }
}

export function RenderArtTab()
{
    const list = document.getElementById('art-layers-list');
    const assets = Object.values(reviewedCardArtCatalog.assets || {});
    document.getElementById('asset-count').textContent = String(assets.length);
    const isItems = state.artTarget === ITEMS_TARGET;
    renderArtTargetChrome(isItems);
    renderArtPicker();
    RenderArtPreviewOnly();
    const layers = ActiveArtLayersObj().layers || [];
    if (ActiveArtLayerIdx() >= layers.length)
    {
        SetActiveArtLayerIdx(Math.max(0, layers.length - 1));
    }
    const selectedIdx = ActiveArtLayerIdx();
    list.innerHTML = '';
    layers.forEach((layer, idx) =>
    {
        list.appendChild(layerCard(layer, idx, {
            count: layers.length,
            selectedIdx,
            isItems,
        }));
    });
    renderAssetGallery(assets, selectedIdx, layers, isItems);
}
