// Card and item art layers: matching, the active list, one control edit and the rows by the card.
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
import { StudioText } from '../studioText.js';

const ITEMS_TARGET = 'items';
const DEFAULT_ENTITY_KINDS = Object.freeze([
    'weapon',
    'armour',
    'relic',
]);
const FULL_OPACITY = 100;
const NO_OPACITY = 0;
const OPACITY_FIELD = 'opacity';
const DEFAULT_MATCH = 'default';
const APPLY_STATUS_OP = 'applyStatus';
const MatchKind = Object.freeze({
    type: 'type',
    tag: 'tag',
    status: 'status',
});
const Selector = Object.freeze({
    label: 'label',
    opacityValue: '.opacity-val',
    opacityControl: '[data-l-num="opacity"]',
    nameField: '[data-l-field="name"]',
    contextRow: '.art-context-row',
    editButton: '[data-layer-edit]',
    section: 'details',
    input: 'input',
});
const CONTEXT_LIST_CLASS = 'art-context-list';
const OFF_CLASS = 'is-off';
const DIV_TAG = 'div';
const ContextEvent = Object.freeze({
    focusIn: 'focusin',
    input: 'input',
    pointerDown: 'pointerdown',
    pointerUp: 'pointerup',
    change: 'change',
    click: 'click',
});
const CENTER_SCROLL = Object.freeze({ block: 'center' });
const NO_SCROLL = Object.freeze({ preventScroll: true });
const NO_MATCH_HTML = '<p class="studio-muted art-context-empty">'
    + `${StudioText('artTab.context.noMatch')}</p>`;

function listLayerCardSelector(idx)
{
    return `#art-layers-list .layer-card[data-layer-card-idx="${idx}"]`;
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
        span.textContent = `${layer.opacity}%`;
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
    const show = cardElement.querySelector(`[data-l-enabled="${idx}"]`);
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
        span.textContent = `${SafeNum(layer.opacity, FULL_OPACITY)}%`;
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
    const opacityLabel = EscapeHtml(StudioText('artTab.context.opacityLabel', { name }));
    const showLabel = EscapeHtml(StudioText('artTab.context.showLabel', { name }));
    const editLabel = EscapeHtml(StudioText('artTab.context.editLabel', { name }));
    const opacity = EscapeHtml(SafeNum(layer.opacity, FULL_OPACITY));
    const off = layer.enabled === false
        ? ` ${OFF_CLASS}`
        : '';
    const checked = layer.enabled !== false
        ? 'checked'
        : '';
    return [
        `<div class="art-context-row${off}" data-layer-idx="${idx}">`,
        `      <span class="art-context-name" title="${safeName}">${safeName}</span>`,
        '      <label class="art-context-show">'
        + `<input type="checkbox" data-l-enabled="${idx}" ${checked} `
        + `aria-label="${showLabel}" /> ${StudioText('artTab.context.show')}</label>`,
        '      <button type="button" class="s-btn s-btn-sm art-context-edit" '
        + `data-layer-edit="${idx}" `
        + `aria-label="${editLabel}">${StudioText('artTab.context.edit')}</button>`,
        `      <label class="art-context-opacity"><input type="range" data-l-num="opacity" `
        + `data-l-idx="${idx}" min="${NO_OPACITY}" max="${FULL_OPACITY}" value="${opacity}" `
        + `aria-label="${opacityLabel}" /><span class="opacity-val">${opacity}%</span>`
        + '</label>',
        '    </div>',
    ].join('\n');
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
    row?.classList.toggle(OFF_CLASS, layer.enabled === false);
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
    list.className = CONTEXT_LIST_CLASS;
    if (!layers.length)
    {
        list.innerHTML = NO_MATCH_HTML;
        container.replaceChildren(list);
        return true;
    }
    const rows = layers.map((layer) => artContextRowHtml(layer, allLayers.indexOf(layer)));
    list.innerHTML = rows.join('');
    wireArtContextList(list);
    container.replaceChildren(list);
    return true;
}
