// Card and item art layers: which card layers apply to a card, the active layer list, one edit from
// a layer control, and the Design view's layer rows beside the card.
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
const NO_MATCH_HTML = '<p class="studio-muted art-context-empty">'
    + `${StudioText('artTab.context.noMatch')}</p>`;

function matchesCard(layer, def, tags, statuses)
{
    if (layer.matchKind === 'default')
    {
        return true;
    }
    if (layer.matchKind === 'type')
    {
        return def.type === layer.matchValue;
    }
    if (layer.matchKind === 'tag')
    {
        return tags.includes(layer.matchValue);
    }
    if (layer.matchKind === 'status')
    {
        return statuses.includes(layer.matchValue);
    }
    return false;
}

// The card art layers that apply to a card, in z-order. `includeDisabled` keeps the ones switched
// off, so they can be switched back on from beside the card.
export function MatchingCustomLayers(def, { includeDisabled = false } = {})
{
    const tags = def.tags || [];
    const statuses = (def.effects || [])
        .filter((effect) => effect.op === 'applyStatus')
        .map((effect) => effect.status);
    return (state.artLayers.layers || [])
        .filter((layer) => (includeDisabled || layer.enabled !== false) && layer.assetId)
        .filter((layer) => matchesCard(layer, def, tags, statuses))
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
    if (control.dataset.lNum !== 'opacity')
    {
        return;
    }
    const span = control.closest('label')?.querySelector('.opacity-val');
    if (span)
    {
        span.textContent = `${layer.opacity}%`;
    }
}

// One edit from a layer control (the Art layers list, or the rows beside the card): the control's
// value goes into the layer, then the previews and the visible gallery update without rebuilding
// the layer controls.
export function ApplyArtLayerInput(control, layer, isItems)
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
    const cardElement = document.querySelector(
        `#art-layers-list .layer-card[data-layer-card-idx="${idx}"]`,
    );
    if (!cardElement)
    {
        return;
    }
    const show = cardElement.querySelector(`[data-l-enabled="${idx}"]`);
    if (show)
    {
        show.checked = layer.enabled !== false;
    }
    const opacity = cardElement.querySelector('[data-l-num="opacity"]');
    if (!opacity)
    {
        return;
    }
    opacity.value = String(SafeNum(layer.opacity, FULL_OPACITY));
    const span = opacity.closest('label')?.querySelector('.opacity-val');
    if (span)
    {
        span.textContent = `${SafeNum(layer.opacity, FULL_OPACITY)}%`;
    }
}

// Edit beside the card: select that card layer in the Art layers list, open its section and bring
// it into view.
function showArtLayerInList(idx)
{
    ShowGallery(GalleryKind.Cards);
    SetActiveArtLayerIdx(idx);
    RenderArtTab();
    const cardElement = document.querySelector(
        `#art-layers-list .layer-card[data-layer-card-idx="${idx}"]`,
    );
    if (!cardElement)
    {
        return;
    }
    const section = cardElement.closest('details');
    if (section && !section.open)
    {
        section.open = true;
    }
    cardElement.scrollIntoView({ block: 'center' });
    cardElement.querySelector('[data-l-field="name"]')?.focus({ preventScroll: true });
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
        ? ' is-off'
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
        + `data-l-idx="${idx}" min="0" max="100" value="${opacity}" `
        + `aria-label="${opacityLabel}" /><span class="opacity-val">${opacity}%</span>`
        + '</label>',
        '    </div>',
    ].join('\n');
}

// One edit in a row beside the card: one undo step per control in use.
function onArtContextInput(event, edit)
{
    const idx = Number(event.target.dataset.lIdx ?? event.target.dataset.lEnabled);
    // Read the layer from the current state at edit time, not from the list these rows were built
    // from.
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
    ApplyArtLayerInput(event.target, layer, false);
    event.target.closest('.art-context-row')?.classList.toggle('is-off', layer.enabled === false);
    mirrorArtListControls(idx, layer);
}

// Listeners live on this list, which every render replaces, so they never pile up on the column.
function wireArtContextList(list)
{
    const edit = { historyPushed: false };
    list.addEventListener('focusin', () =>
    {
        edit.historyPushed = false;
    });
    list.addEventListener('input', (event) => onArtContextInput(event, edit));
    list.addEventListener('pointerdown', () =>
    {
        StudioUi.artContextHold = true;
        window.addEventListener('pointerup', () =>
        {
            StudioUi.artContextHold = false;
        }, { once: true });
    });
    list.addEventListener('change', () =>
    {
        edit.historyPushed = false;
        RenderCardsGrid();
    });
    list.addEventListener('click', (event) =>
    {
        const edit = event.target.closest('[data-layer-edit]');
        if (edit)
        {
            showArtLayerInList(Number(edit.dataset.layerEdit));
        }
    });
}

// The rows are kept while one is in use, or held by a pointer; undo or a reload replaces the layer
// list, and then they are rebuilt even while in use, never left on stale layers.
function keepsArtRows(container, def, allLayers)
{
    const inUse = container.contains(document.activeElement)
        && document.activeElement.matches('input');
    const sameRows = container.firstChild && container.dataset.cardId === def.id
        && container.artLayersRef === allLayers;
    return Boolean(sameRows && (StudioUi.artContextHold || inUse));
}

// The Design view's rows beside the card: each card art layer that applies to it, with Show and
// Opacity bound to the layer (the same edit path as the Art layers list) and Edit to find it there.
export function RenderCardArtFields(container, def)
{
    // While a row's control is in use the rows are kept, so an edit's queued gallery refresh never
    // rebuilds the slider under the pointer or takes keyboard focus away.
    const allLayers = state.artLayers.layers || [];
    if (keepsArtRows(container, def, allLayers))
    {
        return true;
    }
    container.dataset.cardId = def.id;
    container.artLayersRef = allLayers;
    const layers = MatchingCustomLayers(def, { includeDisabled: true });
    const list = document.createElement('div');
    list.className = 'art-context-list';
    if (!layers.length)
    {
        list.innerHTML = NO_MATCH_HTML;
        container.replaceChildren(list);
        return true;
    }
    list.innerHTML = layers.map((layer) => artContextRowHtml(layer, allLayers.indexOf(layer))).join(
        '',
    );
    wireArtContextList(list);
    container.replaceChildren(list);
    return true;
}
