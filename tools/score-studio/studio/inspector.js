// The card inspector: Card Basics, the scoring override and the Active Features rows with chips.
// The Add Feature list and search are addFeatureList.js.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { EscapeHtml, SafeNum } from './studioCore.js';
import { upgradeNames } from '../subclassCatalog.js';
import { isAddedCard } from '../cardSelection.js';
import {
    DescribeFeature,
    FeatureTitleText,
    InfoButtonHtml,
    InfoLineHtml,
} from './featureText.js';
import { RenderAddFeatureOptions } from './addFeatureList.js';
import { FeatureWarningHtml } from './featureBlocks.js';
import { WrapTagWeightChipHtml } from './tagWeightEdit.js';
import { RenderNameHint } from './naming.js';
import { FaceAmountFor, RenderTextWarnings } from './cardText.js';
import {
    PickerKindOf,
    CardSchoolsOf,
    GetCardTarget,
    LiveCardIdFor,
    ScoreCardEntry,
} from './cardModel.js';
import {
    ChargedCardCosts,
    CostRuleLabels,
    CostRuleOf,
    CostRuleOutputId,
    CostRuleTipKey,
    IsPriceFixed,
    IsXCostCard,
} from './chargedCosts.js';
import { RenderCardWithLayers } from './cardFace.js';
import { RenderCardArtRows } from './cardArtRows.js';
import { RenderCardAppearances } from './cardAppearances.js';
import {
    ChipHtml,
    FeatureScoreChips,
    FeatureScoreRows,
    RenderCostChips,
    RenderScoreSummary,
} from './inspectorScore.js';
import { RenderScoreParts } from './scoreBreakdown.js';
import { SelectedCardDef } from './cardEdit.js';
import { ApplyCardKindOptions } from './stanceTags.js';
import { StudioText } from '../studioText.js';
import { RenderUpgradeRows } from './upgradeRows.js';
import {
    EffectRowKey,
    NamedWeightKey,
    WEIGHT_KEY_ATTRIBUTE,
} from './featureWeightKeys.js';
import { RenderUpgradeSection } from './upgradeSection.js';
import { RenderCardTextView } from './cardTextView.js';
import { UpgradePreview } from './upgradePreview.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';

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
const ROW_TAG = 'div';
const SUBCLASS_PREFIX = 'subclass.';
const MUTED_CLASS = 'studio-muted';
const FEATURE_LABEL_CLASS = 'feature-label';
const FEATURE_CONTROLS_CLASS = 'feature-controls';
const REMOVE_BUTTON_CLASS = 's-btn s-btn-sm';
const ENEMY_TARGET = 'enemy';
const SELECTED_ATTRIBUTE = 'selected';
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
});
const SELF_TARGET = 'self';
const SPELL_ABILITY = 'spell';
const MAX_STACKS = 30;
const MAX_AMOUNT = 99;
const DEFAULT_STACKS = 1;
const DEFAULT_AMOUNT = 1;
const RowText = Object.freeze({
    statusPrefix: 'editorDock.featureRows.statusPrefix',
    effectPrefix: 'editorDock.featureRows.effectPrefix',
    keywordPrefix: 'editorDock.featureRows.keywordPrefix',
    tagPrefix: 'editorDock.featureRows.tagPrefix',
    remove: 'editorDock.featureRows.remove',
    targetEnemy: 'editorDock.featureRows.targetEnemy',
    targetSelf: 'cardsTab.targets.self',
    formula: 'editorDock.featureRows.formula',
    stacksFormulaTip: 'editorDock.featureRows.stacksFormulaTip',
    amountFormulaTip: 'editorDock.featureRows.amountFormulaTip',
    ownAmountTip: 'editorDock.featureRows.ownAmountTip',
    keywordMultiplier: 'editorDock.featureRows.keywordMultiplier',
    nextSpellCharge: 'editorDock.featureRows.nextSpellCharge',
    nextAttackCharge: 'editorDock.featureRows.nextAttackCharge',
    empty: 'editorDock.featureRows.empty',
    statusNamePrefix: 'editorDock.featureRows.statusNames.',
    chargePrefix: 'editorDock.featureRows.charge.',
    buildupFallback: 'editorDock.featureRows.charge.buildupFallback',
    upgradeLine: 'editorDock.upgrades.line',
    subclassNote: 'editorDock.upgrades.subclassNote',
    upgradeSeparator: 'editorDock.upgrades.separator',
});
// The charge fields a Next attack or spell charge row can show, in row order.
const CHARGE_FIELDS = Object.freeze([
    'damage',
    'block',
    'heal',
    'break',
    'manaDiscount',
]);
const BUILDUP_FIELD = 'buildup';

function text(key, tokens)
{
    return EscapeHtml(StudioText(key, tokens));
}

function formulaHtml(tipKey)
{
    return `<span class="${MUTED_CLASS}" title="${text(tipKey)}">${text(RowText.formula)}</span>`;
}

// A status with its own words in featureRows.statusNames shows them; the rest show their id.
function statusDisplayName(status)
{
    const ownKey = `${RowText.statusNamePrefix}${status}`;
    const ownName = StudioText(ownKey);
    return ownName !== ownKey
        ? ownName
        : status;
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
        ? StudioText(RowText.subclassNote)
        : '';
    const names = hasUpgrades
        ? upgradeNames(def).join(StudioText(RowText.upgradeSeparator))
        : '';
    summary.textContent = hasUpgrades
        ? StudioText(RowText.upgradeLine, {
            note,
            names,
        })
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
    RenderCardTextView(def);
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
    const rule = byId(InspectorId.costRule);
    rule.value = CostRuleOf(def);
    rule.disabled = IsPriceFixed(def);
    const costs = shownCosts(def);
    rule.title = StudioText(CostRuleTipKey(def), costs);
    const labels = CostRuleLabels(def, costs);
    for (const option of rule.options)
    {
        option.textContent = labels[option.value];
    }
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
    const kind = PickerKindOf(def);
    ApplyCardKindOptions(
        byId(InspectorId.type),
        kind,
    );
    byId(InspectorId.type).value = kind;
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
    return removeButtonHtml(`data-rm-eff="${index}"`);
}

function removeButtonHtml(dataAttribute)
{
    return `<button class="${REMOVE_BUTTON_CLASS}" ${dataAttribute}>${
        text(RowText.remove)
    }</button>`;
}

function statusTargetSelectHtml(effect, index)
{
    const self = effect.target === SELF_TARGET;
    const enemySelected = self
        ? ''
        : SELECTED_ATTRIBUTE;
    const selfSelected = self
        ? SELECTED_ATTRIBUTE
        : '';
    return `<select data-eff-target="${index}">
            <option value="${ENEMY_TARGET}" ${enemySelected}>${text(RowText.targetEnemy)}</option>
            <option value="${SELF_TARGET}" ${selfSelected}>${text(RowText.targetSelf)}</option>
          </select>`;
}

// A formula-driven count has no number to edit.
function stacksControlHtml(effect, index)
{
    if (!isPlainNumber(effect.stacks))
    {
        return formulaHtml(RowText.stacksFormulaTip);
    }
    const stacks = EscapeHtml(SafeNum(effect.stacks, DEFAULT_STACKS));
    return `<input type="number" min="1" max="${MAX_STACKS}" value="${stacks}" `
        + `data-eff-stacks="${index}" />`;
}

function statusRowHtml(
    effect,
    index,
    chip,
)
{
    const info = DescribeFeature(FeatureKind.status, effect.status);
    const name = EscapeHtml(statusDisplayName(effect.status));
    return `
        <span class="${FEATURE_LABEL_CLASS}" title="${EscapeHtml(FeatureTitleText(info))}">${
            text(RowText.statusPrefix)
        }<strong>${name}</strong> ${InfoButtonHtml()}</span>
        <div class="${FEATURE_CONTROLS_CLASS}">
          ${chip}
          ${stacksControlHtml(effect, index)}
          ${statusTargetSelectHtml(effect, index)}
          ${removeEffectButtonHtml(index)}
        </div>
        ${InfoLineHtml(info)}`;
}

function chargeLabels(effect)
{
    const labels = Object.fromEntries(
        CHARGE_FIELDS.map(field => [field, StudioText(`${RowText.chargePrefix}${field}`)]),
    );
    const status = effect.buildupStatus || StudioText(RowText.buildupFallback);
    labels[BUILDUP_FIELD] = StudioText(`${RowText.chargePrefix}${BUILDUP_FIELD}`, { status });
    return labels;
}

function chargeFieldHtml(
    effect,
    index,
    field,
    label,
)
{
    const value = EscapeHtml(effect[field]);
    const input = `<input type="number" min="0" max="${MAX_AMOUNT}" value="${value}" `
        + `data-eff-charge="${index}" data-charge-field="${field}" />`;
    return `<label>${EscapeHtml(label)}${input}</label>`;
}

function chargeRowHtml(
    effect,
    index,
    chip,
)
{
    const labels = chargeLabels(effect);
    const fieldsHtml = Object.keys(labels)
        .filter(field => Number.isFinite(effect[field]))
        .map(field =>
            chargeFieldHtml(
                effect,
                index,
                field,
                labels[field],
            )
        )
        .join('');
    const titleKey = effect.abilityKind === SPELL_ABILITY
        ? RowText.nextSpellCharge
        : RowText.nextAttackCharge;
    const remove = removeEffectButtonHtml(index);
    return `<span class="${FEATURE_LABEL_CLASS}">${text(titleKey)}</span>
        <div class="${FEATURE_CONTROLS_CLASS}">${chip}${fieldsHtml}${remove}</div>`;
}

function amountControlHtml(
    def,
    effect,
    index,
)
{
    if (!isPlainNumber(effect.amount))
    {
        return formulaHtml(RowText.amountFormulaTip);
    }
    const directTip = editTable.directStackOps.tips[effect.op];
    const isDirectStacks = Boolean(directTip);
    const ownAmount = SafeNum(effect.amount, DEFAULT_AMOUNT);
    const shown = isDirectStacks
        ? ownAmount
        : (FaceAmountFor(def, index) ?? ownAmount);
    const titleKey = directTip ?? RowText.ownAmountTip;
    return `<input type="number" min="0" max="${MAX_AMOUNT}" value="${EscapeHtml(shown)}" `
        + `data-eff-amt="${index}" title="${text(titleKey)}" />`;
}

function effectRowHtml(
    def,
    effect,
    index,
    chip,
)
{
    const info = DescribeFeature(FeatureKind.effect, effect.op);
    const nameKey = editTable.directStackOps.rowNames[effect.op];
    const name = nameKey
        ? StudioText(nameKey)
        : effect.op;
    const title = EscapeHtml(FeatureTitleText(info));
    const prefix = text(RowText.effectPrefix);
    return `
        <span class="${FEATURE_LABEL_CLASS}" title="${title}">${prefix}<strong>${
            EscapeHtml(name)
        }</strong> ${InfoButtonHtml()}</span>
        <div class="${FEATURE_CONTROLS_CLASS}">
          ${chip}
          ${
              amountControlHtml(
                  def,
                  effect,
                  index,
              )
          }
          ${removeEffectButtonHtml(index)}
        </div>
        ${InfoLineHtml(info)}`;
}

function effectRowContent(
    def,
    effect,
    index,
    chip,
)
{
    if (effect.op === EffectOp.applyStatus)
    {
        return statusRowHtml(
            effect,
            index,
            chip,
        );
    }
    if (effect.op === EffectOp.grantCardCharge)
    {
        return chargeRowHtml(
            effect,
            index,
            chip,
        );
    }
    return effectRowHtml(
        def,
        effect,
        index,
        chip,
    );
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
        : StudioText(RowText.keywordMultiplier, { multiplier: weight.multiplier });
}

function labelOpenHtml(info)
{
    return `<span class="${FEATURE_LABEL_CLASS}" title="${EscapeHtml(FeatureTitleText(info))}">`;
}

function controlsHtml(chip, remove)
{
    return `<div class="${FEATURE_CONTROLS_CLASS}">${chip}${remove}</div>`;
}

function keywordRowHtml(
    keyword,
    index,
    chip,
)
{
    const info = DescribeFeature(FeatureKind.keyword, keyword);
    const note = `<span class="${MUTED_CLASS}">${EscapeHtml(keywordNote(keyword))}</span>`;
    const label = `${labelOpenHtml(info)}${text(RowText.keywordPrefix)}`
        + `<strong>${EscapeHtml(keyword)}</strong> ${note} ${InfoButtonHtml()}</span>`;
    const remove = removeButtonHtml(`data-rm-kw="${index}"`);
    return `${label}${controlsHtml(chip, remove)}${InfoLineHtml(info)}`;
}

function tagRowHtml(
    tag,
    chip,
    warning = '',
)
{
    const info = DescribeFeature(FeatureKind.tag, tag);
    const label = `${labelOpenHtml(info)}${text(RowText.tagPrefix)}`
        + `<strong>${EscapeHtml(tag)}</strong> ${InfoButtonHtml()}</span>`;
    const remove = removeButtonHtml(`data-rm-tag="${EscapeHtml(tag)}"`);
    const editable = WrapTagWeightChipHtml(tag, chip);
    return `${label}${controlsHtml(warning + editable, remove)}${InfoLineHtml(info)}`;
}

function appendFeatureRow(
    list,
    html,
    weightKey,
)
{
    const row = document.createElement(ROW_TAG);
    row.className = FEATURE_ROW_CLASS;
    row.innerHTML = html;
    if (weightKey)
    {
        row.setAttribute(WEIGHT_KEY_ATTRIBUTE, weightKey);
    }
    list.appendChild(row);
}

function appendEmptyNote(list)
{
    if (list.children.length)
    {
        return;
    }
    const empty = document.createElement(ROW_TAG);
    empty.className = MUTED_CLASS;
    empty.textContent = StudioText(RowText.empty);
    list.appendChild(empty);
}

function appendEffectRows(
    list,
    def,
    nextChip,
)
{
    (def.effects || []).forEach((effect, index) =>
    {
        if (effect.op === EffectOp.loseHp)
        {
            return;
        }
        const kind = effect.op === EffectOp.applyStatus
            ? FeatureKind.status
            : FeatureKind.effect;
        const warning = FeatureWarningHtml(def, {
            kind,
            key: effect.status ?? effect.op,
            effect,
        });
        appendFeatureRow(
            list,
            effectRowContent(
                def,
                effect,
                index,
                warning + nextChip(),
            ),
            EffectRowKey(effect),
        );
    });
}

function appendKeywordAndTagRows(
    list,
    def,
    nextChip,
)
{
    (def.keywords || []).forEach((keyword, index) =>
    {
        const warning = FeatureWarningHtml(def, {
            kind: FeatureKind.keyword,
            key: keyword,
        });
        appendFeatureRow(
            list,
            keywordRowHtml(
                keyword,
                index,
                warning + nextChip(),
            ),
            NamedWeightKey(keyword),
        );
    });
    ShownTagsOf(def).forEach(tag =>
    {
        const warning = FeatureWarningHtml(def, {
            kind: FeatureKind.tag,
            key: tag,
        });
        appendFeatureRow(
            list,
            tagRowHtml(
                tag,
                nextChip(),
                warning,
            ),
            NamedWeightKey(tag),
        );
    });
}

// Active features list (only what is on this card). Each row carries a score chip, in row order.
function renderFeatureList(def, sc)
{
    const list = byId(InspectorId.featureList);
    list.innerHTML = '';
    const chips = FeatureScoreChips(FeatureScoreRows(def, sc.face), sc.parts || {});
    let rowIndex = 0;
    const nextChip = () => ChipHtml(chips[rowIndex++]);
    appendEffectRows(
        list,
        def,
        nextChip,
    );
    appendKeywordAndTagRows(
        list,
        def,
        nextChip,
    );
    appendEmptyNote(list);
}

export function ShownTagsOf(def)
{
    return (def.tags || []).filter(tag =>
        !HIDDEN_TAG_PREFIXES.some(prefix => tag.startsWith(prefix))
    );
}

// options.sync marks a render of every view at once, which must not change what is inspected.
export function RenderInspector(options)
{
    if (IsWorkspaceOn())
    {
        // The workspace draws the card from its own inspector; the hidden sheet is not kept.
        StudioUi.workspaceInspectorUi?.refresh(options);
        return;
    }
    const def = SelectedCardDef();
    if (!def)
    {
        clearInspector();
        return;
    }
    StudioUi.cardEditorDockUi?.refreshEntity?.();
    RenderCardWithLayers(
        def,
        byId(InspectorId.preview),
        null,
        UpgradePreview.upgraded,
    );
    byId(InspectorId.sheetTitle).textContent = def.name || '';
    const sc = ScoreCardEntry(def);
    RenderScoreSummary(def, sc);
    renderUpgradeSummary(def);
    renderNameFields(def, sc);
    renderBasicsFields(def);
    renderOverrideFields(def);
    renderFeatureList(def, sc);
    RenderAddFeatureOptions();
    RenderUpgradeRows(def);
    RenderCardAppearances(def);
    RenderCardArtRows(def);
    RenderUpgradeSection(def);
    RenderCostChips(def, sc);
    RenderScoreParts(def, sc);
}
