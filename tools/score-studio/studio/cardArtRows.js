import { DesignReplacementId } from './designDrag.js';
import { CARD_ART_DECORATION_LAYER } from '../../../src/ui/cardArtStack.js';
import { Toast } from './toast.js';
import { DesignTransformControls, WireDesignCanvas } from './designCanvas.js';
import { LayerStackSelection, LayerStackToolbar } from './designLayerStack.js';
import canvasConfig from './designCanvas.json' with { type: 'json' };
// The Art layers section in a card's Properties and the Change art entry points on its preview.
// Choices are stored on the card (def.art.layers) and change only that card.
import {
    CardArtOptionGroups,
    FillCardArtOptions,
} from './cardArtLibraryOptions.js';
import { CardArtCutout, CardArtPreset, StatusTreatmentAssets } from '../../../src/ui/cardStatusSymbols.js';
import rowConfig from './cardArtRows.json' with { type: 'json' };
import { balance } from '../../../src/content/balance.js';
import { layeredCardArtCatalog } from '../../../src/content/layeredCardArt.generated.js';
import { CardArtAssetKind, CardArtAssetsOfKind } from '../../../src/content/cardArtAssets.js';
import { CardArtSpriteInventory, proceduralDefinitionArt } from '../../../src/ui/cardArtComposition.js';
import {
    CanHideCardArtLayer,
    LayerStackOrder,
} from '../../../src/ui/cardArtOverrides.js';
import { cardCutoutUrl } from '../../../src/ui/layeredCardArt.js';
import { studioRegistries } from './studioCore.js';
import {
    MutateSelectedCard,
    SelectedCardDef,
} from './cardEdit.js';
import { StudioText } from '../studioText.js';
import { SearchableChoice } from './kit/searchableChoice.js';
import { EditableCardSprites } from '../../../src/ui/cardArtOverrides.js';
import { MoveInStack, PinnedStack } from '../../../src/ui/cardDesignGeometry.js';
import { AddLayer, IsLayerLocked, LayerSelection, RemoveLayers } from './designLayerState.js';
import { SetCustomizationView } from './views.js';
import { SelectDesignScope } from './designScopes.js';
import {
    DomEvent,
    KeyName,
    MaybeById,
} from './kit/dom.js';

const Id = rowConfig.ids;
const Cls = rowConfig.classes;
const Sel = rowConfig.selectors;
const LAYER_KEY = rowConfig.dataKeys.layer;
const BACKGROUND_LAYER = balance.cardArt.fixedLayer;
const CONTEXT_MENU_EVENT = 'contextmenu';
const DragEvent = Object.freeze({
    start: 'dragstart',
    over: 'dragover',
    drop: 'drop',
    end: 'dragend',
});
const Tag = rowConfig.tags;
const Text = rowConfig.strings;
const GRIP_GLYPH = '⠿';
const STEP_UP = -1;
const STEP_DOWN = 1;
const EDIT_OPTIONS = Object.freeze({
    autoName: false,
    autoText: false,
});
const MOVE_STEP = Object.freeze({
    [KeyName.ArrowUp]: STEP_UP,
    [KeyName.ArrowDown]: STEP_DOWN,
});

let draggedLayer = null;

function defaultSprites(def)
{
    const art = proceduralDefinitionArt(
        {
            ...def,
            art: undefined,
        },
        { registries: studioRegistries },
    );
    if (!art?.componentArt?.sprites && !art?.globalLayers?.length)
    {
        return null;
    }
    const sprites = CardArtSpriteInventory(art.componentArt, art.globalLayers, art.layers);
    return EditableCardSprites(sprites, def.art?.layers?.added, studioRegistries);
}

function ownLayers(def)
{
    return def.art?.layers || {};
}

// Top of the stack first, as the rows read; the background is fixed at the bottom.
function rowLayerIds(def, sprites)
{
    const stack = LayerStackOrder(sprites, ownLayers(def).order);
    const ids = PinnedStack([...stack].reverse(), def.art?.layers?.locked);
    return sprites.some((sprite) => sprite.id === BACKGROUND_LAYER)
        ? [
            ...ids,
            BACKGROUND_LAYER,
        ]
        : ids;
}

function isEmptyValue(value)
{
    return Array.isArray(value)
        ? value.length === 0
        : Object.keys(value).length === 0;
}

// Empty choices are removed so a card with the defaults stores no art at all.
function tidyArt(def)
{
    const layers = def.art?.layers;
    for (const key of Object.keys(layers || {}))
    {
        if (isEmptyValue(layers[key]))
        {
            delete layers[key];
        }
    }
    if (layers && isEmptyValue(layers))
    {
        delete def.art.layers;
    }
    if (def.art && isEmptyValue(def.art))
    {
        delete def.art;
    }
}

function editLayers(edit)
{
    MutateSelectedCard((def) =>
    {
        def.art ||= {};
        def.art.layers ||= {};
        edit(def.art.layers);
        tidyArt(def);
    }, EDIT_OPTIONS);
}

export function ApplyDesignComponent(assetId, layerId)
{
    if (layerId === CARD_ART_DECORATION_LAYER || IsLayerLocked(SelectedCardDef()?.art?.layers, layerId))
    {
        return;
    }
    editLayers((layers) =>
    {
        layers.assets ||= {};
        if (assetId)
        {
            layers.assets[layerId] = assetId;
        }
        else
        {
            delete layers.assets[layerId];
        }
    });
}

function setVisible(layerId, visible)
{
    if (IsLayerLocked(SelectedCardDef()?.art?.layers, layerId))
    {
        return;
    }
    editLayers((layers) =>
    {
        const hidden = new Set(layers.hidden || []);
        if (visible)
        {
            hidden.delete(layerId);
        }
        else
        {
            hidden.add(layerId);
        }
        layers.hidden = [...hidden];
    });
}

function setOrder(order)
{
    editLayers((layers) =>
    {
        layers.order = order;
    });
}

function resetLayers()
{
    MutateSelectedCard((def) =>
    {
        if (def.art)
        {
            delete def.art.layers;
        }
        tidyArt(def);
    }, EDIT_OPTIONS);
}

function currentOrder()
{
    const def = SelectedCardDef();
    const sprites = def && defaultSprites(def);
    return sprites
        ? LayerStackOrder(
            sprites,
            ownLayers(def).order,
        )
        : null;
}

function focusGrip(layerId)
{
    const rowSelector = Text.layerAttribute + layerId + Text.attributeEnd;
    const row = MaybeById(Id.list)?.querySelector(rowSelector);
    row?.querySelector(Sel.grip)?.focus();
}

// A step of -1 raises the layer one place in the bottom-to-top order.
function moveLayer(layerId, step)
{
    const def = SelectedCardDef();
    const order = currentOrder()?.reverse() || [];
    const free = order.filter(id => !IsLayerLocked(def?.art?.layers, id));
    const picked = LayerSelection(def).ids;
    const group = picked.includes(layerId) ? free.filter(id => picked.includes(id)) : [layerId];
    const lead = step < 0 ? group[0] : group.at(-1);
    const target = free[free.indexOf(lead) + step];
    if (!free.includes(layerId) || !target)
    {
        return;
    }
    setOrder(MoveInStack(order, group, target, def.art?.layers?.locked).reverse());
    focusGrip(layerId);
}

function dropLayer(draggedId, targetId)
{
    const order = currentOrder();
    if (!order || draggedId === targetId || !order.includes(targetId))
    {
        return;
    }
    const def = SelectedCardDef();
    if (IsLayerLocked(def.art?.layers, draggedId) || IsLayerLocked(def.art?.layers, targetId))
    {
        return;
    }
    const picked = LayerSelection(def).ids;
    const group = picked.includes(draggedId) ? picked : [draggedId];
    setOrder(MoveInStack(order.reverse(), group, targetId, def.art?.layers?.locked).reverse());
}

function proceduralRule(layerId)
{
    return (rowConfig.proceduralLabelRules || []).find((entry) =>
    {
        const hasPrefix = !entry.prefix || layerId.startsWith(entry.prefix);
        const hasSuffix = !entry.suffix || layerId.endsWith(entry.suffix);
        return hasPrefix && hasSuffix;
    }) || null;
}

// A configured layer has its own words; a procedural sprite uses its studioText map or sprite label.
function layerLabel(layerId, sprite = null)
{
    if (layerId === CARD_ART_DECORATION_LAYER)
    {
        return rowConfig.decorationLabel;
    }
    if (Object.hasOwn(balance.cardArt.layers, layerId))
    {
        return StudioText(rowConfig.text.layerName + layerId);
    }
    const key = proceduralRule(layerId)?.textKey;
    return key
        ? StudioText(key)
        : sprite?.label || layerId;
}

function assetSelect(layerId, sprite, effectiveAsset, ownAsset)
{
    const select = document.createElement(Tag.select);
    select.className = Cls.asset;
    select.setAttribute(Text.ariaLabel, layerLabel(layerId, sprite));
    const config = studioRegistries.balance.cardArt;
    const background = layerId === BACKGROUND_LAYER;
    const kind = balance.cardArt.layers[layerId]?.assetKind
        ?? proceduralRule(layerId)?.assetKind
        ?? CardArtAssetKind(effectiveAsset);
    const cutoutIds = new Set([
        ...CardArtAssetsOfKind(kind),
        ...(!background ? Object.keys(StatusTreatmentAssets) : []),
        effectiveAsset,
    ]);
    const groups = CardArtOptionGroups(config, {
        cutoutIds,
        selected: ownAsset,
        presets: !background,
    });
    FillCardArtOptions(select, groups, ownAsset, StudioText(rowConfig.text.defaultOption));
    select.addEventListener(DomEvent.Change, () => ApplyDesignComponent(select.value, layerId));
    return SearchableChoice(select, {
        termsFor: id => config.artLibrary?.[id]?.tags,
        focusKey: layerId,
    });
}

// A catalog asset's path, else the procedural sprite's own path when it is the shown asset.
function thumbnailPath(assetId, sprite)
{
    const config = studioRegistries.balance.cardArt;
    const preset = CardArtPreset(config, assetId);
    const id = preset?.focal?.assetId ?? assetId;
    const asset = CardArtCutout(config, id) || layeredCardArtCatalog.assets[id];
    if (asset)
    {
        return asset.path;
    }
    return assetId === sprite?.assetId
        ? sprite?.path
        : null;
}

function thumbnail(assetId, sprite)
{
    const image = document.createElement(Tag.image);
    image.className = Cls.thumb;
    image.alt = rowConfig.noText;
    const path = thumbnailPath(assetId, sprite);
    if (path)
    {
        image.src = cardCutoutUrl(path);
    }
    return image;
}

function visibilityToggle(layerId, shown)
{
    const box = document.createElement(Tag.input);
    box.type = Tag.checkbox;
    box.className = Cls.visible;
    box.checked = shown;
    const locked = !CanHideCardArtLayer(layerId, studioRegistries);
    box.disabled = locked;
    box.title = StudioText(locked
        ? rowConfig.text.lockedTip
        : rowConfig.text.visibleTip);
    box.setAttribute(Text.ariaLabel, box.title);
    box.addEventListener(DomEvent.Change, () => setVisible(layerId, box.checked));
    return box;
}

function gripButton(layerId)
{
    const grip = document.createElement(Tag.button);
    grip.type = Tag.button;
    grip.className = Cls.grip;
    grip.textContent = GRIP_GLYPH;
    const fixed = layerId === BACKGROUND_LAYER;
    grip.disabled = fixed;
    grip.title = StudioText(fixed
        ? rowConfig.text.gripFixedTip
        : rowConfig.text.gripTip);
    grip.addEventListener(DomEvent.KeyDown, (event) =>
    {
        const step = MOVE_STEP[event.key];
        if (!event.altKey || step === undefined)
        {
            return;
        }
        event.preventDefault();
        moveLayer(layerId, step);
    });
    return grip;
}

function RenderInspectorRows()
{
    const def = SelectedCardDef();
    for (const list of document.querySelectorAll(Sel.allLists))
    {
        RenderDesignCardArtRows(list, def);
    }
}

function wireDrag(row, layerId)
{
    if (layerId === BACKGROUND_LAYER)
    {
        return;
    }
    row.draggable = !IsLayerLocked(SelectedCardDef()?.art?.layers, layerId);
    row.addEventListener(DragEvent.start, (event) =>
    {
        draggedLayer = layerId;
        event.dataTransfer.setData(Text.dragData, layerId);
        row.classList.add(Cls.dragging);
    });
    row.addEventListener(DragEvent.end, () => row.classList.remove(Cls.dragging));
    row.addEventListener(DragEvent.over, (event) => event.preventDefault());
    row.addEventListener(DragEvent.drop, (event) =>
    {
        event.preventDefault();
        event.stopPropagation();
        const raw = event.dataTransfer.getData(canvasConfig.mime);
        if (raw)
        {
            const assetId = DesignReplacementId(raw);
            if (assetId)
            {
                ApplyDesignComponent(assetId, layerId);
            }
            return;
        }
        dropLayer(draggedLayer, layerId);
    });
}

function layerRow(layerId, sprite, def)
{
    const own = ownLayers(def);
    const row = document.createElement(Tag.row);
    row.className = Cls.row;
    row.dataset[LAYER_KEY] = layerId;
    const effective = own.assets?.[layerId] || sprite?.assetId;
    const label = document.createElement(Tag.label);
    label.className = Cls.label;
    label.textContent = layerLabel(layerId, sprite);
    const shown = !(own.hidden || []).includes(layerId);
    const choice = layerId === CARD_ART_DECORATION_LAYER
        ? null : assetSelect(layerId, sprite, effective, own.assets?.[layerId]);
    row.append(...[
        gripButton(layerId),
        thumbnail(effective, sprite),
        label,
        choice,
        visibilityToggle(layerId, shown),
    ].filter(Boolean));
    if (layerId !== BACKGROUND_LAYER)
    {
        LayerStackSelection(row, def, layerId, rowLayerIds(def, defaultSprites(def)),
            editLayers, () => RenderInspectorRows());
    }
    wireDrag(row, layerId);
    return row;
}

function emptyNote()
{
    const note = document.createElement(Tag.note);
    note.className = Cls.empty;
    note.textContent = StudioText(rowConfig.text.empty);
    return note;
}

/** Redraws the Art layers rows for the open card; called by the inspector. */
export function RenderCardArtRows(def)
{
    const list = MaybeById(Id.list);
    if (!list)
    {
        return;
    }
    RenderDesignCardArtRows(list, def);
}

export function RenderDesignCardArtRows(list, def)
{
    list.replaceChildren();
    const sprites = defaultSprites(def);
    if (!sprites)
    {
        list.append(emptyNote());
        return;
    }
    const ids = rowLayerIds(def, sprites);
    list.append(LayerStackToolbar(def, ids.filter(id => id !== BACKGROUND_LAYER),
        moveLayer, () => RenderDesignCardArtRows(list, def), removeSelectedLayers));
    for (const layerId of ids)
    {
        const sprite = sprites.find((candidate) => candidate.id === layerId);
        list.append(layerRow(layerId, sprite, def));
    }
    list.append(DesignTransformControls(def));
}

/** Layer slots that accept a library composition on the chosen card. */
export function DesignComponentSlots(def)
{
    const sprites = defaultSprites(def) || [];
    return rowLayerIds(def, sprites).filter(id => id !== BACKGROUND_LAYER
        && !IsLayerLocked(def.art?.layers, id)).map(id =>
    {
        const sprite = sprites.find(candidate => candidate.id === id);
        return { id, label: layerLabel(id, sprite) };
    });
}

export function DesignSprites(def)
{
    return defaultSprites(def) || [];
}

export function AddDesignLayer(asset, offset)
{
    const def = SelectedCardDef();
    const order = currentOrder();
    if (!def || !order)
    {
        return null;
    }
    let id;
    editLayers(layers =>
    {
        id = AddLayer(layers, order.reverse(), asset, studioRegistries.balance.cardArt, offset);
        if (id)
        {
            Object.assign(LayerSelection(def), { ids: [id], active: id, region: canvasConfig.tokens.layer });
        }
    });
    return id;
}

function removeSelectedLayers()
{
    const def = SelectedCardDef();
    const topFirst = currentOrder()?.reverse() || [];
    const selected = LayerSelection(def).ids;
    const probe = structuredClone(ownLayers(def));
    if (!RemoveLayers(probe, topFirst, selected))
    {
        Toast(canvasConfig.removeBlocked, canvasConfig.outcomes.error);
        return;
    }
    editLayers(layers => RemoveLayers(layers, topFirst, selected));
    Object.assign(LayerSelection(def), { ids: [], active: null });
    RenderInspectorRows();
}

export function MoveDesignLayer(id, direction)
{
    moveLayer(id, direction);
}

/** Opens Design for the active card, including the editor panel on narrow screens. */
export function OpenCardArtPicker()
{
    SelectDesignScope(Text.cardScope);
    SetCustomizationView(Text.designView);
    document.querySelector(Sel.designSearch)?.focus({ preventScroll: true });
}

function closeMenu()
{
    MaybeById(Id.menu)?.remove();
}

function showMenu(event)
{
    event.preventDefault();
    closeMenu();
    const menu = document.createElement(Tag.row);
    menu.id = Id.menu;
    menu.className = Cls.menu;
    menu.style.left = event.clientX + Text.pixel;
    menu.style.top = event.clientY + Text.pixel;
    const item = document.createElement(Tag.button);
    item.type = Tag.button;
    item.className = Cls.menuItem;
    item.textContent = StudioText(Text.changeArtText);
    item.addEventListener(DomEvent.Click, () =>
    {
        closeMenu();
        OpenCardArtPicker();
    });
    menu.append(item);
    document.body.append(menu);
}

function onDocumentClick(event)
{
    const target = event.target;
    if (target.closest?.(Text.idPrefix + Id.changeArt))
    {
        OpenCardArtPicker();
    }
    if (target.closest?.(Text.idPrefix + Id.reset))
    {
        resetLayers();
    }
    if (!target.closest?.(Text.idPrefix + Id.menu))
    {
        closeMenu();
    }
}

/** Wires Change art, its right-click menu and Reset to default layers. */
export function Wire()
{
    WireDesignCanvas(AddDesignLayer);
    document.addEventListener(DomEvent.Click, onDocumentClick);
    document.addEventListener(CONTEXT_MENU_EVENT, (event) =>
    {
        if (event.target.closest?.(Text.idPrefix + Id.preview))
        {
            showMenu(event);
        }
    });
    document.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Escape)
        {
            closeMenu();
        }
    });
}
