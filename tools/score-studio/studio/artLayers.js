// Card and item art layers: matching, the active list, one control edit and the rows by the card.
import layersConfig from './artLayers.json' with { type: 'json' };
import { GalleryKind } from '../workingContext.js';
import { state, StudioUi } from './studioState.js';
import { EscapeHtml, SafeNum } from './studioCore.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { RenderCardsGrid } from './cardGallery.js';
import { RefreshGalleryArtSoon, ShowGallery } from './galleryView.js';
import { RenderInspector } from './inspector.js';
import { RenderItemInspector } from './itemInspector.js';
import { RenderArtPreviewOnly, RenderArtTab } from './artTab.js';
import { FillConfigTemplate } from './kit/studioConfig.js';
import { TextGroup } from './kit/text.js';

const ITEMS_TARGET = layersConfig.itemsTarget;
const DEFAULT_ENTITY_KINDS = Object.freeze(layersConfig.defaultEntityKinds);
const FULL_OPACITY = layersConfig.fullOpacity;
const NO_OPACITY = layersConfig.noOpacity;
const OPACITY_FIELD = layersConfig.opacityField;
const PERCENT_SUFFIX = layersConfig.percentSuffix;
const DEFAULT_MATCH = layersConfig.defaultMatch;
const APPLY_STATUS_OP = layersConfig.applyStatusOp;
const MatchKind = Object.freeze(layersConfig.matchKinds);
const Selector = Object.freeze(layersConfig.selectors);
const LayerClass = Object.freeze(layersConfig.classes);
const DIV_TAG = layersConfig.divTag;
const CHECKED_ATTRIBUTE = layersConfig.checkedAttribute;
const LINE_BREAK = layersConfig.lineBreak;
const ContextEvent = Object.freeze(layersConfig.events);
const CENTER_SCROLL = Object.freeze(layersConfig.centerScroll);
const NO_SCROLL = Object.freeze(layersConfig.noScroll);
const contextText = TextGroup(layersConfig.textGroup);

function listLayerCardSelector(idx)
{
    return FillConfigTemplate(Selector.listLayerCardTemplate, { idx });
}

function matchesCard(
    layer,
    def,
    tags,
    statuses,
)
{
    if (layer.matchKind === DEFAULT_MATCH)
    {
        return true;
    }
    if (layer.matchKind === MatchKind.type)
    {
        return def.type === layer.matchValue;
    }
    if (layer.matchKind === MatchKind.tag)
    {
        return tags.includes(layer.matchValue);
    }
    if (layer.matchKind === MatchKind.status)
    {
        return statuses.includes(layer.matchValue);
    }
    return false;
}

// The card art layers that apply to a card, in z-order.
// `includeDisabled` keeps switched-off ones, so they can be switched back on beside the card.
export function MatchingCustomLayers(def, { includeDisabled = false } = {})
{
    const tags = def.tags || [];
    const statuses = (def.effects || [])
        .filter((effect) => effect.op === APPLY_STATUS_OP)
        .map((effect) => effect.status);
    return (state.artLayers.layers || [])
        .filter((layer) => (includeDisabled || layer.enabled !== false) && layer.assetId)
        .filter((layer) =>
            matchesCard(
                layer,
                def,
                tags,
                statuses,
            )
        )
        .sort((first, second) => (first.zIndex ?? 0) - (second.zIndex ?? 0));
}

export function ActiveArtLayersObj()
{
    return state.artTarget === ITEMS_TARGET
        ? state.itemArtLayers
        : state.artLayers;
}

export function ActiveArtLayerIdx()
{
    return state.artTarget === ITEMS_TARGET
        ? state.selectedItemLayerIdx
        : state.selectedLayerIdx;
}

export function SetActiveArtLayerIdx(idx)
{
    if (state.artTarget === ITEMS_TARGET)
    {
        state.selectedItemLayerIdx = idx;
    }
    else
    {
        state.selectedLayerIdx = idx;
    }
}

function setLayerKind(control, layer)
{
    const kind = control.dataset.lKind;
    const kinds = new Set(layer.entityKinds || DEFAULT_ENTITY_KINDS);
    if (control.checked)
    {
        kinds.add(kind);
    }
    else
    {
        kinds.delete(kind);
    }
    layer.entityKinds = [...kinds];
}

function setLayerNumber(control, layer)
{
    layer[control.dataset.lNum] = SafeNum(control.value, 0);
    if (control.dataset.lNum !== OPACITY_FIELD)
    {
        return;
    }
    const span = control.closest(Selector.label)?.querySelector(Selector.opacityValue);
    if (span)
    {
        span.textContent = `${layer.opacity}${PERCENT_SUFFIX}`;
    }
}

// One edit from a layer control goes into the layer.
// The previews and visible gallery update without rebuilding the layer controls.
export function ApplyArtLayerInput(
    control,
    layer,
    isItems,
)
{
    if (control.dataset.lEnabled !== undefined)
    {
        layer.enabled = control.checked;
    }
    else if (control.dataset.lKind)
    {
        setLayerKind(control, layer);
    }
    else if (control.dataset.lField)
    {
        layer[control.dataset.lField] = control.value;
    }
    else if (control.dataset.lNum)
    {
        setLayerNumber(control, layer);
    }
    SaveDraft();
    RenderArtPreviewOnly();
    RefreshGalleryArtSoon();
    if (isItems)
    {
        RenderItemInspector();
    }
    else
    {
        RenderInspector();
    }
}

// The Art layers list shows an edit made beside the card without being rebuilt.
function mirrorArtListControls(idx, layer)
{
    if (state.artTarget === ITEMS_TARGET)
    {
        return;
    }
    const cardElement = document.querySelector(listLayerCardSelector(idx));
    if (!cardElement)
    {
        return;
    }
    const show = cardElement.querySelector(
        FillConfigTemplate(Selector.layerEnabledTemplate, { idx }),
    );
    if (show)
    {
        show.checked = layer.enabled !== false;
    }
    const opacity = cardElement.querySelector(Selector.opacityControl);
    if (!opacity)
    {
        return;
    }
    opacity.value = String(SafeNum(layer.opacity, FULL_OPACITY));
    const span = opacity.closest(Selector.label)?.querySelector(Selector.opacityValue);
    if (span)
    {
        span.textContent = `${SafeNum(layer.opacity, FULL_OPACITY)}${PERCENT_SUFFIX}`;
    }
}

// Edit beside the card: select, open and show that card layer in the Art layers list.
function showArtLayerInList(idx)
{
    ShowGallery(GalleryKind.Cards);
    SetActiveArtLayerIdx(idx);
    RenderArtTab();
    const cardElement = document.querySelector(listLayerCardSelector(idx));
    if (!cardElement)
    {
        return;
    }
    const section = cardElement.closest(Selector.section);
    if (section && !section.open)
    {
        section.open = true;
    }
    cardElement.scrollIntoView(CENTER_SCROLL);
    cardElement.querySelector(Selector.nameField)?.focus(NO_SCROLL);
}

function artContextRowHtml(layer, idx)
{
    const name = layer.name || layer.id;
    const safeName = EscapeHtml(name);
    const opacityLabel = EscapeHtml(contextText.opacityLabel({ name }));
    const showLabel = EscapeHtml(contextText.showLabel({ name }));
    const editLabel = EscapeHtml(contextText.editLabel({ name }));
    const opacity = EscapeHtml(SafeNum(layer.opacity, FULL_OPACITY));
    const off = layer.enabled === false
        ? ` ${LayerClass.off}`
        : '';
    const checked = layer.enabled !== false
        ? CHECKED_ATTRIBUTE
        : '';
    return [
        `<div class="${LayerClass.row}${off}" data-layer-idx="${idx}">`,
        `      <span class="${LayerClass.name}" title="${safeName}">${safeName}</span>`,
        `      <label class="${LayerClass.show}">`
        + `<input type="checkbox" data-l-enabled="${idx}" ${checked} `
        + `aria-label="${showLabel}" /> ${contextText.show()}</label>`,
        `      <button type="button" class="${LayerClass.edit}" `
        + `data-layer-edit="${idx}" `
        + `aria-label="${editLabel}">${contextText.edit()}</button>`,
        `      <label class="${LayerClass.opacity}"><input type="range" `
        + `data-l-num="${OPACITY_FIELD}" `
        + `data-l-idx="${idx}" min="${NO_OPACITY}" max="${FULL_OPACITY}" value="${opacity}" `
        + `aria-label="${opacityLabel}" />`
        + `<span class="${LayerClass.opacityVal}">${opacity}${PERCENT_SUFFIX}</span>`
        + '</label>',
        '    </div>',
    ].join(LINE_BREAK);
}

// One edit in a row beside the card: one undo step per control in use.
function onArtContextInput(event, edit)
{
    const idx = Number(event.target.dataset.lIdx ?? event.target.dataset.lEnabled);
    // Read the layer from the current state, not from the list these rows were built from.
    const layer = (state.artLayers.layers || [])[idx];
    if (!layer)
    {
        return;
    }
    if (!edit.historyPushed)
    {
        PushHistory();
        edit.historyPushed = true;
    }
    ApplyArtLayerInput(
        event.target,
        layer,
        false,
    );
    const row = event.target.closest(Selector.contextRow);
    row?.classList.toggle(LayerClass.off, layer.enabled === false);
    mirrorArtListControls(idx, layer);
}

// Listeners live on this list, which every render replaces, so they never pile up on the column.
function wireArtContextList(list)
{
    const edit = { historyPushed: false };
    list.addEventListener(ContextEvent.focusIn, () =>
    {
        edit.historyPushed = false;
    });
    list.addEventListener(ContextEvent.input, (event) => onArtContextInput(event, edit));
    list.addEventListener(ContextEvent.pointerDown, () =>
    {
        StudioUi.artContextHold = true;
        window.addEventListener(ContextEvent.pointerUp, () =>
        {
            StudioUi.artContextHold = false;
        }, { once: true });
    });
    list.addEventListener(ContextEvent.change, () =>
    {
        edit.historyPushed = false;
        RenderCardsGrid();
    });
    list.addEventListener(ContextEvent.click, (event) =>
    {
        const edit = event.target.closest(Selector.editButton);
        if (edit)
        {
            showArtLayerInList(Number(edit.dataset.layerEdit));
        }
    });
}

// The rows are kept while one is in use or held by a pointer.
// Undo or a reload replaces the layer list, and then they are rebuilt even while in use.
function keepsArtRows(
    container,
    def,
    allLayers,
)
{
    const inUse = container.contains(document.activeElement)
        && document.activeElement.matches(Selector.input);
    const sameRows = container.firstChild && container.dataset.cardId === def.id
        && container.artLayersRef === allLayers;
    return Boolean(sameRows && (StudioUi.artContextHold || inUse));
}

// The Design view's rows beside the card: each card art layer that applies to it.
// Show and Opacity edit the layer as the Art layers list does; Edit finds it there.
export function RenderCardArtFields(container, def)
{
    // Rows in use are kept, so a queued refresh never rebuilds the slider under the pointer.
    const allLayers = state.artLayers.layers || [];
    if (
        keepsArtRows(
            container,
            def,
            allLayers,
        )
    )
    {
        return true;
    }
    container.dataset.cardId = def.id;
    container.artLayersRef = allLayers;
    const layers = MatchingCustomLayers(def, { includeDisabled: true });
    const list = document.createElement(DIV_TAG);
    list.className = LayerClass.contextList;
    if (!layers.length)
    {
        list.innerHTML = `<p class="${LayerClass.empty}">${contextText.noMatch()}</p>`;
        container.replaceChildren(list);
        return true;
    }
    const rows = layers.map((layer) => artContextRowHtml(layer, allLayers.indexOf(layer)));
    list.innerHTML = rows.join('');
    wireArtContextList(list);
    container.replaceChildren(list);
    return true;
}
