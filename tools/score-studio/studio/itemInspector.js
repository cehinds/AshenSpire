// The item inspector: score, convention name, type controls, base and editable traits, the
// scoring override and the score breakdown for the active item.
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
import {
    FindGalleryEntity,
    GalleryKind,
} from '../workingContext.js';
import { state, StudioUi } from './studioState.js';
import { EscapeHtml } from './studioCore.js';
import { RenderItemCardPreview } from './itemsGallery.js';

const RELIC = 'relic';
const WEAPON = 'weapon';
const ARMOUR = 'armour';
const INSPECT_LEVEL = 'inspect';
const PREVIEW_HOST_ID = 'item-preview-host';
const HIDDEN_CLASS = 'hidden';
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
        return 'pos';
    }
    return points < 0
        ? 'neg'
        : 'zero';
}

function optionHtml(value, selected, labelHtml)
{
    const selectedAttribute = selected
        ? 'selected'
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
        const option = document.createElement('option');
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
        const option = document.createElement('option');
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
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'q-chip';
        button.dataset.itemQuickTrait = quickTrait.mod;
        button.textContent = quickTrait.label;
        quickElement.appendChild(button);
    }
}

function populateItemTraitControls()
{
    const selectElement = document.getElementById('item-trait-selector');
    const fieldElement = document.getElementById('item-trait-field');
    const quickElement = document.getElementById('item-quick-traits');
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
    document.getElementById('item-score-raw').textContent = String(score.raw);
    document.getElementById('item-score-disc').textContent = score.disc
        ? `-${score.disc}`
        : '0';
    document.getElementById('item-score-cp').textContent = String(score.cp);
    document.getElementById('item-score-rank').textContent = RankName(score.rank);
}

function renderItemName(entry, score)
{
    const nameInput = document.getElementById('item-edit-name');
    if (document.activeElement !== nameInput)
    {
        nameInput.value = entry.name || '';
    }
    const hintElement = document.getElementById('item-convention-hint');
    if (hintElement)
    {
        const dropped = score.convention.dropped?.length
            ? ` (trimmed: ${score.convention.dropped.join(', ')})`
            : '';
        hintElement.textContent = `Convention name: ${score.convention.name}${dropped}`;
    }
    document.getElementById('item-edit-rarity').value = entry.rarity || 'common';
}

function showTypeControls(kind)
{
    const shown = TYPE_CONTROLS_SHOWN[kind];
    for (const [control, id] of Object.entries(TYPE_CONTROL_IDS))
    {
        document.getElementById(id).classList.toggle(HIDDEN_CLASS, !shown?.[control]);
    }
}

function weaponTypeOptions(entry)
{
    return Object.entries(GEAR_TYPES.weaponTypes || {})
        .map(([id, row]) =>
        {
            const label = `${EscapeHtml(row.label || id)} (Poise ${row.poiseDamage ?? 1})`;
            return optionHtml(id, entry.gearType === id, label);
        })
        .join('');
}

function armourGroupOptions(entry)
{
    return Object.entries(GEAR_TYPES.armourGroups || {})
        .map(([id, row]) => optionHtml(id, entry.gearGroup === id, EscapeHtml(row.label || id)))
        .join('');
}

// Type / Group selector.
function renderItemTypeControls(entry)
{
    const typeLabel = document.getElementById('item-edit-type-label');
    const typeSelect = document.getElementById('item-edit-type');
    showTypeControls(entry.kind);
    if (entry.kind === WEAPON)
    {
        typeLabel.textContent = 'Weapon Type';
        typeSelect.innerHTML = weaponTypeOptions(entry);
        document.getElementById('item-edit-poise-dmg').value = String(entry.poiseDamage ?? 1);
        document.getElementById('item-edit-range').value = entry.range || 'melee';
    }
    else if (entry.kind === ARMOUR)
    {
        typeLabel.textContent = 'Armour Group';
        typeSelect.innerHTML = armourGroupOptions(entry);
        document.getElementById('item-edit-poise').value = String(entry.poise ?? 0);
    }
}

function baseTraitChip(raw)
{
    const info = describeItemMod(raw, state.scoring);
    const points = `<span class="feature-score ${scoreClass(info.pts)}">${signed(info.pts)}</span>`;
    return `<span class="item-base-chip">Base: ${EscapeHtml(info.label)} (${EscapeHtml(raw)}) `
        + `${points}</span>`;
}

// Inherited Type / Group Base Traits.
function renderItemBaseTraits(entry)
{
    const baseList = document.getElementById('item-type-base-list');
    const baseMods = typeModsForEntry(entry);
    if (entry.kind === RELIC)
    {
        const props = (entry.props || [])
            .map((prop) => `<span class="item-base-chip">Property: ${EscapeHtml(prop)}</span>`)
            .join('');
        baseList.innerHTML = props || '<span class="studio-muted">Passive / trigger relic</span>';
        return;
    }
    baseList.innerHTML = baseMods.length
        ? baseMods.map(baseTraitChip).join('')
        : '<span class="studio-muted">No inherited type/group traits</span>';
}

function traitRowHtml(info, index)
{
    const label = EscapeHtml(info.label);
    return `
      <span class="fc-title"><strong>${label}</strong> `
        + `<span class="studio-muted">${EscapeHtml(info.key)}</span></span>
      <span class="feature-score ${scoreClass(info.pts)}">${signed(info.pts)} pts</span>
      <input type="number" class="fc-num" data-item-mod-idx="${index}" `
        + `value="${EscapeHtml(info.value)}" step="1" aria-label="${label} value" />
      <button type="button" class="s-btn s-btn-sm s-btn-warn" data-item-mod-del="${index}" `
        + `title="Remove trait">×</button>`;
}

// Editable Item Traits.
function renderItemTraits(entry)
{
    const traitsWrap = document.getElementById('item-trait-editor-wrap');
    const activeTraits = document.getElementById('item-active-traits');
    traitsWrap.classList.toggle(HIDDEN_CLASS, entry.kind === RELIC);
    activeTraits.innerHTML = '';
    (entry.mods || []).forEach((raw, index) =>
    {
        const info = describeItemMod(raw, state.scoring);
        const row = document.createElement('div');
        row.className = 'feature-chip';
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
    document.getElementById('item-override-enabled').checked = Boolean(override);
    document.getElementById('item-override-fields').classList.toggle(HIDDEN_CLASS, !override);
    document.getElementById('item-override-rank').value = optionalText(override?.rank);
    document.getElementById('item-override-cp').value = optionalText(override?.cp);
}

function scorePartRowHtml([key, value])
{
    const rounded = Math.round(value * ROUND_TO_TENTHS) / ROUND_TO_TENTHS;
    return `<div class="score-part-row"><span>${EscapeHtml(key)}</span>`
        + `<strong class="feature-score ${scoreClass(rounded)}">${signed(rounded)}</strong></div>`;
}

// Score Breakdown.
function renderItemScoreParts(score)
{
    const partsElement = document.getElementById('item-score-parts-list');
    const entries = Object.entries(score.parts || {});
    partsElement.innerHTML = entries.length
        ? entries.map(scorePartRowHtml).join('')
        : '<div class="studio-muted">No scored parts (raw 0).</div>';
}

export function RenderItemInspector()
{
    const entry = FindGalleryEntity(
        state,
        GalleryKind.Items,
        state.selectedItemKey,
    );
    if (!entry)
    {
        // No active item: the pane shows its empty state rather than the first item.
        document.getElementById(PREVIEW_HOST_ID)?.replaceChildren();
        StudioUi.cardEditorDockUi?.refresh();
        return;
    }
    StudioUi.cardEditorDockUi?.refreshEntity?.();
    populateItemTraitControls();
    const score = scoreItemEntry(entry, state.scoring, state.itemRules);
    RenderItemCardPreview(entry, document.getElementById(PREVIEW_HOST_ID), INSPECT_LEVEL);
    renderItemScore(score);
    renderItemName(entry, score);
    renderItemTypeControls(entry);
    renderItemBaseTraits(entry);
    renderItemTraits(entry);
    renderItemOverride(entry);
    renderItemScoreParts(score);
}
