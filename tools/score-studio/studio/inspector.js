// The card inspector: Card Basics, the scoring override and the Active Features rows with chips.
// The Add Feature list and search are addFeatureList.js.
import {
    CardMounts,
    TagCardView,
} from '../engineAdapter.js';
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import inspectorConfig from './inspector.json' with { type: 'json' };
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
import { TextGroup } from './kit/text.js';
import { FeatureKind } from './kit/features.js';
import {
    BarrierPoisePerStack,
    StatusLabel,
} from './statusLabels.js';
import {
    MaxAmountLimit,
    MaxStacksLimit,
} from './scoringRules.js';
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
const HIDDEN_TAG_PREFIXES = Object.freeze(inspectorConfig.hiddenTagPrefixes);
const InspectorId = Object.freeze({
    ...inspectorConfig.ids,
    costRule: CostRuleOutputId,
});
const HIDDEN_CLASS = inspectorConfig.classes.hidden;
const FEATURE_ROW_CLASS = inspectorConfig.classes.featureRow;
const ROW_TAG = inspectorConfig.rowTag;
const SUBCLASS_PREFIX = inspectorConfig.subclassPrefix;
const MUTED_CLASS = inspectorConfig.classes.muted;
const FEATURE_LABEL_CLASS = inspectorConfig.classes.featureLabel;
const FEATURE_CONTROLS_CLASS = inspectorConfig.classes.featureControls;
const REMOVE_BUTTON_CLASS = inspectorConfig.classes.removeButton;
const ENEMY_TARGET = inspectorConfig.targets.enemy;
const SELECTED_ATTRIBUTE = inspectorConfig.selectedAttribute;
const DEFAULT_CLASS = inspectorConfig.defaults.cardClass;
const DEFAULT_RARITY = inspectorConfig.defaults.rarity;
const EffectOp = Object.freeze(inspectorConfig.effectOps);
const SELF_TARGET = inspectorConfig.targets.self;
const SPELL_ABILITY = inspectorConfig.spellAbility;
const DEFAULT_STACKS = inspectorConfig.defaults.stacks;
const DEFAULT_AMOUNT = inspectorConfig.defaults.amount;
const rowText = TextGroup(inspectorConfig.textGroups.featureRows);
const targetText = TextGroup(inspectorConfig.textGroups.targets);
const upgradeText = TextGroup(inspectorConfig.textGroups.upgrades);
const CHARGE_FIELDS = Object.freeze(inspectorConfig.chargeFields);
const BUILDUP_FIELD = inspectorConfig.buildupField;

function text(entryOrKey, tokens)
{
    const rendered = typeof entryOrKey === 'function'
        ? entryOrKey(tokens)
        : StudioText(entryOrKey, tokens);
    return EscapeHtml(rendered);
}

function formulaHtml(tipEntry)
{
    return `<span class="${MUTED_CLASS}" title="${text(tipEntry)}">${text(rowText.formula)}</span>`;
}

// Status names come from statuses.json and features/*.json through the shared statusLabels module.
function statusDisplayName(status)
{
    return StatusLabel(status);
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
        ? upgradeText.subclassNote()
        : '';
    const names = hasUpgrades
        ? upgradeNames(def).join(upgradeText.separator())
        : '';
    summary.textContent = hasUpgrades
        ? upgradeText.line({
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
        text(rowText.remove)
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
            <option value="${ENEMY_TARGET}" ${enemySelected}>${text(rowText.targetEnemy)}</option>
            <option value="${SELF_TARGET}" ${selfSelected}>${text(targetText.self)}</option>
          </select>`;
}

// A formula-driven count has no number to edit.
function stacksControlHtml(effect, index)
{
    if (!isPlainNumber(effect.stacks))
    {
        return formulaHtml(rowText.stacksFormulaTip);
    }
    const stacks = EscapeHtml(SafeNum(effect.stacks, DEFAULT_STACKS));
    const maxStacks = EscapeHtml(MaxStacksLimit());
    return `<input type="number" min="1" max="${maxStacks}" value="${stacks}" `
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
            text(rowText.statusPrefix)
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
        CHARGE_FIELDS.map(field => [field, rowText.charge(field)]),
    );
    const status = effect.buildupStatus || rowText.charge.buildupFallback();
    labels[BUILDUP_FIELD] = rowText.charge.buildup({ status });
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
    const maxAmount = EscapeHtml(MaxAmountLimit());
    const input = `<input type="number" min="0" max="${maxAmount}" value="${value}" `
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
    const titleEntry = effect.abilityKind === SPELL_ABILITY
        ? rowText.nextSpellCharge
        : rowText.nextAttackCharge;
    const remove = removeEffectButtonHtml(index);
    return `<span class="${FEATURE_LABEL_CLASS}">${text(titleEntry)}</span>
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
        return formulaHtml(rowText.amountFormulaTip);
    }
    const directTip = editTable.directStackOps.tips[effect.op];
    const isDirectStacks = Boolean(directTip);
    const ownAmount = SafeNum(effect.amount, DEFAULT_AMOUNT);
    const shown = isDirectStacks
        ? ownAmount
        : (FaceAmountFor(def, index) ?? ownAmount);
    const titleSource = directTip ?? rowText.ownAmountTip;
    const titleTokens = isDirectStacks
        ? { poisePerStack: BarrierPoisePerStack() }
        : undefined;
    const maxAmount = EscapeHtml(MaxAmountLimit());
    return `<input type="number" min="0" max="${maxAmount}" value="${EscapeHtml(shown)}" `
        + `data-eff-amt="${index}" title="${text(titleSource, titleTokens)}" />`;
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
    const prefix = text(rowText.effectPrefix);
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
        : rowText.keywordMultiplier({ multiplier: weight.multiplier });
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
    const label = `${labelOpenHtml(info)}${text(rowText.keywordPrefix)}`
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
    const label = `${labelOpenHtml(info)}${text(rowText.tagPrefix)}`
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
    empty.textContent = rowText.empty();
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
        TagCardView(
            byId(InspectorId.preview),
            CardMounts.studioInspector,
        ),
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
