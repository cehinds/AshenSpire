// The Items gallery's filters dialog and the item inspector's edits: names, rarity, type, poise,
// range, traits and the scoring override. Wire() adds their listeners.
import itemTable from './itemEdits.json' with { type: 'json' };
import { state } from './studioState.js';
import { SafeNum } from './studioCore.js';
import { Toast } from './toast.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { RenderItemCardPreview, RenderItemsGrid } from './itemsGallery.js';
import { RenderItemInspector } from './itemInspector.js';
import { RenderArtTab } from './artTab.js';
import { RenderWeights } from './weightsPanel.js';
import {
    GalleryFilters,
    UpdateItemFilterCount,
} from './filterPanel.js';
import { FILTER_ALL } from './galleryView.js';
import { GallerySearchId } from './cardGallery.js';
import {
    formatModString,
    scoreItemEntry,
} from '../itemStudio.js';
import { GalleryKind } from '../workingContext.js';
import { StudioText } from '../studioText.js';
import { GEAR_TYPES } from '../../../src/content/gearTypes.js';
import { ById, MaybeById } from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';

const FieldId = Object.freeze(itemTable.fieldIds);
const QUICK_TRAIT_SELECTOR = '[data-item-quick-trait]';
const PREVIEW_LEVEL = 'inspect';
const MOD_SEPARATOR = '=';
const FIRST_PART = 0;
const AMOUNT_PART = 1;
const NO_AMOUNT = 0;
const FIELD_SEPARATOR = '.';
const ItemKind = Object.freeze({
    weapon: 'weapon',
    armour: 'armour',
    relic: 'relic',
});
const ItemText = Object.freeze({
    namesApplied: 'itemsTab.itemEdits.namesApplied',
    namesRestored: 'itemsTab.itemEdits.namesRestored',
});
const fallbacks = itemTable.fallbacks;
const itemFilters = GalleryFilters[GalleryKind.Items];
const ItemActions = Object.freeze({
    openFilters: openItemFilters,
    resetFilters: resetItemFilters,
    refreshFilters: refreshItemFilters,
    renameAll: renameAllItems,
    restoreNames: restoreItemNames,
    autoName: AutoNameSelectedItem,
    typeName: typeItemName,
    editField,
    addTrait,
    quickTrait: addQuickTrait,
    removeTrait,
    changeTraitAmount,
    updateOverride: updateItemOverride,
});

function selectedItem()
{
    return state.items.find(item => item.key === state.selectedItemKey) || null;
}

function finishItemEdit(item)
{
    item._edited = true;
    RenderItemsGrid();
    RenderItemInspector();
    SaveDraft({ autoName: false });
}

// One Undo step for an edit `canEdit` allows on the selected item.
function editSelectedItem(canEdit, mutate)
{
    const item = selectedItem();
    if (!item || !canEdit(item))
    {
        return;
    }
    PushHistory();
    mutate(item);
    finishItemEdit(item);
}

/** Sets one item field (rarity, type, poiseDamage, range or poise) on the selected item. */
export function SetItemField(fieldName, value)
{
    const { canEdit, apply } = ItemFieldEdits[fieldName];
    editSelectedItem(canEdit, item => apply(item, value));
}

function editField(event, fieldName)
{
    SetItemField(fieldName, event.target.value);
}

function isKind(kind)
{
    return item => item.kind === kind;
}

function anyItem()
{
    return true;
}

function resetItemFilters()
{
    for (const id of itemFilters.selectIds)
    {
        ById(id).value = FILTER_ALL;
    }
    ById(itemFilters.sortId).value = itemFilters.defaultSort;
    UpdateItemFilterCount();
    RenderItemsGrid();
}

function openItemFilters()
{
    ById(itemFilters.dialogId).showModal();
}

function refreshItemFilters()
{
    UpdateItemFilterCount();
    RenderItemsGrid();
}

// Renames every item at once, one Undo step, and redraws everything that shows item names.
function renameEveryItem(nameFor, message)
{
    PushHistory();
    for (const item of state.items)
    {
        nameFor(item);
    }
    RenderItemsGrid();
    RenderItemInspector();
    RenderArtTab();
    SaveDraft({ autoName: false });
    Toast(message());
}

function conventionName(item)
{
    const entry = scoreItemEntry(
        item,
        state.scoring,
        state.itemRules,
    );
    return entry.convention.name;
}

function applyConventionName(item)
{
    const next = conventionName(item);
    if (item.name !== next)
    {
        item.name = next;
        item._edited = true;
    }
}

function restoreShippedName(item)
{
    const original = state.defaultItemNames[item.key];
    if (original)
    {
        item.name = original;
        item._edited = false;
    }
}

function renameAllItems()
{
    renameEveryItem(applyConventionName, () => StudioText(ItemText.namesApplied, {
        count: state.items.length,
    }));
}

function restoreItemNames()
{
    renameEveryItem(restoreShippedName, () => StudioText(ItemText.namesRestored));
}

/** Names the selected item by the naming convention, as one Undo step. */
export function AutoNameSelectedItem()
{
    editSelectedItem(anyItem, item =>
    {
        item.name = conventionName(item);
    });
}

/** Renames the selected item to the typed name, as one Undo step. */
export function RenameSelectedItem(name)
{
    editSelectedItem(anyItem, item =>
    {
        item.name = name;
    });
}

function typeItemName(event)
{
    const item = selectedItem();
    if (!item)
    {
        return;
    }
    item.name = event.target.value;
    item._edited = true;
    RenderItemsGrid();
    RenderItemCardPreview(
        item,
        MaybeById(FieldId.previewHost),
        PREVIEW_LEVEL,
    );
    SaveDraft({ autoName: false });
}

function setItemType(item, value)
{
    if (item.kind === ItemKind.weapon)
    {
        item.gearType = value;
        const row = GEAR_TYPES.weaponTypes?.[item.gearType];
        if (Number.isFinite(row?.poiseDamage))
        {
            item.poiseDamage = row.poiseDamage;
        }
    }
    else if (item.kind === ItemKind.armour)
    {
        item.gearGroup = value;
    }
}

function wholeNonNegative(value, fallback)
{
    return Math.max(0, Math.round(SafeNum(value, fallback)));
}

// Item fields edited on change, each allowed only for the item kinds that have it.
const ItemFieldEdits = Object.freeze({
    rarity: {
        canEdit: anyItem,
        apply: (item, value) =>
        {
            item.rarity = value;
        },
    },
    type: {
        canEdit: anyItem,
        apply: setItemType,
    },
    poiseDamage: {
        canEdit: isKind(ItemKind.weapon),
        apply: (item, value) =>
        {
            item.poiseDamage = wholeNonNegative(value, fallbacks.poiseDamage);
        },
    },
    range: {
        canEdit: isKind(ItemKind.weapon),
        apply: (item, value) =>
        {
            item.range = value;
        },
    },
    poise: {
        canEdit: isKind(ItemKind.armour),
        apply: (item, value) =>
        {
            item.poise = wholeNonNegative(value, fallbacks.poise);
        },
    },
});

function addTrait()
{
    const item = selectedItem();
    if (!item || item.kind === ItemKind.relic)
    {
        return;
    }
    const selector = ById(FieldId.traitSelector).value || itemTable.defaultTraitSelector;
    const field = ById(FieldId.traitField).value;
    const amount = SafeNum(ById(FieldId.traitAmount).value, fallbacks.traitAmount);
    if (!field)
    {
        return;
    }
    PushHistory();
    addOrRaiseMod(item, formatModString(`${selector}${FIELD_SEPARATOR}${field}`, amount));
    finishItemEdit(item);
}

function modKey(mod)
{
    return String(mod).split(MOD_SEPARATOR)[FIRST_PART];
}

function modAmount(mod, fallback)
{
    return SafeNum(String(mod).split(MOD_SEPARATOR)[AMOUNT_PART], fallback);
}

function addOrRaiseMod(item, mod)
{
    const mods = (item.mods ||= []);
    const at = mods.findIndex(own => modKey(own) === modKey(mod));
    if (at < 0)
    {
        mods.push(mod);
        return;
    }
    const total = modAmount(mods[at], NO_AMOUNT) + modAmount(mod, fallbacks.traitAmount);
    mods[at] = formatModString(modKey(mod), total);
}

/** Sets the amount of the selected item's trait at the index, as one Undo step. */
export function SetItemTraitAmount(index, amount)
{
    const item = selectedItem();
    const [key] = String(item?.mods?.[index] || '').split(MOD_SEPARATOR);
    if (!key)
    {
        return;
    }
    PushHistory();
    item.mods[index] = formatModString(key, SafeNum(amount, fallbacks.traitAmount));
    finishItemEdit(item);
}

function changeTraitAmount(event)
{
    const modIndex = event.target.dataset.itemModIdx;
    if (modIndex !== undefined)
    {
        SetItemTraitAmount(Number(modIndex), event.target.value);
    }
}

/**
 * Adds a trait (a mod string such as "weapon.damage=2") to the selected item, never a relic. A
 * trait the item already has gets the amount added to its own, so it stays one row.
 */
export function AddItemTrait(mod)
{
    editSelectedItem(item => mod && item.kind !== ItemKind.relic, item =>
    {
        addOrRaiseMod(item, mod);
    });
}

function addQuickTrait(event)
{
    AddItemTrait(event.target.closest(QUICK_TRAIT_SELECTOR)?.dataset.itemQuickTrait);
}

/** Removes the selected item's trait at the index, as one Undo step. */
export function RemoveItemTrait(index)
{
    editSelectedItem(() => index !== undefined, item =>
    {
        item.mods.splice(Number(index), 1);
    });
}

function removeTrait(event)
{
    RemoveItemTrait(event.target.dataset.itemModDel);
}

function readItemOverride()
{
    const override = {};
    const rank = ById(FieldId.overrideRank).value;
    const cp = ById(FieldId.overrideCp).value;
    if (rank !== '')
    {
        override.rank = Math.max(0, Math.round(Number(rank)));
    }
    if (cp !== '')
    {
        override.cp = Math.round(Number(cp));
    }
    return override;
}

/** Fixes the selected item's rank or CP with the override, or clears it with null. */
export function SetItemOverride(override)
{
    const item = selectedItem();
    if (!item)
    {
        return;
    }
    PushHistory();
    state.scoring.overrides ||= {};
    if (!override)
    {
        delete state.scoring.overrides[item.key];
    }
    else
    {
        state.scoring.overrides[item.key] = override;
    }
    RenderItemsGrid();
    RenderItemInspector();
    RenderWeights();
    SaveDraft({ autoName: false });
}

function updateItemOverride()
{
    SetItemOverride(ById(FieldId.overrideEnabled).checked
        ? readItemOverride()
        : null);
}

/** The Items filters dialog and search, then every item inspector edit, in the page's order. */
export function Wire()
{
    const ids = {
        field: FieldId,
        filters: itemFilters,
        gallerySearch: GallerySearchId,
    };
    BindControls(
        itemTable.bindings,
        ItemActions,
        { ids },
    );
}
