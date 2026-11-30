// The card inspector: Card Basics, the scoring override and the Active Features rows with
// their score chips. The Add Feature list and search are addFeatureList.js.
import { state, StudioUi } from './studioState.js';
import {
    EscapeHtml,
    OwnLabel,
    SafeNum,
} from './studioCore.js';
import { upgradeNames } from '../subclassCatalog.js';
import { isAddedCard } from '../cardSelection.js';
import {
    DescribeFeature,
    FeatureTitleText,
    InfoButtonHtml,
    InfoLineHtml,
} from './featureText.js';
import { RenderNameHint } from './naming.js';
import { FaceAmountFor, RenderTextWarnings } from './cardText.js';
import {
    CardKindOf,
    CardSchoolsOf,
    GetCardTarget,
    LiveCardIdFor,
    ScoreCardEntry,
} from './cardModel.js';
import {
    ChargedCardCosts,
    CostRuleOutputId,
    CostRuleTextKey,
    IsXCostCard,
} from './chargedCosts.js';
import { StudioText } from '../studioText.js';
import { RenderCardWithLayers } from './cardFace.js';
import {
    ChipHtml,
    FeatureScoreChips,
    FeatureScoreRows,
    RenderCostChips,
    RenderScoreSummary,
} from './inspectorScore.js';
import { RenderScoreParts } from './scoreBreakdown.js';
import { SelectedCardDef } from './cardEdit.js';
import { RenderUpgradeRows } from './upgradeRows.js';

// Tags kept off the Active Features list: bookkeeping the inspector edits elsewhere.
const HIDDEN_TAG_PREFIXES = Object.freeze([
    'camp:',
    'classification.',
    'targeting',
]);
const InspectorId = Object.freeze({
    preview: 'inspector-card-preview',
    sheetTitle: 'inspector-sheet-title',
    upgradeSummary: 'inspector-upgrade-summary',
    name: 'edit-name',
    autoName: 'toggle-auto-name',
    deleteCard: 'btn-delete-card',
    resetCard: 'btn-reset-card',
    text: 'edit-text',
    type: 'edit-type',
    cardClass: 'edit-class',
    rarity: 'edit-rarity',
    martial: 'edit-martial',
    magic: 'edit-magic',
    target: 'edit-target',
    staminaCost: 'edit-sp',
    manaCost: 'edit-mp',
    costRule: CostRuleOutputId,
    loseHp: 'edit-loseHp',
    overrideEnabled: 'edit-override-enabled',
    overrideFields: 'override-fields',
    overrideRank: 'edit-override-rank',
    overrideCp: 'edit-override-cp',
    featureList: 'active-features-list',
});
const HIDDEN_CLASS = 'hidden';
const FEATURE_ROW_CLASS = 'feature-row';
const SUBCLASS_PREFIX = 'subclass.';
const SUBCLASS_UPGRADE_NOTE = 'CP projects conditional and next-card effects. ';
const DEFAULT_CLASS = 'colorless';
const DEFAULT_RARITY = 'common';
const FeatureKind = Object.freeze({
    status: 'status',
    effect: 'effect',
    keyword: 'keyword',
    tag: 'tag',
});
const EffectOp = Object.freeze({
    loseHp: 'loseHp',
    applyStatus: 'applyStatus',
    grantCardCharge: 'grantCardCharge',
    gainBarrier: 'gainBarrier',
});
const SELF_TARGET = 'self';
const SPELL_ABILITY = 'spell';
const StatusDisplayName = Object.freeze({
    barrier: 'Bonus Poise (barrier)',
    ward: 'Ward (ward)',
});
const GAIN_BARRIER_DISPLAY = 'Gain Bonus Poise (gainBarrier)';
const GAIN_BARRIER_AMOUNT_TITLE = 'Bonus Poise stacks (+5 Poise per stack)';
const OWN_AMOUNT_TITLE = "The card's own number, before the hero's bonus";
const MAX_STACKS = 30;
const MAX_AMOUNT = 99;
const DEFAULT_STACKS = 1;
const DEFAULT_AMOUNT = 1;
const NO_FEATURES_HTML =
    '<div class="studio-muted">No active features. Use "+ Add Feature" above.</div>';
const STACKS_FORMULA_HTML =
    '<span class="studio-muted" title="Formula-computed stack count">formula</span>';
const AMOUNT_FORMULA_HTML =
    '<span class="studio-muted" title="Formula-computed value">formula</span>';

export function ShownTagsOf(def)
{
    return (def.tags || []).filter(tag =>
        !HIDDEN_TAG_PREFIXES.some(prefix => tag.startsWith(prefix))
    );
}

function byId(id)
{
    return document.getElementById(id);
}

// No active card: clear the stale preview; never fall back to the first card.
function clearInspector()
{
    byId(InspectorId.preview).replaceChildren();
    byId(InspectorId.sheetTitle).textContent = '';
    StudioUi.cardEditorDockUi?.refresh();
}

function renderUpgradeSummary(def)
{
    const summary = byId(InspectorId.upgradeSummary);
    const hasUpgrades = Boolean(def.upgradeMenu?.length);
    const note = def.id.startsWith(SUBCLASS_PREFIX)
        ? SUBCLASS_UPGRADE_NOTE
        : '';
    summary.textContent = hasUpgrades
        ? `${note}Upgrade choices (unlocked by tier): ${upgradeNames(def).join(', ')}`
        : '';
    summary.hidden = !hasUpgrades;
}

function renderNameFields(def, sc)
{
    byId(InspectorId.name).value = def.name || '';
    byId(InspectorId.autoName).checked = Boolean(def._autoName);
    RenderNameHint(def, sc);
    byId(InspectorId.deleteCard).classList.toggle(HIDDEN_CLASS, !isAddedCard(def));
    const resettable = def._edited && !def._custom;
    byId(InspectorId.resetCard).classList.toggle(HIDDEN_CLASS, !resettable);
    const textInput = byId(InspectorId.text);
    const text = def.textTemplate || '';
    if (textInput.value !== text)
    {
        textInput.value = text;
    }
    RenderTextWarnings(def);
}

function authoredCosts(def)
{
    return {
        stamina: def.staminaCost ?? def.cost ?? 0,
        mana: def.manaCost ?? 0,
    };
}

// The SP and MP a fight charges for the card.
// An X card, or one the engine cannot price, shows its authored costs.
function shownCosts(def)
{
    if (IsXCostCard(def))
    {
        return authoredCosts(def);
    }
    return ChargedCardCosts(LiveCardIdFor(def)) ?? authoredCosts(def);
}

// A field being typed in keeps its text; the charged price shows once it loses focus.
function showUnlessFocused(input, value)
{
    if (input !== document.activeElement)
    {
        input.value = value;
    }
}

function renderCostRule(def)
{
    byId(InspectorId.costRule).textContent = StudioText(CostRuleTextKey(def));
}

/** Shows the card's charged SP and MP; live edits call it so a changed effect reprices at once. */
export function RenderShownCosts(def)
{
    const costs = shownCosts(def);
    showUnlessFocused(byId(InspectorId.staminaCost), costs.stamina);
    showUnlessFocused(byId(InspectorId.manaCost), costs.mana);
    renderCostRule(def);
}

function renderBasicsFields(def)
{
    byId(InspectorId.type).value = CardKindOf(def);
    byId(InspectorId.cardClass).value = def.class || DEFAULT_CLASS;
    byId(InspectorId.rarity).value = def.rarity || DEFAULT_RARITY;
    const schools = CardSchoolsOf(def);
    byId(InspectorId.martial).checked = schools.martial;
    byId(InspectorId.magic).checked = schools.magic;
    byId(InspectorId.target).value = GetCardTarget(def);
    const costs = shownCosts(def);
    byId(InspectorId.staminaCost).value = costs.stamina;
    byId(InspectorId.manaCost).value = costs.mana;
    renderCostRule(def);
    const hpEffect = (def.effects || []).find(effect => effect.op === EffectOp.loseHp);
    byId(InspectorId.loseHp).value = hpEffect
        ? (hpEffect.amount || 0)
        : 0;
}

function renderOverrideFields(def)
{
    const override = def.scoringOverride || state.scoring.overrides?.[def.id] || null;
    byId(InspectorId.overrideEnabled).checked = Boolean(override);
    byId(InspectorId.overrideFields).classList.toggle(HIDDEN_CLASS, !override);
    byId(InspectorId.overrideRank).value = Number.isInteger(override?.rank)
        ? override.rank
        : '';
    byId(InspectorId.overrideCp).value = Number.isFinite(override?.cp)
        ? override.cp
        : '';
}

function isPlainNumber(value)
{
    return value == null || (typeof value === 'number' && Number.isFinite(value));
}

function removeEffectButtonHtml(index)
{
    return `<button class="s-btn s-btn-sm" data-rm-eff="${index}">×</button>`;
}

function statusTargetSelectHtml(effect, index)
{
    const self = effect.target === SELF_TARGET;
    const enemySelected = self
        ? ''
        : 'selected';
    const selfSelected = self
        ? 'selected'
        : '';
    return `<select data-eff-target="${index}">
            <option value="enemy" ${enemySelected}>Enemy</option>
            <option value="self" ${selfSelected}>Self</option>
          </select>`;
}

// A formula-driven count has no number to edit.
function stacksControlHtml(effect, index)
{
    if (!isPlainNumber(effect.stacks))
    {
        return STACKS_FORMULA_HTML;
    }
    const stacks = EscapeHtml(SafeNum(effect.stacks, DEFAULT_STACKS));
    return `<input type="number" min="1" max="${MAX_STACKS}" value="${stacks}" `
        + `data-eff-stacks="${index}" />`;
}

function statusRowHtml(effect, index, chip)
{
    const info = DescribeFeature(FeatureKind.status, effect.status);
    const name = EscapeHtml(OwnLabel(StatusDisplayName, effect.status, effect.status));
    return `
        <span class="feature-label" title="${
            EscapeHtml(FeatureTitleText(info))
        }">Status: <strong>${name}</strong> ${InfoButtonHtml()}</span>
        <div class="feature-controls">
          ${chip}
          ${stacksControlHtml(effect, index)}
          ${statusTargetSelectHtml(effect, index)}
          ${removeEffectButtonHtml(index)}
        </div>
        ${InfoLineHtml(info)}`;
}

function chargeLabels(effect)
{
    return {
        damage: 'Damage',
        block: 'Block',
        heal: 'Healing',
        break: 'Poise damage',
        manaDiscount: 'Mana discount',
        buildup: `${effect.buildupStatus || 'Status'} buildup`,
    };
}

function chargeFieldHtml(effect, index, field, label)
{
    const value = EscapeHtml(effect[field]);
    const input = `<input type="number" min="0" max="${MAX_AMOUNT}" value="${value}" `
        + `data-eff-charge="${index}" data-charge-field="${field}" />`;
    return `<label>${EscapeHtml(label)}${input}</label>`;
}

function chargeRowHtml(effect, index, chip)
{
    const labels = chargeLabels(effect);
    const fieldsHtml = Object.keys(labels)
        .filter(field => Number.isFinite(effect[field]))
        .map(field => chargeFieldHtml(effect, index, field, labels[field]))
        .join('');
    const ability = effect.abilityKind === SPELL_ABILITY
        ? 'spell'
        : 'attack';
    return `<span class="feature-label">Next ${ability} charge</span>
        <div class="feature-controls">${chip}${fieldsHtml}${removeEffectButtonHtml(index)}</div>`;
}

function amountControlHtml(def, effect, index)
{
    if (!isPlainNumber(effect.amount))
    {
        return AMOUNT_FORMULA_HTML;
    }
    const isDirectStacks = effect.op === EffectOp.gainBarrier;
    const ownAmount = SafeNum(effect.amount, DEFAULT_AMOUNT);
    const shown = isDirectStacks
        ? ownAmount
        : (FaceAmountFor(def, index) ?? ownAmount);
    const title = isDirectStacks
        ? GAIN_BARRIER_AMOUNT_TITLE
        : OWN_AMOUNT_TITLE;
    return `<input type="number" min="0" max="${MAX_AMOUNT}" value="${EscapeHtml(shown)}" `
        + `data-eff-amt="${index}" title="${EscapeHtml(title)}" />`;
}

function effectRowHtml(def, effect, index, chip)
{
    const info = DescribeFeature(FeatureKind.effect, effect.op);
    const name = effect.op === EffectOp.gainBarrier
        ? GAIN_BARRIER_DISPLAY
        : effect.op;
    return `
        <span class="feature-label" title="${EscapeHtml(FeatureTitleText(info))}">Effect: <strong>${
            EscapeHtml(name)
        }</strong> ${InfoButtonHtml()}</span>
        <div class="feature-controls">
          ${chip}
          ${amountControlHtml(def, effect, index)}
          ${removeEffectButtonHtml(index)}
        </div>
        ${InfoLineHtml(info)}`;
}

function effectRowContent(def, effect, index, chip)
{
    if (effect.op === EffectOp.applyStatus)
    {
        return statusRowHtml(effect, index, chip);
    }
    if (effect.op === EffectOp.grantCardCharge)
    {
        return chargeRowHtml(effect, index, chip);
    }
    return effectRowHtml(def, effect, index, chip);
}

function keywordNote(keyword)
{
    const weight = state.scoring.keywords?.[keyword];
    if (!weight)
    {
        return '';
    }
    return weight.flat !== undefined
        ? `${weight.flat}`
        : `×${weight.multiplier}`;
}

function keywordRowHtml(keyword, index, chip)
{
    const info = DescribeFeature(FeatureKind.keyword, keyword);
    const note = `<span class="studio-muted">${EscapeHtml(keywordNote(keyword))}</span>`;
    const label = `<span class="feature-label" title="${EscapeHtml(FeatureTitleText(info))}">`
        + `Keyword: <strong>${EscapeHtml(keyword)}</strong> ${note} ${InfoButtonHtml()}</span>`;
    const remove = `<button class="s-btn s-btn-sm" data-rm-kw="${index}">×</button>`;
    return `${label}<div class="feature-controls">${chip}${remove}</div>${InfoLineHtml(info)}`;
}

function tagRowHtml(tag, chip)
{
    const info = DescribeFeature(FeatureKind.tag, tag);
    const label = `<span class="feature-label" title="${EscapeHtml(FeatureTitleText(info))}">`
        + `Tag: <strong>${EscapeHtml(tag)}</strong> ${InfoButtonHtml()}</span>`;
    const remove = `<button class="s-btn s-btn-sm" data-rm-tag="${EscapeHtml(tag)}">×</button>`;
    return `${label}<div class="feature-controls">${chip}${remove}</div>${InfoLineHtml(info)}`;
}

function appendFeatureRow(list, html)
{
    const row = document.createElement('div');
    row.className = FEATURE_ROW_CLASS;
    row.innerHTML = html;
    list.appendChild(row);
}

// Active features list (only what is on this card). Each row carries a score chip, in row order.
function renderFeatureList(def, sc)
{
    const list = byId(InspectorId.featureList);
    list.innerHTML = '';
    const chips = FeatureScoreChips(FeatureScoreRows(def, sc.face), sc.parts || {});
    let rowIndex = 0;
    const nextChip = () => ChipHtml(chips[rowIndex++]);
    (def.effects || []).forEach((effect, index) =>
    {
        if (effect.op !== EffectOp.loseHp)
        {
            appendFeatureRow(list, effectRowContent(def, effect, index, nextChip()));
        }
    });
    (def.keywords || []).forEach((keyword, index) =>
    {
        appendFeatureRow(list, keywordRowHtml(keyword, index, nextChip()));
    });
    ShownTagsOf(def).forEach(tag =>
    {
        appendFeatureRow(list, tagRowHtml(tag, nextChip()));
    });
    if (!list.children.length)
    {
        list.innerHTML = NO_FEATURES_HTML;
    }
}

export function RenderInspector()
{
    const def = SelectedCardDef();
    if (!def)
    {
        clearInspector();
        return;
    }
    StudioUi.cardEditorDockUi?.refreshEntity?.();
    RenderCardWithLayers(def, byId(InspectorId.preview));
    byId(InspectorId.sheetTitle).textContent = def.name || '';
    const sc = ScoreCardEntry(def);
    RenderScoreSummary(def, sc);
    renderUpgradeSummary(def);
    renderNameFields(def, sc);
    renderBasicsFields(def);
    renderOverrideFields(def);
    renderFeatureList(def, sc);
    RenderUpgradeRows(def);
    RenderCostChips(def, sc);
    RenderScoreParts(def, sc);
}
