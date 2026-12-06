// The Art & Layers tab: layer lists, the PNG asset gallery, the Design picker and its preview.
import artConfig from './artTab.json' with { type: 'json' };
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
import { DomEvent } from './kit/dom.js';
import {
    DomIds,
    StudioSettings,
} from './kit/studioConfig.js';
import {
    Notify,
    TextGroup,
} from './kit/text.js';
import { FillSelect } from './kit/optionList.js';

export const ART_PREVIEW_SELECT_ID = DomIds.artPreviewSelect;
const ART_LIVE_PREVIEW_ID = artConfig.ids.livePreview;
const ArtId = Object.freeze(artConfig.ids);
const ArtClass = Object.freeze(artConfig.classes);
const ArtField = Object.freeze(artConfig.fields);
const ArtAttr = Object.freeze(artConfig.attributes);
const ArtStyle = Object.freeze(artConfig.styles);
const DIV_TAG = artConfig.divTag;
const CLICK_EVENT = DomEvent.Click;
// The picker's placeholder value when no card or item is active.
const NO_ENTITY_OPTION_VALUE = artConfig.noEntityOptionValue;
const ITEMS_TARGET = artConfig.itemsTarget;
const ASSET_GALLERY_LIMIT = StudioSettings.limits.assetGalleryItems;
const ITEM_KINDS = Object.freeze(artConfig.itemKinds);
const BLEND_MODES = Object.freeze(artConfig.blendModes);
const ITEM_MATCH_KINDS = Object.freeze(artConfig.itemMatchKinds);
const CARD_MATCH_KINDS = Object.freeze(artConfig.cardMatchKinds);
const ITEM_MODES = Object.freeze(artConfig.itemModes);
const CARD_MODES = Object.freeze(artConfig.cardModes);
// The artTab.json groups that name each choice of a layer's checkboxes and selects.
const ChoiceTextGroup = Object.freeze(artConfig.choiceTextGroups);
const DEFAULT_TINT = artConfig.defaultTint;
// What a layer field shows when the layer leaves it unset.
const LayerFallback = Object.freeze(artConfig.layerFallbacks);
const PercentRange = Object.freeze(artConfig.percentRange);
const ScaleRange = Object.freeze(artConfig.scaleRange);
const PERCENT_SUFFIX = artConfig.percentSuffix;
const KEY_SEPARATOR = artConfig.keySeparator;
const LINE_BREAK = artConfig.lineBreak;
const previewText = TextGroup(artConfig.textGroups.preview);
const layerCardText = TextGroup(artConfig.textGroups.layerCard);
const layersText = TextGroup(artConfig.textGroups.layers);
const assetsText = TextGroup(artConfig.textGroups.assets);
const NoActiveEntityText = Object.freeze({
    [GalleryKind.Cards]: previewText.noCard,
    [GalleryKind.Items]: previewText.noItem,
});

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
    return StudioText(`${group}${KEY_SEPARATOR}${value}`);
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
    const pickerKind = ToGalleryKind(state.artTarget);
    const pickerEntities = GalleryEntity[pickerKind];
    const options = pickerEntities.list(state).map((entity) => [
        pickerEntities.idOf(entity),
        GalleryView[pickerKind].optionLabel(entity),
    ]);
    const activeId = activeEntities.get(pickerKind);
    FillSelect(
        pickerSelect,
        options,
        {
            placeholder: !activeId
                ? [
                    NO_ENTITY_OPTION_VALUE,
                    NoActiveEntityText[pickerKind](),
                ]
                : null,
            selected: activeId || NO_ENTITY_OPTION_VALUE,
        },
    );
}

function kindCheckHtml(
    layer,
    idx,
    kind,
)
{
    const kinds = layer.entityKinds || ITEM_KINDS;
    return `<label class="${ArtClass.studioCheck}"><input type="checkbox" data-l-kind="${kind}" `
        + `data-l-idx="${idx}" ${attributeIf(kinds.includes(kind), ArtAttr.checked)} /> `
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
    return `<div class="${ArtClass.layerKindChecks}" style="${ArtStyle.spanTwo}">`
        + `<span>${layerCardText.appliesTo()}</span>${checks}</div>`;
}

function optionHtml(
    value,
    label,
    selected,
)
{
    return `<option value="${value}" ${attributeIf(selected, ArtAttr.selected)}>${label}</option>`;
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
            const selected = attributeIf((layer.motif || '') === motif, ArtAttr.selected);
            const label = motif || layerCardText.noMotif();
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
        layerCardText.tint(),
        ArtField.color,
        idx,
        layer.color || DEFAULT_TINT,
        DEFAULT_TINT,
    );
    const glow = textFieldHtml(
        layerCardText.glow(),
        ArtField.glow,
        idx,
        layer.glow || '',
        layerCardText.glowPlaceholder(),
    );
    return [
        '',
        ...selectLines(
            layerCardText.motif(),
            ArtField.motif,
            idx,
            motifOptionsHtml(layer),
        ),
        `        ${tint}`,
        `        ${glow}`,
    ].join(LINE_BREAK);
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
    const label = layerCardText.opacity({
        value: `<span class="${ArtClass.opacityVal}">${opacity}${PERCENT_SUFFIX}</span>`,
    });
    return `<label style="${ArtStyle.spanTwo}"><span style="${ArtStyle.nowrap}">`
        + `${label}</span><input type="range" `
        + `data-l-num="${ArtField.opacity}" data-l-idx="${idx}" ${rangeAttributes(PercentRange)}`
        + `value="${opacity}" /></label>`;
}

function layerHeadLines(
    layer,
    idx,
    count,
)
{
    const enabled = attributeIf(layer.enabled !== false, ArtAttr.checked);
    const heading = layerCardText.heading({
        number: idx + 1,
        name: EscapeHtml(layer.name || layer.id),
    });
    return [
        '',
        `      <div class="${ArtClass.layerCardHead}">`,
        `        <strong>${heading}</strong>`,
        '        <div>',
        `          <label class="${ArtClass.studioToggle}"><input type="checkbox" `
        + `data-l-enabled="${idx}" ${enabled} /> ${layerCardText.on()}</label>`,
        `          <button class="${ArtClass.smallButton}" data-l-up="${idx}" `
        + `${attributeIf(idx === 0, ArtAttr.disabled)}>`
        + `${layerCardText.moveUp()}</button>`,
        `          <button class="${ArtClass.smallButton}" data-l-down="${idx}" `
        + `${attributeIf(idx === count - 1, ArtAttr.disabled)}>`
        + `${layerCardText.moveDown()}</button>`,
        `          <button class="${ArtClass.warnSmallButton}" data-l-del="${idx}">`
        + `${layerCardText.remove()}</button>`,
        '        </div>',
        '      </div>',
    ];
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
        ? layerCardText.itemMatchPlaceholder()
        : layerCardText.cardMatchPlaceholder();
    const matchValue = textFieldHtml(
        layerCardText.matchValue(),
        ArtField.matchValue,
        idx,
        layer.matchValue,
        placeholder,
    );
    const assetId = textFieldHtml(
        layerCardText.assetId(),
        ArtField.assetId,
        idx,
        layer.assetId,
        layerCardText.assetIdPlaceholder(),
    );
    return [
        ...selectLines(
            layerCardText.matchRule(),
            ArtField.matchKind,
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
        layerCardText.scale(),
        ArtField.scale,
        idx,
        SafeNum(layer.scale, LayerFallback.scale),
        rangeAttributes(ScaleRange),
    );
    const positionX = numberFieldHtml(
        layerCardText.x(),
        ArtField.x,
        idx,
        SafeNum(layer.x, LayerFallback.x),
        position,
    );
    const positionY = numberFieldHtml(
        layerCardText.y(),
        ArtField.y,
        idx,
        SafeNum(layer.y, LayerFallback.y),
        position,
    );
    const zIndex = numberFieldHtml(
        layerCardText.zIndex(),
        ArtField.zIndex,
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
            layerCardText.mode(),
            ArtField.mode,
            idx,
            selectedOptionsHtml(modeOptions, layer.mode),
        ),
        ...selectLines(
            layerCardText.blendMode(),
            ArtField.blendMode,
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
    const nameLabel = layerCardText.name();
    const nameField = `<label>${nameLabel} <input type="text" data-l-field="${ArtField.name}" `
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
        `      <div class="${ArtClass.layerGrid}">`,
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
    ].join(LINE_BREAK);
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
    Notify(assetsText.assigned, {
        id: asset.id,
        number: ActiveArtLayerIdx() + 1,
    });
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
    thumb.title = assetsText.thumbTip({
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
            ? layersText.itemsDescription()
            : layersText.description();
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
