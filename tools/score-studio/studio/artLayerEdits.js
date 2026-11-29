// Art & Layers edits for cards or items: the Design target, + Add Layer, the preview picker, the
// asset search, the layer list, Save Layers to Repo and Download JSON. Wire() adds their listeners.
import layerTable from './artLayerEdits.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { Clone } from './studioCore.js';
import { Toast } from './toast.js';
import {
    PushHistory,
    RefreshDirtyStatus,
} from './history.js';
import {
    SaveDraft,
    WriteDraftNow,
} from './draft.js';
import {
    RenderCardsGrid,
    SelectStudioCard,
    SelectStudioItem,
} from './cardGallery.js';
import { RenderInspector } from './inspector.js';
import { RenderItemsGrid } from './itemsGallery.js';
import { RenderItemInspector } from './itemInspector.js';
import { ShowGallery } from './galleryView.js';
import {
    ART_PREVIEW_SELECT_ID,
    RenderArtTab,
} from './artTab.js';
import {
    ActiveArtLayerIdx,
    ActiveArtLayersObj,
    ApplyArtLayerInput,
    SetActiveArtLayerIdx,
} from './artLayers.js';
import {
    GalleryKind,
    SelectionOptions,
    ToGalleryKind,
} from '../workingContext.js';
import { StudioText } from '../studioText.js';

const FieldId = Object.freeze({
    addLayer: 'btn-add-layer',
    assetSearch: 'asset-search',
    layersList: 'art-layers-list',
    save: 'btn-save-art',
    download: 'btn-download-art',
});
const LAYER_CARD_SELECTOR = '.layer-card';
const LIST_LAYER_CARDS_SELECTOR = '#art-layers-list .layer-card';
const SELECTED_CLASS = 'is-selected';
const ID_RADIX = 36;
const JSON_TYPE = 'application/json';
const POST_METHOD = 'POST';
const CONTENT_TYPE_HEADER = 'Content-Type';
const JSON_INDENT = 2;
const SAVE_FAILED_TEXT = 'artTab.layerEdits.saveFailed';
const LINK_TAG = 'a';
const StateField = Object.freeze({
    [GalleryKind.Cards]: Object.freeze({
        layers: 'artLayers',
        repo: 'repoArtLayers',
    }),
    [GalleryKind.Items]: Object.freeze({
        layers: 'itemArtLayers',
        repo: 'repoItemArtLayers',
    }),
});
const CLICK_EVENT = 'click';
const CHANGE_EVENT = 'change';
const INPUT_EVENT = 'input';
const FOCUSIN_EVENT = 'focusin';
const NO_SCROLL = Object.freeze({ preventScroll: true });

// Typing and slider drags in a layer record one undo step per focus.
let layerEditHistoryPushed = false;

function element(id)
{
    return document.getElementById(id);
}

function itemsTarget()
{
    return state.artTarget === GalleryKind.Items;
}

function targetKind()
{
    return itemsTarget()
        ? GalleryKind.Items
        : GalleryKind.Cards;
}

function renderTargetGallery()
{
    if (itemsTarget())
    {
        RenderItemsGrid();
        RenderItemInspector();
    }
    else
    {
        RenderCardsGrid();
        RenderInspector();
    }
}

function newLayer(layers)
{
    const target = layerTable.targets[targetKind()];
    return {
        ...Clone(target.newLayer),
        id: `${target.idPrefix}${Date.now().toString(ID_RADIX)}`,
        zIndex: layers.length + 1,
    };
}

function addLayer()
{
    PushHistory();
    const layers = ActiveArtLayersObj().layers;
    layers.push(newLayer(layers));
    SetActiveArtLayerIdx(layers.length - 1);
    RenderArtTab();
    if (itemsTarget())
    {
        RenderItemsGrid();
        RenderItemInspector();
    }
    SaveDraft();
}

// The Design target is the gallery context, so it switches the gallery too.
function wireTargets()
{
    document.querySelectorAll('[data-art-target]').forEach(button =>
    {
        button.addEventListener(CLICK_EVENT, () =>
        {
            const kind = ToGalleryKind(button.dataset.artTarget);
            if (kind !== StudioUi.activeGallery)
            {
                ShowGallery(kind);
            }
            else
            {
                RenderArtTab();
            }
            // The pane moved with the gallery; keep focus on the button, not the page body.
            if (document.activeElement !== button)
            {
                button.focus(NO_SCROLL);
            }
        });
    });
}

function isMoveControl(dataset)
{
    return dataset.lUp !== undefined || dataset.lDown !== undefined || dataset.lDel !== undefined;
}

// A click elsewhere on a layer card selects it; asset thumbnails then assign to that layer.
function selectLayerCard(layerCard)
{
    const selectedIndex = Number(layerCard.dataset.layerCardIdx);
    if (Number.isNaN(selectedIndex) || selectedIndex === ActiveArtLayerIdx())
    {
        return;
    }
    SetActiveArtLayerIdx(selectedIndex);
    document.querySelectorAll(LIST_LAYER_CARDS_SELECTOR).forEach((card, index) =>
    {
        card.classList.toggle(SELECTED_CLASS, index === selectedIndex);
    });
}

// Swaps the layer at `from` with its neighbour `to`, which becomes the active layer.
function swapLayers(layers, { from, to })
{
    [
        layers[to],
        layers[from],
    ] = [
        layers[from],
        layers[to],
    ];
    SetActiveArtLayerIdx(to);
}

function moveOrDeleteLayer(dataset, index)
{
    const layers = ActiveArtLayersObj().layers;
    PushHistory();
    if (dataset.lUp !== undefined && index > 0)
    {
        swapLayers(layers, {
            from: index,
            to: index - 1,
        });
    }
    if (dataset.lDown !== undefined && index < layers.length - 1)
    {
        swapLayers(layers, {
            from: index,
            to: index + 1,
        });
    }
    if (dataset.lDel !== undefined)
    {
        layers.splice(index, 1);
    }
    RenderArtTab();
    renderTargetGallery();
    SaveDraft();
}

function onLayerListClick(event)
{
    const dataset = event.target.dataset;
    const layerCard = event.target.closest(LAYER_CARD_SELECTOR);
    if (layerCard && !isMoveControl(dataset))
    {
        selectLayerCard(layerCard);
        return;
    }
    const index = Number(dataset.lUp ?? dataset.lDown ?? dataset.lDel);
    if (Number.isNaN(index))
    {
        return;
    }
    moveOrDeleteLayer(dataset, index);
}

function onLayerInput(event)
{
    const index = Number(event.target.dataset.lIdx ?? event.target.dataset.lEnabled);
    if (Number.isNaN(index))
    {
        return;
    }
    const layer = ActiveArtLayersObj().layers[index];
    if (!layer)
    {
        return;
    }
    if (!layerEditHistoryPushed)
    {
        PushHistory();
        layerEditHistoryPushed = true;
    }
    ApplyArtLayerInput(
        event.target,
        layer,
        itemsTarget(),
    );
}

function wireLayerList()
{
    const list = element(FieldId.layersList);
    list.addEventListener(CLICK_EVENT, onLayerListClick);
    list.addEventListener(FOCUSIN_EVENT, () =>
    {
        layerEditHistoryPushed = false;
    });
    list.addEventListener(INPUT_EVENT, onLayerInput);
    list.addEventListener(CHANGE_EVENT, () =>
    {
        layerEditHistoryPushed = false;
        if (itemsTarget())
        {
            RenderItemsGrid();
        }
        else
        {
            RenderCardsGrid();
        }
    });
}

async function postLayers(target, fields)
{
    const response = await fetch(target.saveEndpoint, {
        method: POST_METHOD,
        headers: {
            [CONTENT_TYPE_HEADER]: JSON_TYPE,
        },
        body: JSON.stringify({ [target.bodyField]: state[fields.layers] }),
    });
    const data = await response.json();
    if (!data.ok)
    {
        throw new Error(data.error);
    }
    return data;
}

async function saveLayers()
{
    const kind = targetKind();
    const target = layerTable.targets[kind];
    const fields = StateField[kind];
    try
    {
        const data = await postLayers(target, fields);
        state[fields.repo] = Clone(state[fields.layers]);
        WriteDraftNow();
        RefreshDirtyStatus();
        Toast(StudioText(target.savedToastKey, {
            count: data.layerCount,
            path: data.path,
        }));
    }
    catch (error)
    {
        Toast(StudioText(SAVE_FAILED_TEXT, { message: error.message }));
    }
}

function downloadLayers()
{
    const kind = targetKind();
    const payload = state[StateField[kind].layers];
    const json = JSON.stringify(
        payload,
        null,
        JSON_INDENT,
    ) + '\n';
    const blob = new Blob([json], { type: JSON_TYPE });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement(LINK_TAG), {
        href: url,
        download: layerTable.targets[kind].downloadName,
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), layerTable.downloadUrlLifetimeMs);
}

/** The Design target, + Add Layer, preview picker, asset search, layer list, Save and Download. */
export function Wire()
{
    wireTargets();
    element(FieldId.addLayer).addEventListener(CLICK_EVENT, addLayer);
    document.getElementById(ART_PREVIEW_SELECT_ID).addEventListener(CHANGE_EVENT, (event) =>
    {
        if (!event.target.value)
        {
            return;
        }
        if (state.artTarget === GalleryKind.Items)
        {
            SelectStudioItem(event.target.value, SelectionOptions.Reveal);
        }
        else
        {
            SelectStudioCard(event.target.value, SelectionOptions.Reveal);
        }
    });
    element(FieldId.assetSearch).addEventListener(INPUT_EVENT, RenderArtTab);
    wireLayerList();
    element(FieldId.save).addEventListener(CLICK_EVENT, saveLayers);
    element(FieldId.download).addEventListener(CLICK_EVENT, downloadLayers);
}
