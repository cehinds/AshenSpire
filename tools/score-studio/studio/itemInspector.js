// The item inspector: score, convention name, type controls, base and editable traits.
// It also shows the scoring override and the score breakdown for the active item.
import { GEAR_TYPES } from '../../../src/content/gearTypes.js';
import { scoring as shippedScoring } from '../../../src/content/generated/scoring.js';
import { RankName } from '../../../src/model/combatPower.js';
import {
    describeItemMod,
    ITEM_QUICK_TRAITS,
    ITEM_TRAIT_SELECTORS,
    scoreItemEntry,
    typeModsForEntry,
} from '../itemStudio.js';
import { FindGalleryEntity, GalleryKind } from '../workingContext.js';
import { state, StudioUi } from './studioState.js';
import { EscapeHtml } from './studioCore.js';
import { RenderItemCardPreview } from './itemsGallery.js';
import { StudioText } from '../studioText.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';

const RELIC = 'relic';
const WEAPON = 'weapon';
const ARMOUR = 'armour';
const INSPECT_LEVEL = 'inspect';
const HIDDEN_CLASS = 'hidden';
const ItemId = Object.freeze({
    previewHost: 'item-preview-host',
    traitSelector: 'item-trait-selector',
    traitField: 'item-trait-field',
    quickTraits: 'item-quick-traits',
    scoreRaw: 'item-score-raw',
    scoreDisc: 'item-score-disc',
    scoreCp: 'item-score-cp',
    scoreRank: 'item-score-rank',
    name: 'item-edit-name',
    conventionHint: 'item-convention-hint',
    rarity: 'item-edit-rarity',
    typeLabel: 'item-edit-type-label',
    type: 'item-edit-type',
    poiseDamage: 'item-edit-poise-dmg',
    range: 'item-edit-range',
    poise: 'item-edit-poise',
    baseList: 'item-type-base-list',
    traitEditor: 'item-trait-editor-wrap',
    activeTraits: 'item-active-traits',
    overrideEnabled: 'item-override-enabled',
    overrideFields: 'item-override-fields',
    overrideRank: 'item-override-rank',
    overrideCp: 'item-override-cp',
    scoreParts: 'item-score-parts-list',
});
const ItemClass = Object.freeze({
    quickChip: 'q-chip',
    featureChip: 'feature-chip',
    baseChip: 'item-base-chip',
    featureScore: 'feature-score',
    muted: 'studio-muted',
    title: 'fc-title',
    number: 'fc-num',
    partRow: 'score-part-row',
    removeButton: 's-btn s-btn-sm s-btn-warn',
});
const ScoreClass = Object.freeze({
    positive: 'pos',
    negative: 'neg',
    zero: 'zero',
});
const ROW_TAG = 'div';
const SPAN_TAG = 'span';
const OPTION_TAG = 'option';
const BUTTON_TAG = 'button';
const BUTTON_TYPE = 'button';
const SELECTED_ATTRIBUTE = 'selected';
const DEFAULT_RARITY = 'common';
const DEFAULT_RANGE = 'melee';
const DEFAULT_POISE_DAMAGE = 1;
const DEFAULT_ARMOUR_POISE = 0;
const NO_DISCOUNT_TEXT = '0';
// The type and group controls each item kind shows in the inspector.
const TYPE_CONTROL_IDS = Object.freeze({
    typeWrap: 'item-edit-type-wrap',
    poiseDmgWrap: 'item-edit-poise-dmg-wrap',
    rangeWrap: 'item-edit-range-wrap',
    poiseWrap: 'item-edit-poise-wrap',
});
const TYPE_CONTROLS_SHOWN = Object.freeze({
    weapon: Object.freeze({
        typeWrap: true,
        poiseDmgWrap: true,
        rangeWrap: true,
        poiseWrap: false,
    }),
    armour: Object.freeze({
        typeWrap: true,
        poiseDmgWrap: false,
        rangeWrap: false,
        poiseWrap: true,
    }),
});
const ROUND_TO_TENTHS = 10;
const ItemText = Object.freeze({
    conventionName: 'itemsTab.inspectorRows.conventionName',
    trimmed: 'itemsTab.inspectorRows.trimmed',
    listSeparator: 'itemsTab.inspectorRows.listSeparator',
    weaponType: 'itemsTab.basics.typeLabel',
    armourGroup: 'itemsTab.inspectorRows.armourGroup',
    weaponTypeOption: 'itemsTab.inspectorRows.weaponTypeOption',
    baseTrait: 'itemsTab.inspectorRows.baseTrait',
    property: 'itemsTab.inspectorRows.property',
    passiveRelic: 'itemsTab.inspectorRows.passiveRelic',
    noBaseTraits: 'itemsTab.inspectorRows.noBaseTraits',
    traitPoints: 'itemsTab.inspectorRows.traitPoints',
    traitValueLabel: 'itemsTab.inspectorRows.traitValueLabel',
    removeTraitTip: 'itemsTab.inspectorRows.removeTraitTip',
    remove: 'editorDock.featureRows.remove',
    noParts: 'itemsTab.inspectorRows.noParts',
});

function byId(id)
{
    return document.getElementById(id);
}

function text(key, tokens)
{
    return EscapeHtml(StudioText(key, tokens));
}

function mutedHtml(tag, textKey)
{
    return `<${tag} class="${ItemClass.muted}">${text(textKey)}</${tag}>`;
}

function signed(points)
{
    return points >= 0
        ? `+${points}`
        : points;
}

function scoreClass(points)
{
    if (points > 0)
    {
        return ScoreClass.positive;
    }
    return points < 0
        ? ScoreClass.negative
        : ScoreClass.zero;
}

function optionHtml(
    value,
    selected,
    labelHtml,
)
{
    const selectedAttribute = selected
        ? SELECTED_ATTRIBUTE
        : '';
    return `<option value="${EscapeHtml(value)}" ${selectedAttribute}>${labelHtml}</option>`;
}

function fillTraitSelector(selectElement)
{
    if (selectElement.options.length)
    {
        return;
    }
    for (const selector of ITEM_TRAIT_SELECTORS)
    {
        const option = document.createElement(OPTION_TAG);
        option.value = selector.id;
        option.textContent = selector.label;
        selectElement.appendChild(option);
    }
}

function fillTraitFields(fieldElement)
{
    const previousField = fieldElement.value;
    fieldElement.innerHTML = '';
    const gearFields = state.scoring.items?.gearFields || shippedScoring.items?.gearFields || {};
    for (const [key, field] of Object.entries(gearFields))
    {
        const option = document.createElement(OPTION_TAG);
        option.value = key;
        option.textContent = `${field.label || key} (${signed(field.weight)})`;
        fieldElement.appendChild(option);
    }
    if (previousField && gearFields[previousField])
    {
        fieldElement.value = previousField;
    }
}

function fillQuickTraits(quickElement)
{
    if (quickElement.children.length)
    {
        return;
    }
    for (const quickTrait of ITEM_QUICK_TRAITS)
    {
        const button = document.createElement(BUTTON_TAG);
        button.type = BUTTON_TYPE;
        button.className = ItemClass.quickChip;
        button.dataset.itemQuickTrait = quickTrait.mod;
        button.textContent = quickTrait.label;
        quickElement.appendChild(button);
    }
}

function populateItemTraitControls()
{
    const selectElement = byId(ItemId.traitSelector);
    const fieldElement = byId(ItemId.traitField);
    const quickElement = byId(ItemId.quickTraits);
    if (!selectElement || !fieldElement || !quickElement)
    {
        return;
    }
    fillTraitSelector(selectElement);
    fillTraitFields(fieldElement);
    fillQuickTraits(quickElement);
}

function renderItemScore(score)
{
    byId(ItemId.scoreRaw).textContent = String(score.raw);
    byId(ItemId.scoreDisc).textContent = score.disc
        ? `-${score.disc}`
        : NO_DISCOUNT_TEXT;
    byId(ItemId.scoreCp).textContent = String(score.cp);
    byId(ItemId.scoreRank).textContent = RankName(score.rank);
}

function conventionHintText(convention)
{
    const droppedNames = convention.dropped?.join(StudioText(ItemText.listSeparator));
    const dropped = convention.dropped?.length
        ? StudioText(ItemText.trimmed, { names: droppedNames })
        : '';
    return StudioText(ItemText.conventionName, {
        name: convention.name,
        dropped,
    });
}

function renderItemName(entry, score)
{
    const nameInput = byId(ItemId.name);
    if (document.activeElement !== nameInput)
    {
        nameInput.value = entry.name || '';
    }
    const hintElement = byId(ItemId.conventionHint);
    if (hintElement)
    {
        hintElement.textContent = conventionHintText(score.convention);
    }
    byId(ItemId.rarity).value = entry.rarity || DEFAULT_RARITY;
}

function showTypeControls(kind)
{
    const shown = TYPE_CONTROLS_SHOWN[kind];
    for (const [control, id] of Object.entries(TYPE_CONTROL_IDS))
    {
        byId(id).classList.toggle(HIDDEN_CLASS, !shown?.[control]);
    }
}

function weaponTypeOptions(entry)
{
    return Object.entries(GEAR_TYPES.weaponTypes || {})
        .map(([id, row]) =>
        {
            const label = text(ItemText.weaponTypeOption, {
                label: row.label || id,
                poise: row.poiseDamage ?? DEFAULT_POISE_DAMAGE,
            });
            return optionHtml(
                id,
                entry.gearType === id,
                label,
            );
        })
        .join('');
}

function armourGroupOptions(entry)
{
    return Object.entries(GEAR_TYPES.armourGroups || {})
        .map(([id, row]) =>
            optionHtml(
                id,
                entry.gearGroup === id,
                EscapeHtml(row.label || id),
            )
        )
        .join('');
}

// Type / Group selector.
function renderItemTypeControls(entry)
{
    const typeLabel = byId(ItemId.typeLabel);
    const typeSelect = byId(ItemId.type);
    showTypeControls(entry.kind);
    if (entry.kind === WEAPON)
    {
        typeLabel.textContent = StudioText(ItemText.weaponType);
        typeSelect.innerHTML = weaponTypeOptions(entry);
        byId(ItemId.poiseDamage).value = String(entry.poiseDamage ?? DEFAULT_POISE_DAMAGE);
        byId(ItemId.range).value = entry.range || DEFAULT_RANGE;
    }
    else if (entry.kind === ARMOUR)
    {
        typeLabel.textContent = StudioText(ItemText.armourGroup);
        typeSelect.innerHTML = armourGroupOptions(entry);
        byId(ItemId.poise).value = String(entry.poise ?? DEFAULT_ARMOUR_POISE);
    }
}

function scoreHtml(points, suffixKey)
{
    const shown = suffixKey
        ? text(suffixKey, { points: signed(points) })
        : signed(points);
    return `<span class="${ItemClass.featureScore} ${scoreClass(points)}">${shown}</span>`;
}

function baseTraitChip(raw)
{
    const info = describeItemMod(raw, state.scoring);
    const label = text(ItemText.baseTrait, {
        label: info.label,
        raw,
    });
    return `<span class="${ItemClass.baseChip}">${label}${scoreHtml(info.pts)}</span>`;
}

function propertyChip(prop)
{
    return `<span class="${ItemClass.baseChip}">${text(ItemText.property, { prop })}</span>`;
}

// Inherited Type / Group Base Traits.
function renderItemBaseTraits(entry)
{
    const baseList = byId(ItemId.baseList);
    const baseMods = typeModsForEntry(entry);
    if (entry.kind === RELIC)
    {
        const props = (entry.props || []).map(propertyChip).join('');
        baseList.innerHTML = props || mutedHtml(SPAN_TAG, ItemText.passiveRelic);
        return;
    }
    baseList.innerHTML = baseMods.length
        ? baseMods.map(baseTraitChip).join('')
        : mutedHtml(SPAN_TAG, ItemText.noBaseTraits);
}

function traitRowHtml(info, index)
{
    const label = EscapeHtml(info.label);
    const valueLabel = text(ItemText.traitValueLabel, { label: info.label });
    return `
      <span class="${ItemClass.title}"><strong>${label}</strong> `
        + `<span class="${ItemClass.muted}">${EscapeHtml(info.key)}</span></span>
      ${scoreHtml(info.pts, ItemText.traitPoints)}
      <input type="number" class="${ItemClass.number}" data-item-mod-idx="${index}" `
        + `value="${EscapeHtml(info.value)}" step="1" aria-label="${valueLabel}" />
      <button type="button" class="${ItemClass.removeButton}" data-item-mod-del="${index}" `
        + `title="${text(ItemText.removeTraitTip)}">${text(ItemText.remove)}</button>`;
}

// Editable Item Traits.
function renderItemTraits(entry)
{
    const traitsWrap = byId(ItemId.traitEditor);
    const activeTraits = byId(ItemId.activeTraits);
    traitsWrap.classList.toggle(HIDDEN_CLASS, entry.kind === RELIC);
    activeTraits.innerHTML = '';
    (entry.mods || []).forEach((raw, index) =>
    {
        const info = describeItemMod(raw, state.scoring);
        const row = document.createElement(ROW_TAG);
        row.className = ItemClass.featureChip;
        row.innerHTML = traitRowHtml(info, index);
        activeTraits.appendChild(row);
    });
}

function optionalText(value)
{
    return value !== undefined
        ? String(value)
        : '';
}

// Override fields.
function renderItemOverride(entry)
{
    const override = state.scoring.overrides?.[entry.key] || null;
    byId(ItemId.overrideEnabled).checked = Boolean(override);
    byId(ItemId.overrideFields).classList.toggle(HIDDEN_CLASS, !override);
    byId(ItemId.overrideRank).value = optionalText(override?.rank);
    byId(ItemId.overrideCp).value = optionalText(override?.cp);
}

function scorePartRowHtml([key, value])
{
    const rounded = Math.round(value * ROUND_TO_TENTHS) / ROUND_TO_TENTHS;
    const scoreClassName = `${ItemClass.featureScore} ${scoreClass(rounded)}`;
    return `<div class="${ItemClass.partRow}"><span>${EscapeHtml(key)}</span>`
        + `<strong class="${scoreClassName}">${signed(rounded)}</strong></div>`;
}

// Score Breakdown.
function renderItemScoreParts(score)
{
    const partsElement = byId(ItemId.scoreParts);
    const entries = Object.entries(score.parts || {});
    partsElement.innerHTML = entries.length
        ? entries.map(scorePartRowHtml).join('')
        : mutedHtml(ROW_TAG, ItemText.noParts);
}

// options.sync marks a render of every view at once, which must not change what is inspected.
export function RenderItemInspector(options)
{
    if (IsWorkspaceOn())
    {
        // The workspace draws the item from its own inspector; the hidden sheet is not kept.
        StudioUi.workspaceInspectorUi?.refreshItem?.(options);
        return;
    }
    const entry = FindGalleryEntity(
        state,
        GalleryKind.Items,
        state.selectedItemKey,
    );
    if (!entry)
    {
        // No active item: the pane shows its empty state rather than the first item.
        byId(ItemId.previewHost)?.replaceChildren();
        StudioUi.cardEditorDockUi?.refresh();
        return;
    }
    StudioUi.cardEditorDockUi?.refreshEntity?.();
    populateItemTraitControls();
    const score = scoreItemEntry(
        entry,
        state.scoring,
        state.itemRules,
    );
    RenderItemCardPreview(
        entry,
        byId(ItemId.previewHost),
        INSPECT_LEVEL,
    );
    renderItemScore(score);
    renderItemName(entry, score);
    renderItemTypeControls(entry);
    renderItemBaseTraits(entry);
    renderItemTraits(entry);
    renderItemOverride(entry);
    renderItemScoreParts(score);
}
