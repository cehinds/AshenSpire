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
import { TextGroup } from './kit/text.js';
import { FillSelect } from './kit/optionList.js';
import itemConfig from './itemInspector.json' with { type: 'json' };
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';

const RELIC = itemConfig.kinds.relic;
const WEAPON = itemConfig.kinds.weapon;
const ARMOUR = itemConfig.kinds.armour;
const INSPECT_LEVEL = itemConfig.inspectLevel;
const HIDDEN_CLASS = itemConfig.hiddenClass;
const ItemId = Object.freeze(itemConfig.ids);
const ItemClass = Object.freeze(itemConfig.classes);
const ScoreClass = Object.freeze(itemConfig.scoreClasses);
const ROW_TAG = itemConfig.tags.row;
const SPAN_TAG = itemConfig.tags.span;
const BUTTON_TAG = itemConfig.tags.button;
const BUTTON_TYPE = itemConfig.buttonType;
const SELECTED_ATTRIBUTE = itemConfig.selectedAttribute;
const DEFAULT_RARITY = itemConfig.defaults.rarity;
const DEFAULT_RANGE = itemConfig.defaults.range;
const DEFAULT_POISE_DAMAGE = itemConfig.defaults.poiseDamage;
const DEFAULT_ARMOUR_POISE = itemConfig.defaults.armourPoise;
const NO_DISCOUNT_TEXT = itemConfig.defaults.noDiscountText;
const TYPE_CONTROL_IDS = Object.freeze(itemConfig.typeControlIds);
const TYPE_CONTROLS_SHOWN = Object.freeze(itemConfig.typeControlsShown);
const POISE_CONTROLS = new Set(itemConfig.poiseControls);
const GAME_FILE_SUFFIX = itemConfig.gameModuleSource.fileSuffix;
const POISE_PATH = itemConfig.gameModuleSource.poisePath;
const ROUND_TO_TENTHS = itemConfig.roundToTenths;
const itemRowText = TextGroup(itemConfig.textGroups.rows);
const itemBasicsText = TextGroup(itemConfig.textGroups.basics);
const featureRowText = TextGroup(itemConfig.textGroups.featureRows);

function byId(id)
{
    return document.getElementById(id);
}

function text(entry, tokens)
{
    return EscapeHtml(entry(tokens));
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
    FillSelect(
        selectElement,
        ITEM_TRAIT_SELECTORS.map(selector => [
            selector.id,
            selector.label,
        ]),
    );
}

function fillTraitFields(fieldElement)
{
    const gearFields = state.scoring.items?.gearFields || shippedScoring.items?.gearFields || {};
    const options = Object.entries(gearFields).map(([key, field]) => [
        key,
        `${field.label || key} (${signed(field.weight)})`,
    ]);
    FillSelect(
        fieldElement,
        options,
        { keepCurrent: true },
    );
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
    const droppedNames = convention.dropped?.join(itemRowText.listSeparator());
    const dropped = convention.dropped?.length
        ? itemRowText.trimmed({ names: droppedNames })
        : '';
    return itemRowText.conventionName({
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

function isPoiseEnabled()
{
    const content = state.gameContent;
    if (!content)
    {
        return true;
    }
    const key = Object.keys(content).find((path) => path.endsWith(GAME_FILE_SUFFIX));
    const raw = key
        ? content[key]
        : null;
    if (!raw)
    {
        return true;
    }
    let parsed = raw;
    if (raw.trim)
    {
        try
        {
            parsed = JSON.parse(raw);
        }
        catch
        {
            return true;
        }
    }
    let cursor = parsed;
    for (const part of POISE_PATH)
    {
        cursor = cursor?.[part];
    }
    return cursor !== false;
}

function showTypeControls(kind)
{
    const shown = TYPE_CONTROLS_SHOWN[kind];
    const poiseOn = isPoiseEnabled();
    for (const [control, id] of Object.entries(TYPE_CONTROL_IDS))
    {
        const visible = Boolean(shown?.[control]) && (poiseOn || !POISE_CONTROLS.has(control));
        byId(id).classList.toggle(HIDDEN_CLASS, !visible);
    }
}

function weaponTypeOptions(entry)
{
    return Object.entries(GEAR_TYPES.weaponTypes || {})
        .map(([id, row]) =>
        {
            const label = text(itemRowText.weaponTypeOption, {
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
        typeLabel.textContent = itemBasicsText.typeLabel();
        typeSelect.innerHTML = weaponTypeOptions(entry);
        byId(ItemId.poiseDamage).value = String(entry.poiseDamage ?? DEFAULT_POISE_DAMAGE);
        byId(ItemId.range).value = entry.range || DEFAULT_RANGE;
    }
    else if (entry.kind === ARMOUR)
    {
        typeLabel.textContent = itemRowText.armourGroup();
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
    const label = text(itemRowText.baseTrait, {
        label: info.label,
        raw,
    });
    return `<span class="${ItemClass.baseChip}">${label}${scoreHtml(info.pts)}</span>`;
}

function propertyChip(prop)
{
    return `<span class="${ItemClass.baseChip}">${text(itemRowText.property, { prop })}</span>`;
}

// Inherited Type / Group Base Traits.
function renderItemBaseTraits(entry)
{
    const baseList = byId(ItemId.baseList);
    const baseMods = typeModsForEntry(entry);
    if (entry.kind === RELIC)
    {
        const props = (entry.props || []).map(propertyChip).join('');
        baseList.innerHTML = props || mutedHtml(SPAN_TAG, itemRowText.passiveRelic);
        return;
    }
    baseList.innerHTML = baseMods.length
        ? baseMods.map(baseTraitChip).join('')
        : mutedHtml(SPAN_TAG, itemRowText.noBaseTraits);
}

function traitRowHtml(info, index)
{
    const label = EscapeHtml(info.label);
    const valueLabel = text(itemRowText.traitValueLabel, { label: info.label });
    return `
      <span class="${ItemClass.title}"><strong>${label}</strong> `
        + `<span class="${ItemClass.muted}">${EscapeHtml(info.key)}</span></span>
      ${scoreHtml(info.pts, itemRowText.traitPoints)}
      <input type="number" class="${ItemClass.number}" data-item-mod-idx="${index}" `
        + `value="${EscapeHtml(info.value)}" step="1" aria-label="${valueLabel}" />
      <button type="button" class="${ItemClass.removeButton}" data-item-mod-del="${index}" `
        + `title="${text(itemRowText.removeTraitTip)}">${text(featureRowText.remove)}</button>`;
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
        : mutedHtml(ROW_TAG, itemRowText.noParts);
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
