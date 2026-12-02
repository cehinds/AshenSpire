// Art & Layers edits for cards or items: the Design target, + Add Layer, the preview picker, the
// asset search, the layer list, Save Layers to Repo and Download JSON. Wire() adds their listeners.
import layerTable from './artLayerEdits.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { CurrentCardRuleScope } from './cardArtRuleChoices.js';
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
import { BindControls } from './kit/controlBinder.js';

const FieldId = Object.freeze(layerTable.fieldIds);
const ruleUi = layerTable.cardRuleControls;
const ruleField = ruleUi.fields;
const LAYER_CARD_SELECTOR = ruleUi.selectors.row;
const LIST_LAYER_CARDS_SELECTOR = ruleUi.selectors.rows;
const SELECTED_CLASS = ruleUi.selectedClass;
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
const NO_SCROLL = Object.freeze({ preventScroll: true });
const LayerActions = Object.freeze({
    showTarget: showArtTarget,
    addLayer,
    pickPreview: pickArtPreview,
    renderArtTab: RenderArtTab,
    layerListClick: onLayerListClick,
    startLayerEdit,
    layerInput: onLayerInput,
    finishLayerEdit,
    save: saveLayers,
    download: downloadLayers,
});

// Typing and slider drags in a layer record one undo step per focus.
let layerEditHistoryPushed = false;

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

export function CreateSharedCardArtRule({ target, id, label })
{
    if (state.artTarget === GalleryKind.Items)
    {
        return;
    }
    const layers = state.artLayers.layers;
    const rule = {
        ...newLayer(layers),
        ...CurrentCardRuleScope(),
        target,
        name: label,
        enabled: false,
    };
    if (target === ruleUi.trimTarget)
    {
        delete rule.assetId;
        rule.trimId = id;
    }
    else
    {
        rule.assetId = id;
    }
    PushHistory();
    layers.push(rule);
    SetActiveArtLayerIdx(layers.length - 1);
    SaveDraft();
    RenderArtTab();
    const row = document.querySelectorAll(LIST_LAYER_CARDS_SELECTOR)[layers.length - 1];
    row?.querySelector(ruleUi.selectors.name)?.focus({ preventScroll: true });
    return rule;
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
function showArtTarget(event)
{
    const button = event.currentTarget;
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
}

function pickArtPreview(event)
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

function startLayerEdit()
{
    layerEditHistoryPushed = false;
}

function finishLayerEdit(event)
{
    layerEditHistoryPushed = false;
    const { lField, lIdx } = event.target.dataset;
    if (!itemsTarget() && (lField === ruleField.target || lField === ruleField.matchKind))
    {
        const rule = state.artLayers.layers[Number(lIdx)];
        RenderArtTab();
        const output = rule.target === ruleUi.trimTarget ? ruleField.trimId : ruleField.assetId;
        const matching = lField === ruleField.matchKind && rule.matchKind !== ruleUi.allCards;
        const next = matching ? ruleField.matchValue : output;
        const row = document.querySelectorAll(LIST_LAYER_CARDS_SELECTOR)[Number(lIdx)];
        const field = [...row.querySelectorAll(ruleUi.selectors.field)]
            .find(control => control.dataset.lField === next);
        field?.parentElement.querySelector(ruleUi.selectors.choice)?.focus(NO_SCROLL);
    }
    if (itemsTarget())
    {
        RenderItemsGrid();
    }
    else
    {
        RenderCardsGrid();
    }
}

async function postLayers(target, layers)
{
    const response = await fetch(target.saveEndpoint, {
        method: POST_METHOD,
        headers: {
            [CONTENT_TYPE_HEADER]: JSON_TYPE,
        },
        body: JSON.stringify({ [target.bodyField]: layers, revision: StudioUi.studioSaveUi.revision() }),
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
        const submitted = Clone(state[fields.layers]);
        const data = await postLayers(target, submitted);
        state[fields.repo] = submitted;
        if (data.studioSnapshot)
        {
            StudioUi.studioSaveUi.acceptArtLayerSnapshot(data.studioSnapshot);
        }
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
    const ids = {
        field: FieldId,
        artTab: {
            preview: ART_PREVIEW_SELECT_ID,
        },
    };
    BindControls(
        layerTable.bindings,
        LayerActions,
        { ids },
    );
}
