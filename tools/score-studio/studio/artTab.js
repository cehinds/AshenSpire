// The Art & Layers tab: layer lists, the PNG asset gallery, the Design picker and its preview.
import { CardArtOptionGroups, FillCardArtOptions } from './cardArtLibraryOptions.js';
import { balance } from '../../../src/content/balance.js';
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
import { StudioText } from '../studioText.js';
import {
    ActiveArtLayerIdx,
    ActiveArtLayersObj,
    SetActiveArtLayerIdx,
} from './artLayers.js';

export const ART_PREVIEW_SELECT_ID = 'art-preview-card-select';
const ART_LIVE_PREVIEW_ID = 'art-live-preview';
const ArtId = Object.freeze({
    assetSearch: 'asset-search',
    assetGallery: 'asset-gallery',
    assetCount: 'asset-count',
    targetCards: 'btn-art-target-cards',
    targetItems: 'btn-art-target-items',
    description: 'art-layers-desc',
    layersList: 'art-layers-list',
});
const ArtClass = Object.freeze({
    layerCard: 'layer-card',
    selected: ' is-selected',
    assetThumb: 'asset-thumb',
    active: 'is-active',
});
const DIV_TAG = 'div';
const CLICK_EVENT = 'click';
// The picker's placeholder value when no card or item is active.
const NO_ENTITY_OPTION_VALUE = '';
const NoActiveEntityOption = Object.freeze({
    [GalleryKind.Cards]: StudioText('artTab.preview.noCard'),
    [GalleryKind.Items]: StudioText('artTab.preview.noItem'),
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
const ITEM_MATCH_KINDS = Object.freeze([
    'trait',
    'element',
    'poise',
    'gearType',
    'armourGroup',
    'rarity',
    'tag',
    'default',
]);
const CARD_MATCH_KINDS = Object.freeze([
    'tag',
    'status',
    'type',
    'default',
]);
const ITEM_MODES = Object.freeze([
    'under',
    'stack',
]);
const CARD_MODES = Object.freeze([
    'stack',
    'replace',
]);
// The artTab.json groups that name each choice of a layer's checkboxes and selects.
const ChoiceTextGroup = Object.freeze({
    itemKinds: 'artTab.itemKinds',
    matchRules: 'artTab.matchRules',
    itemModes: 'artTab.itemModes',
    cardModes: 'artTab.cardModes',
    blendModes: 'artTab.blendModes',
});
const ITEM_MATCH_PLACEHOLDER = StudioText('artTab.layerCard.itemMatchPlaceholder');
const CARD_MATCH_PLACEHOLDER = StudioText('artTab.layerCard.cardMatchPlaceholder');
const DEFAULT_TINT = '#c9a227';
// What a layer field shows when the layer leaves it unset.
const LayerFallback = Object.freeze({
    opacity: 100,
    scale: 80,
    x: 50,
    y: 50,
    zIndex: 1,
});
const PercentRange = Object.freeze({
    min: 0,
    max: 100,
});
const ScaleRange = Object.freeze({
    min: 10,
    max: 150,
});
const ITEMS_DESCRIPTION = StudioText('artTab.layers.itemsDescription');
const CARDS_DESCRIPTION = StudioText('artTab.layers.description');

function attributeIf(on, attribute)
{
    return on
        ? attribute
        : '';
}

// The min and max attributes of a number or range input, with the space after them.
function rangeAttributes(range)
{
    return `min="${range.min}" max="${range.max}" `;
}

function choiceText(group, value)
{
    return StudioText(`${group}.${value}`);
}

// [value, label] pairs for a select, the labels read from one artTab.json group.
function choiceOptions(values, group)
{
    return values.map((value) => [
        value,
        choiceText(group, value),
    ]);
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

function kindCheckHtml(
    layer,
    idx,
    kind,
)
{
    const kinds = layer.entityKinds || ITEM_KINDS;
    return `<label class="studio-check"><input type="checkbox" data-l-kind="${kind}" `
        + `data-l-idx="${idx}" ${attributeIf(kinds.includes(kind), 'checked')} /> `
        + `${choiceText(ChoiceTextGroup.itemKinds, kind)}</label>`;
}

function kindsHtml(
    layer,
    idx,
    isItems,
)
{
    if (!isItems)
    {
        return '';
    }
    const checks = ITEM_KINDS.map((kind) =>
        kindCheckHtml(
            layer,
            idx,
            kind,
        )
    ).join('');
    return '<div class="layer-kind-checks" style="grid-column: span 2;">'
        + `<span>${StudioText('artTab.layerCard.appliesTo')}</span>${checks}</div>`;
}

function optionHtml(
    value,
    label,
    selected,
)
{
    return `<option value="${value}" ${attributeIf(selected, 'selected')}>${label}</option>`;
}

function selectedOptionsHtml(options, current)
{
    return options
        .map(([value, label]) =>
            optionHtml(
                value,
                label,
                current === value,
            )
        )
        .join('');
}

function motifOptionsHtml(layer)
{
    return ITEM_MOTIF_OPTIONS
        .map((motif) =>
        {
            const selected = attributeIf((layer.motif || '') === motif, 'selected');
            const label = motif || StudioText('artTab.layerCard.noMotif');
            return `<option value="${EscapeHtml(motif)}" ${selected}>${label}</option>`;
        })
        .join('');
}

// A labelled select in the layer grid, its options on their own line.
function selectLines(
    label,
    field,
    idx,
    optionsHtml,
)
{
    return [
        `        <label>${label}`,
        `          <select data-l-field="${field}" data-l-idx="${idx}">`,
        `            ${optionsHtml}`,
        '          </select>',
        '        </label>',
    ];
}

function textFieldHtml(
    label,
    field,
    idx,
    value,
    placeholder,
)
{
    return `<label>${label} <input type="text" data-l-field="${field}" data-l-idx="${idx}" `
        + `value="${EscapeHtml(value)}" placeholder="${placeholder}" /></label>`;
}

function extraItemFieldsHtml(
    layer,
    idx,
    isItems,
)
{
    if (!isItems)
    {
        return '';
    }
    const tint = textFieldHtml(
        StudioText('artTab.layerCard.tint'),
        'color',
        idx,
        layer.color || DEFAULT_TINT,
        DEFAULT_TINT,
    );
    const glow = textFieldHtml(
        StudioText('artTab.layerCard.glow'),
        'glow',
        idx,
        layer.glow || '',
        StudioText('artTab.layerCard.glowPlaceholder'),
    );
    return [
        '',
        ...selectLines(
            StudioText('artTab.layerCard.motif'),
            'motif',
            idx,
            motifOptionsHtml(layer),
        ),
        `        ${tint}`,
        `        ${glow}`,
    ].join('\n');
}

function numberFieldHtml(
    label,
    field,
    idx,
    value,
    range = '',
)
{
    return `<label>${label} <input type="number" data-l-num="${field}" data-l-idx="${idx}" `
        + `${range}value="${EscapeHtml(value)}" /></label>`;
}

function opacityFieldHtml(layer, idx)
{
    const opacity = EscapeHtml(SafeNum(layer.opacity, LayerFallback.opacity));
    const label = StudioText('artTab.layerCard.opacity', {
        value: `<span class="opacity-val">${opacity}%</span>`,
    });
    return '<label style="grid-column: span 2;"><span style="white-space:nowrap;">'
        + `${label}</span><input type="range" `
        + `data-l-num="opacity" data-l-idx="${idx}" ${rangeAttributes(PercentRange)}`
        + `value="${opacity}" /></label>`;
}

function layerHeadLines(
    layer,
    idx,
    count,
)
{
    const enabled = attributeIf(layer.enabled !== false, 'checked');
    const heading = StudioText('artTab.layerCard.heading', {
        number: idx + 1,
        name: EscapeHtml(layer.name || layer.id),
    });
    return [
        '',
        '      <div class="layer-card-head">',
        `        <strong>${heading}</strong>`,
        '        <div>',
        `          <label class="studio-toggle"><input type="checkbox" data-l-enabled="${idx}" `
        + `${enabled} /> ${StudioText('artTab.layerCard.on')}</label>`,
        `          <button class="s-btn s-btn-sm" data-l-up="${idx}" `
        + `${attributeIf(idx === 0, 'disabled')}>`
        + `${StudioText('artTab.layerCard.moveUp')}</button>`,
        `          <button class="s-btn s-btn-sm" data-l-down="${idx}" `
        + `${attributeIf(idx === count - 1, 'disabled')}>`
        + `${StudioText('artTab.layerCard.moveDown')}</button>`,
        `          <button class="s-btn s-btn-sm s-btn-warn" data-l-del="${idx}">`
        + `${StudioText('artTab.layerCard.remove')}</button>`,
        '        </div>',
        '      </div>',
    ];
}

function layerAssetField(layer, idx, isItems)
{
    const label = StudioText('artTab.layerCard.assetId');
    if (isItems)
    {
        return textFieldHtml(
            label,
            'assetId',
            idx,
            layer.assetId,
            StudioText('artTab.layerCard.assetIdPlaceholder'),
        );
    }
    const select = document.createElement('select');
    const groups = CardArtOptionGroups(balance.cardArt, { selected: layer.assetId });
    FillCardArtOptions(select, groups, layer.assetId, StudioText('artTab.layerCard.noAsset'));
    return selectLines(label, 'assetId', idx, select.innerHTML).join('\n');
}

function layerMatchLines(
    layer,
    idx,
    isItems,
)
{
    const matchKinds = isItems
        ? ITEM_MATCH_KINDS
        : CARD_MATCH_KINDS;
    const matchOptions = choiceOptions(matchKinds, ChoiceTextGroup.matchRules);
    const placeholder = isItems
        ? ITEM_MATCH_PLACEHOLDER
        : CARD_MATCH_PLACEHOLDER;
    const matchValue = textFieldHtml(
        StudioText('artTab.layerCard.matchValue'),
        'matchValue',
        idx,
        layer.matchValue,
        placeholder,
    );
    const assetId = layerAssetField(layer, idx, isItems);
    return [
        ...selectLines(
            StudioText('artTab.layerCard.matchRule'),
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
    const position = rangeAttributes(PercentRange);
    const scale = numberFieldHtml(
        StudioText('artTab.layerCard.scale'),
        'scale',
        idx,
        SafeNum(layer.scale, LayerFallback.scale),
        rangeAttributes(ScaleRange),
    );
    const positionX = numberFieldHtml(
        StudioText('artTab.layerCard.x'),
        'x',
        idx,
        SafeNum(layer.x, LayerFallback.x),
        position,
    );
    const positionY = numberFieldHtml(
        StudioText('artTab.layerCard.y'),
        'y',
        idx,
        SafeNum(layer.y, LayerFallback.y),
        position,
    );
    const zIndex = numberFieldHtml(
        StudioText('artTab.layerCard.zIndex'),
        'zIndex',
        idx,
        SafeNum(layer.zIndex, LayerFallback.zIndex),
    );
    return [
        `        ${positionX}`,
        `        ${positionY}`,
        `        ${scale}`,
        `        ${zIndex}`,
        `        ${opacityFieldHtml(layer, idx)}`,
    ];
}

// The Mode and Blend Mode selects of a layer.
function layerModeLines(
    layer,
    idx,
    isItems,
)
{
    const modeOptions = isItems
        ? choiceOptions(ITEM_MODES, ChoiceTextGroup.itemModes)
        : choiceOptions(CARD_MODES, ChoiceTextGroup.cardModes);
    const blendOptions = choiceOptions(BLEND_MODES, ChoiceTextGroup.blendModes)
        .map(([mode, label]) =>
            optionHtml(
                mode,
                label,
                layer.blendMode === mode,
            )
        )
        .join('');
    return [
        ...selectLines(
            StudioText('artTab.layerCard.mode'),
            'mode',
            idx,
            selectedOptionsHtml(modeOptions, layer.mode),
        ),
        ...selectLines(
            StudioText('artTab.layerCard.blendMode'),
            'blendMode',
            idx,
            blendOptions,
        ),
    ];
}

function layerGridLines(
    layer,
    idx,
    isItems,
)
{
    const nameLabel = StudioText('artTab.layerCard.name');
    const nameField = `<label>${nameLabel} <input type="text" data-l-field="name" `
        + `data-l-idx="${idx}" value="${EscapeHtml(layer.name)}" /></label>`;
    const kinds = kindsHtml(
        layer,
        idx,
        isItems,
    );
    const extraFields = extraItemFieldsHtml(
        layer,
        idx,
        isItems,
    );
    return [
        '      <div class="layer-grid">',
        `        ${kinds}`,
        `        ${nameField}`,
        ...layerMatchLines(
            layer,
            idx,
            isItems,
        ),
        ...layerModeLines(
            layer,
            idx,
            isItems,
        ),
        `        ${extraFields}`,
        ...layerPlacementLines(layer, idx),
        '      </div>',
    ];
}

function layerCard(
    layer,
    idx,
    {
        count,
        selectedIdx,
        isItems,
    },
)
{
    const card = document.createElement(DIV_TAG);
    card.className = ArtClass.layerCard + attributeIf(idx === selectedIdx, ArtClass.selected);
    card.dataset.layerCardIdx = String(idx);
    card.innerHTML = [
        ...layerHeadLines(
            layer,
            idx,
            count,
        ),
        ...layerGridLines(
            layer,
            idx,
            isItems,
        ),
    ].join('\n');
    return card;
}

function assignAsset(
    asset,
    layers,
    isItems,
)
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
    Toast(StudioText('artTab.assets.assigned', {
        id: asset.id,
        number: ActiveArtLayerIdx() + 1,
    }));
}

function assetThumb(
    asset,
    selectedIdx,
    layers,
    isItems,
)
{
    const thumb = document.createElement(DIV_TAG);
    thumb.className = ArtClass.assetThumb;
    const layerNumber = selectedIdx + 1;
    thumb.title = StudioText('artTab.assets.thumbTip', {
        id: asset.id,
        name: asset.name,
        number: layerNumber,
    });
    const id = EscapeHtml(asset.id);
    thumb.innerHTML = `<img src="${EscapeHtml(asset.path)}" loading="lazy" alt="" />`
        + `<div title="${id}">${id}</div>`;
    thumb.addEventListener(CLICK_EVENT, () =>
        assignAsset(
            asset,
            layers,
            isItems,
        ));
    return thumb;
}

// Asset gallery.
function renderAssetGallery(
    assets,
    selectedIdx,
    layers,
    isItems,
)
{
    const query = document.getElementById(ArtId.assetSearch).value.trim().toLowerCase();
    const gallery = document.getElementById(ArtId.assetGallery);
    gallery.innerHTML = '';
    const shown = assets
        .filter((asset) => !query || `${asset.id} ${asset.name}`.toLowerCase().includes(query))
        .slice(0, ASSET_GALLERY_LIMIT);
    for (const asset of shown)
    {
        gallery.appendChild(assetThumb(
            asset,
            selectedIdx,
            layers,
            isItems,
        ));
    }
}

function renderArtTargetChrome(isItems)
{
    document.getElementById(ArtId.targetCards)?.classList.toggle(ArtClass.active, !isItems);
    document.getElementById(ArtId.targetItems)?.classList.toggle(ArtClass.active, isItems);
    const description = document.getElementById(ArtId.description);
    if (description)
    {
        description.textContent = isItems
            ? ITEMS_DESCRIPTION
            : CARDS_DESCRIPTION;
    }
}

export function RenderArtTab()
{
    const list = document.getElementById(ArtId.layersList);
    const assets = Object.values(reviewedCardArtCatalog.assets || {});
    document.getElementById(ArtId.assetCount).textContent = String(assets.length);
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
    renderAssetGallery(
        assets,
        selectedIdx,
        layers,
        isItems,
    );
}
