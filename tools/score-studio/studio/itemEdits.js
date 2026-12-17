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
import { TextGroup } from './kit/text.js';
import { GEAR_TYPES } from '../../../src/content/gearTypes.js';
import { ById, MaybeById } from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';
import { EntityEditor } from './kit/entityEditor.js';
import { StudioSettings } from './kit/studioConfig.js';

const FieldId = Object.freeze(itemTable.fieldIds);
const QUICK_TRAIT_SELECTOR = itemTable.quickTraitSelector;
const PREVIEW_LEVEL = itemTable.previewLevel;
const MOD_SEPARATOR = itemTable.modSeparator;
const FIRST_PART = itemTable.firstPart;
const AMOUNT_PART = itemTable.amountPart;
const NO_AMOUNT = itemTable.noAmount;
const FIELD_SEPARATOR = itemTable.fieldSeparator;
const ItemKind = Object.freeze(itemTable.itemKinds);
const itemText = TextGroup(itemTable.textGroup);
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

function itemOverridesMap(create)
{
    if (create)
    {
        state.scoring.overrides ||= {};
    }
    return state.scoring.overrides;
}

/** Item gallery editor extending EntityEditor with item grid, inspector and weight refresh. */
export class ItemEditor extends EntityEditor
{
    constructor()
    {
        super({
            list: () => state.items,
            keyField: itemTable.keyField,
            selectedKey: () => state.selectedItemKey,
            pushHistory: PushHistory,
            saveDraft: SaveDraft,
            overrideRules: () => StudioSettings.overrides.item,
            overridesMap: itemOverridesMap,
            defaultAutoName: false,
            overrideAutoName: false,
            overrideThroughEdit: false,
        });
    }

    afterEdit(item)
    {
        item._edited = true;
    }

    renderAfterEdit()
    {
        RenderItemsGrid();
        RenderItemInspector();
    }

    renderAfterOverride()
    {
        RenderItemsGrid();
        RenderItemInspector();
        RenderWeights();
    }
}

export const itemEditor = new ItemEditor();

function selectedItem()
{
    return itemEditor.Selected();
}

// One Undo step for an edit `canEdit` allows on the selected item.
function editSelectedItem(canEdit, mutate)
{
    itemEditor.Edit(mutate, { canEdit });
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
    renameEveryItem(applyConventionName, () => itemText.namesApplied({
        count: state.items.length,
    }));
}

function restoreItemNames()
{
    renameEveryItem(restoreShippedName, () => itemText.namesRestored());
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
export const ItemFieldEdits = Object.freeze({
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
    const selector = ById(FieldId.traitSelector).value || itemTable.defaultTraitSelector;
    const field = ById(FieldId.traitField).value;
    const amount = SafeNum(ById(FieldId.traitAmount).value, fallbacks.traitAmount);
    if (!field)
    {
        return;
    }
    editSelectedItem(
        item => item.kind !== ItemKind.relic,
        item =>
        {
            const mod = formatModString(`${selector}${FIELD_SEPARATOR}${field}`, amount);
            addOrRaiseMod(item, mod);
        },
    );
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
    editSelectedItem(
        item => Boolean(String(item?.mods?.[index] || '').split(MOD_SEPARATOR)[FIRST_PART]),
        item =>
        {
            const [key] = String(item.mods[index]).split(MOD_SEPARATOR);
            item.mods[index] = formatModString(key, SafeNum(amount, fallbacks.traitAmount));
        },
    );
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

/** Fixes the selected item's rank or CP with the override, or clears it with null. */
export function SetItemOverride(override)
{
    itemEditor.ApplyOverride(override);
}

function updateItemOverride()
{
    const override = ById(FieldId.overrideEnabled).checked
        ? itemEditor.ReadOverride({
            rank: ById(FieldId.overrideRank).value,
            cp: ById(FieldId.overrideCp).value,
        })
        : null;
    SetItemOverride(override);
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
