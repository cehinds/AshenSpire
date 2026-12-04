// The Art layers section in a card's Properties and the Change art entry points on its preview.
// Choices are stored on the card (def.art.layers) and change only that card.
import rowConfig from './cardArtRows.json' with { type: 'json' };
import { balance } from '../../../src/content/balance.js';
import { layeredCardArtCatalog } from '../../../src/content/layeredCardArt.generated.js';
import { CardArtAssetKind, CardArtAssetsOfKind } from '../../../src/content/cardArtAssets.js';
import { proceduralDefinitionArt } from '../../../src/ui/cardArtComposition.js';
import {
    CanHideCardArtLayer,
    LayerStackOrder,
} from '../../../src/ui/cardArtOverrides.js';
import { cardCutoutUrl } from '../../../src/ui/layeredCardArt.js';
import { Capitalise, studioRegistries } from './studioCore.js';
import {
    MutateSelectedCard,
    SelectedCardDef,
} from './cardEdit.js';
import { StudioText } from '../studioText.js';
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
    return art?.componentArt?.sprites || null;
}

function ownLayers(def)
{
    return def.art?.layers || {};
}

// Top of the stack first, as the rows read; the background is fixed at the bottom.
function rowLayerIds(def, sprites)
{
    const stack = LayerStackOrder(sprites, ownLayers(def).order);
    const ids = [...stack].reverse();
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

function setAsset(layerId, assetId)
{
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
    const order = currentOrder();
    const from = order?.indexOf(layerId);
    const to = from - step;
    if (!order || from < 0 || to < 0 || to >= order.length)
    {
        return false;
    }
    order.splice(from, 1);
    order.splice(to, 0, layerId);
    setOrder(order);
    focusGrip(layerId);
    return true;
}

function dropLayer(draggedId, targetId)
{
    const order = currentOrder();
    if (!order || draggedId === targetId || !order.includes(targetId))
    {
        return;
    }
    order.splice(order.indexOf(draggedId), 1);
    order.splice(order.indexOf(targetId) + 1, 0, draggedId);
    setOrder(order);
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
    if (Object.hasOwn(balance.cardArt.layers, layerId))
    {
        return StudioText(rowConfig.text.layerName + layerId);
    }
    const key = proceduralRule(layerId)?.textKey;
    return key
        ? StudioText(key)
        : Capitalise(sprite?.label || layerId);
}

function assetName(assetId)
{
    if (!assetId)
    {
        return rowConfig.noText;
    }
    const name = layeredCardArtCatalog.assets?.[assetId]?.name ?? assetId;
    return [assetId, name].join(Text.optionJoin);
}

function assetOption(assetId, selected)
{
    const option = document.createElement(Tag.option);
    option.value = assetId;
    option.textContent = assetName(assetId);
    option.selected = assetId === selected;
    return option;
}

// The assets a layer may show: its kind's list, and the one it shows now.
function assetIdsOf(layerId, effectiveAsset)
{
    const kind = balance.cardArt.layers[layerId]?.assetKind
        ?? proceduralRule(layerId)?.assetKind
        ?? CardArtAssetKind(effectiveAsset);
    return new Set([
        ...CardArtAssetsOfKind(kind),
        effectiveAsset,
    ]);
}

function assetSelect(layerId, sprite, effectiveAsset, ownAsset)
{
    const select = document.createElement(Tag.select);
    select.className = Cls.asset;
    select.setAttribute(Text.ariaLabel, layerLabel(layerId, sprite));
    const defaultOption = document.createElement(Tag.option);
    defaultOption.value = rowConfig.noText;
    defaultOption.textContent = StudioText(rowConfig.text.defaultOption);
    defaultOption.selected = !ownAsset;
    select.append(defaultOption);
    for (const assetId of assetIdsOf(layerId, effectiveAsset))
    {
        select.append(assetOption(assetId, ownAsset));
    }
    select.addEventListener(DomEvent.Change, () => setAsset(layerId, select.value));
    return select;
}

// A catalog asset's path, else the procedural sprite's own path when it is the shown asset.
function thumbnailPath(assetId, sprite)
{
    const asset = layeredCardArtCatalog.assets?.[assetId];
    if (asset)
    {
        return asset.path;
    }
    return assetId === sprite?.assetId
        ? sprite?.path
        : null;
}

function thumbnailUrl(assetId, sprite)
{
    const path = thumbnailPath(assetId, sprite);
    return path
        ? cardCutoutUrl(path)
        : null;
}

function thumbnail(assetId, sprite)
{
    const image = document.createElement(Tag.image);
    image.className = Cls.thumb;
    image.alt = rowConfig.noText;
    const url = thumbnailUrl(assetId, sprite);
    if (url)
    {
        image.src = url;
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

function wireDrag(row, layerId)
{
    if (layerId === BACKGROUND_LAYER)
    {
        return;
    }
    row.draggable = true;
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
        dropLayer(draggedLayer, layerId);
    });
}

function layerRow(layerId, sprite, def)
{
    const own = ownLayers(def);
    const row = document.createElement(Tag.row);
    row.className = Cls.row;
    row.dataset[LAYER_KEY] = layerId;
    const effective = own.assets?.[layerId] || sprite.assetId;
    const label = document.createElement(Tag.label);
    label.className = Cls.label;
    label.textContent = layerLabel(layerId, sprite);
    const shown = !(own.hidden || []).includes(layerId);
    row.append(
        gripButton(layerId),
        thumbnail(effective, sprite),
        label,
        assetSelect(layerId, sprite, effective, own.assets?.[layerId]),
        visibilityToggle(layerId, shown),
    );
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

function assetChoicesOf(layerId, effectiveAsset)
{
    const choices = [...assetIdsOf(layerId, effectiveAsset)].map((assetId) => (
        {
            value: assetId,
            label: assetName(assetId),
        }
    ));
    return [
        {
            value: null,
            label: StudioText(rowConfig.text.defaultOption),
        },
        ...choices,
    ];
}

function layerFacts(def, sprites, layerId)
{
    const sprite = sprites.find((candidate) => candidate.id === layerId);
    const ownAsset = ownLayers(def).assets?.[layerId] || null;
    const assetId = ownAsset || sprite?.assetId;
    return {
        id: layerId,
        label: layerLabel(layerId, sprite),
        shown: !(ownLayers(def).hidden || []).includes(layerId),
        canHide: CanHideCardArtLayer(layerId, studioRegistries),
        fixed: layerId === BACKGROUND_LAYER,
        assetId,
        assetName: assetName(assetId),
        ownAsset,
        assetChoices: assetChoicesOf(layerId, assetId),
        thumbUrl: thumbnailUrl(assetId, sprite),
    };
}

/** The card's art layers, top of the stack first, each with its asset, choices and thumbnail. */
export function ArtLayerList(def)
{
    const sprites = defaultSprites(def);
    if (!sprites)
    {
        return [];
    }
    return rowLayerIds(def, sprites).map((layerId) => layerFacts(def, sprites, layerId));
}

/** True when the card holds its own art layer choices (so Reset has something to drop). */
export function ArtLayersCustomised(def)
{
    return Boolean(def.art?.layers);
}

/** Shows or hides one art layer of the selected card, as one undoable edit. */
export function SetArtLayerShown(layerId, shown)
{
    setVisible(layerId, shown);
}

/** Picks the asset a layer shows on the selected card; null returns it to the default. */
export function SetArtLayerAsset(layerId, assetId)
{
    setAsset(layerId, assetId);
}

/** Sets the stack order from the layer ids, top first; the fixed background stays out. */
export function SetArtLayerOrder(topFirstIds)
{
    setOrder([...topFirstIds].reverse());
}

/** Raises (step -1) or lowers (step 1) one layer by one place; false when it cannot move. */
export function StepArtLayer(layerId, step)
{
    return moveLayer(layerId, step);
}

/** Drops the selected card's own art layer choices. */
export function ResetArtLayers()
{
    resetLayers();
}

/** Redraws the Art layers rows for the open card; called by the inspector. */
export function RenderCardArtRows(def)
{
    const list = MaybeById(Id.list);
    if (!list)
    {
        return;
    }
    list.replaceChildren();
    const sprites = defaultSprites(def);
    if (!sprites)
    {
        list.append(emptyNote());
        return;
    }
    for (const layerId of rowLayerIds(def, sprites))
    {
        const sprite = sprites.find((candidate) => candidate.id === layerId);
        list.append(layerRow(layerId, sprite, def));
    }
}

/** Opens the Art layers section and puts the cursor on its first asset list. */
export function OpenCardArtPicker()
{
    const section = MaybeById(Id.section);
    if (!section)
    {
        return;
    }
    section.open = true;
    section.scrollIntoView({ block: Text.nearest });
    section.querySelector(Sel.assetSelect)?.focus();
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
