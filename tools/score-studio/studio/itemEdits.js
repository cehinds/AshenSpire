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

const FieldId = Object.freeze({
    renameAll: 'btn-rename-all-items',
    restoreNames: 'btn-restore-item-names',
    autoName: 'btn-item-autoname',
    name: 'item-edit-name',
    previewHost: 'item-preview-host',
    rarity: 'item-edit-rarity',
    type: 'item-edit-type',
    poiseDamage: 'item-edit-poise-dmg',
    range: 'item-edit-range',
    poise: 'item-edit-poise',
    addTrait: 'btn-item-add-trait',
    traitSelector: 'item-trait-selector',
    traitField: 'item-trait-field',
    traitAmount: 'item-trait-amount',
    quickTraits: 'item-quick-traits',
    activeTraits: 'item-active-traits',
    overrideEnabled: 'item-override-enabled',
    overrideRank: 'item-override-rank',
    overrideCp: 'item-override-cp',
});
const QUICK_TRAIT_SELECTOR = '[data-item-quick-trait]';
const PREVIEW_LEVEL = 'inspect';
const MOD_SEPARATOR = '=';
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
const CLICK_EVENT = 'click';
const CHANGE_EVENT = 'change';
const INPUT_EVENT = 'input';
const fallbacks = itemTable.fallbacks;
const itemFilters = GalleryFilters[GalleryKind.Items];

function element(id)
{
    return document.getElementById(id);
}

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

function onItemChange({
    id,
    canEdit,
    apply,
})
{
    element(id)?.addEventListener(CHANGE_EVENT, event =>
    {
        editSelectedItem(canEdit, item => apply(item, event.target.value));
    });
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
        element(id).value = FILTER_ALL;
    }
    element(itemFilters.sortId).value = itemFilters.defaultSort;
    UpdateItemFilterCount();
    RenderItemsGrid();
}

function wireFilters()
{
    element(itemFilters.buttonId).addEventListener(CLICK_EVENT, () =>
    {
        element(itemFilters.dialogId).showModal();
    });
    element(itemFilters.resetId).addEventListener(CLICK_EVENT, resetItemFilters);
    const searchId = GallerySearchId[GalleryKind.Items];
    const listeners = [
        [
            searchId,
            INPUT_EVENT,
        ],
        ...itemFilters.changeIds.map(id => [
            id,
            CHANGE_EVENT,
        ]),
    ];
    for (const [id, eventName] of listeners)
    {
        element(id)?.addEventListener(eventName, () =>
        {
            UpdateItemFilterCount();
            RenderItemsGrid();
        });
    }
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

function wireNames()
{
    element(FieldId.renameAll)?.addEventListener(CLICK_EVENT, () =>
    {
        renameEveryItem(applyConventionName, () => StudioText(ItemText.namesApplied, {
            count: state.items.length,
        }));
    });
    element(FieldId.restoreNames)?.addEventListener(CLICK_EVENT, () =>
    {
        renameEveryItem(restoreShippedName, () => StudioText(ItemText.namesRestored));
    });
    element(FieldId.autoName)?.addEventListener(CLICK_EVENT, () =>
    {
        editSelectedItem(anyItem, item =>
        {
            item.name = conventionName(item);
        });
    });
    element(FieldId.name)?.addEventListener(INPUT_EVENT, event =>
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
            element(FieldId.previewHost),
            PREVIEW_LEVEL,
        );
        SaveDraft({ autoName: false });
    });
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
const ITEM_FIELD_EDITS = Object.freeze([
    {
        id: FieldId.rarity,
        canEdit: anyItem,
        apply: (item, value) =>
        {
            item.rarity = value;
        },
    },
    {
        id: FieldId.type,
        canEdit: anyItem,
        apply: setItemType,
    },
    {
        id: FieldId.poiseDamage,
        canEdit: isKind(ItemKind.weapon),
        apply: (item, value) =>
        {
            item.poiseDamage = wholeNonNegative(value, fallbacks.poiseDamage);
        },
    },
    {
        id: FieldId.range,
        canEdit: isKind(ItemKind.weapon),
        apply: (item, value) =>
        {
            item.range = value;
        },
    },
    {
        id: FieldId.poise,
        canEdit: isKind(ItemKind.armour),
        apply: (item, value) =>
        {
            item.poise = wholeNonNegative(value, fallbacks.poise);
        },
    },
]);

function wireBasics()
{
    ITEM_FIELD_EDITS.forEach(onItemChange);
}

function addTrait()
{
    const item = selectedItem();
    if (!item || item.kind === ItemKind.relic)
    {
        return;
    }
    const selector = element(FieldId.traitSelector).value || itemTable.defaultTraitSelector;
    const field = element(FieldId.traitField).value;
    const amount = SafeNum(element(FieldId.traitAmount).value, fallbacks.traitAmount);
    if (!field)
    {
        return;
    }
    PushHistory();
    (item.mods ||= []).push(formatModString(`${selector}${FIELD_SEPARATOR}${field}`, amount));
    finishItemEdit(item);
}

function changeTraitAmount(event)
{
    const modIndex = event.target.dataset.itemModIdx;
    const item = selectedItem();
    if (modIndex === undefined || !item)
    {
        return;
    }
    const index = Number(modIndex);
    const [key] = String(item.mods[index] || '').split(MOD_SEPARATOR);
    if (!key)
    {
        return;
    }
    PushHistory();
    item.mods[index] = formatModString(key, SafeNum(event.target.value, fallbacks.traitAmount));
    finishItemEdit(item);
}

function wireTraits()
{
    element(FieldId.addTrait)?.addEventListener(CLICK_EVENT, addTrait);
    element(FieldId.quickTraits)?.addEventListener(CLICK_EVENT, event =>
    {
        const mod = event.target.closest(QUICK_TRAIT_SELECTOR)?.dataset.itemQuickTrait;
        editSelectedItem(item => mod && item.kind !== ItemKind.relic, item =>
        {
            (item.mods ||= []).push(mod);
        });
    });
    const activeTraits = element(FieldId.activeTraits);
    activeTraits?.addEventListener(CLICK_EVENT, event =>
    {
        const removeIndex = event.target.dataset.itemModDel;
        editSelectedItem(() => removeIndex !== undefined, item =>
        {
            item.mods.splice(Number(removeIndex), 1);
        });
    });
    activeTraits?.addEventListener(CHANGE_EVENT, changeTraitAmount);
}

function readItemOverride()
{
    const override = {};
    const rank = element(FieldId.overrideRank).value;
    const cp = element(FieldId.overrideCp).value;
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

function updateItemOverride()
{
    const item = selectedItem();
    if (!item)
    {
        return;
    }
    PushHistory();
    const enabled = element(FieldId.overrideEnabled).checked;
    state.scoring.overrides ||= {};
    if (!enabled)
    {
        delete state.scoring.overrides[item.key];
    }
    else
    {
        state.scoring.overrides[item.key] = readItemOverride();
    }
    RenderItemsGrid();
    RenderItemInspector();
    RenderWeights();
    SaveDraft({ autoName: false });
}

function wireOverride()
{
    for (const id of [
        FieldId.overrideEnabled,
        FieldId.overrideRank,
        FieldId.overrideCp,
    ])
    {
        element(id)?.addEventListener(CHANGE_EVENT, updateItemOverride);
    }
}

/** The Items filters dialog and search, then every item inspector edit, in the page's order. */
export function Wire()
{
    wireFilters();
    wireNames();
    wireBasics();
    wireTraits();
    wireOverride();
}
