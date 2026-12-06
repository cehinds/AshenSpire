// The inspector's Score Breakdown: card property pills, score parts, the CP formula and Math table.
// It also draws the weight chips beside the Card Basics fields.
import breakdownConfig from './scoreBreakdown.json' with { type: 'json' };
import {
    CardCategories,
    ScoreCard,
    RankName,
    RankOf,
} from '../../../src/model/combatPower.js';
import { WithScoringLayers } from '../../../src/model/scoringLayers.js';
import { state } from './studioState.js';
import {
    Capitalise,
    EscapeHtml,
    SafeNum,
} from './studioCore.js';
import { DescribePartKey, FeatureTitleText } from './featureText.js';
import {
    SCHOOL_CATEGORIES,
    GetCardTarget,
    ActForRank,
} from './cardModel.js';
import { FormatScore, RoundedScore } from './inspectorScore.js';
import { COUNT_RULE_FALLBACKS } from './weightRows.js';
import { StudioText } from '../studioText.js';
import { TextGroup } from './kit/text.js';
import {
    AreaEnemyCount,
    AreaPartKey,
    PartsWithAreaSplit,
} from './scorePartsSplit.js';

// Each target's label text key; a target not listed shows its own name, capitalised.
const TARGET_LABELS = Object.freeze(breakdownConfig.targetLabels);
const breakdownText = TextGroup(breakdownConfig.textGroups.breakdown);
const mathText = TextGroup(breakdownConfig.textGroups.math);
const SINGLE_ENEMY_COUNT = breakdownConfig.singleEnemyCount;
const DEFAULT_AREA_TAG = breakdownConfig.defaultAreaTag;
const SINGLE_TARGET_TAG = breakdownConfig.singleTargetTag;
const TARGETING_TAG_PREFIXES = Object.freeze(breakdownConfig.targetingTagPrefixes);
// How many enemies an area card scores against when scoring.json sets no model.ENEMIES.
const DEFAULT_AREA_ENEMIES = breakdownConfig.defaultAreaEnemies;
// The rounds a status is valued over when scoring.json sets no model.R.
const DEFAULT_STATUS_ROUNDS = breakdownConfig.defaultStatusRounds;
const NeutralChoice = Object.freeze(breakdownConfig.neutralChoices);
const SCHOOL_CAMPS = Object.freeze(breakdownConfig.schoolCamps);
// The Card Basics fields that carry a weight chip, by the chip id's suffix.
const PropertyField = Object.freeze(breakdownConfig.propertyFields);
const PillTone = Object.freeze(breakdownConfig.pillTones);
const ChipTone = Object.freeze(breakdownConfig.chipTones);
const BreakdownKind = Object.freeze(breakdownConfig.breakdownKinds);
const PartKey = Object.freeze(breakdownConfig.partIds);
// The scoring.costs entry each cost part reads.
const COST_PART_KEYS = Object.freeze(breakdownConfig.costPartMap);
const AMOUNT_PARTS = new Set(breakdownConfig.amountParts);
const FIELD_SCORE_PREFIX = breakdownConfig.fieldScorePrefix;
const SCORE_PARTS_LIST_ID = breakdownConfig.ids.scorePartsList;
const BREAKDOWN_FORMULA_ID = breakdownConfig.ids.breakdownFormula;
const CATEGORY_PART_PREFIX = breakdownConfig.categoryPartPrefix;
const ENEMY_TARGET = breakdownConfig.enemyTarget;
const Symbols = Object.freeze(breakdownConfig.symbols);
const BreakdownClass = Object.freeze(breakdownConfig.classes);

/** The points the rarity takes off the raw score (0 for none), as CombatPower takes them off. */
export function RarityDiscountOf(rarity, scoringRef = state.scoring)
{
    return rarityDiscount(rarity, scoringRef);
}

function rarityDiscount(rarity, scoringRef = state.scoring)
{
    // Same lookup as CombatPower, layers included: rarity.discount wins over items.rarityDiscount.
    const layered = WithScoringLayers(scoringRef);
    const discounts = {
        ...(layered.items?.rarityDiscount || {}),
        ...(layered.rarity?.discount || {}),
    };
    return SafeNum(discounts[rarity], 0);
}

// The unrounded sum of a score's parts, so a chip's points add up with the part chips.
function partsTotal(scored)
{
    return Object.values(scored.parts).reduce((total, value) => total + value, 0);
}

// How much one card property moves the raw score: rescore a copy with it neutral and subtract.
// Zero means ScoreCard does not read that property.
function rawScoreDelta(face, neutralize)
{
    const neutral = {
        ...face,
        tags: [...face.tags],
        kw: [...face.kw],
        statuses: face.statuses.map(status => [...status]),
    };
    neutralize(neutral);
    return partsTotal(ScoreCard(face, state.scoring)) - partsTotal(ScoreCard(neutral, state.scoring));
}

function pillTone(value)
{
    if (value === null)
    {
        return PillTone.zero;
    }
    if (value > 0)
    {
        return PillTone.positive;
    }
    return value < 0
        ? PillTone.negative
        : PillTone.zero;
}

function breakdownPill(
    text,
    value,
    title,
)
{
    const titleText = EscapeHtml(title || '');
    const toneClass = `${BreakdownClass.partPill} ${pillTone(value)}`;
    return `<span class="${toneClass}" title="${titleText}">${EscapeHtml(text)}</span>`;
}

function signedDelta(value)
{
    return value === 0
        ? Symbols.zeroDelta
        : FormatScore(value);
}

function areaTagOf(scoring)
{
    return scoring.cardModel?.areaTag || DEFAULT_AREA_TAG;
}

function rarityScoreRow(scored)
{
    const discount = rarityDiscount(scored.rarity);
    const value = discount
        ? -discount
        : 0;
    return {
        field: PropertyField.rarity,
        label: Capitalise(scored.rarity),
        value,
        text: signedDelta(value),
        title: breakdownText.rarityTitle({ discount }),
    };
}

function targetLabel(target)
{
    return Object.hasOwn(TARGET_LABELS, target)
        ? StudioText(TARGET_LABELS[target])
        : Capitalise(target);
}

// An all-enemies card's chip is the same points as its separate All enemies part.
function targetScoreRow(def, scored)
{
    const face = scored.face;
    const scoring = state.scoring;
    const target = GetCardTarget(def);
    const isArea = face.tags.includes(areaTagOf(scoring));
    const targetDelta = isArea
        ? PartsWithAreaSplit(scored, scoring)[AreaPartKey] || 0
        : rawScoreDelta(face, neutral =>
        {
            neutral.tags = neutral.tags.filter(tag =>
                !TARGETING_TAG_PREFIXES.some(prefix => tag.startsWith(prefix))
            );
            neutral.tags.push(SINGLE_TARGET_TAG);
        });
    const titleEntry = targetDelta
        ? breakdownText.targetChanged
        : breakdownText.targetSame;
    return {
        field: PropertyField.target,
        label: targetLabel(target),
        count: isArea
            ? scoring.model?.ENEMIES ?? DEFAULT_AREA_ENEMIES
            : null,
        value: targetDelta,
        text: signedDelta(targetDelta),
        title: titleEntry(),
    };
}

function neutralizeClass(neutral)
{
    neutral.cls = NeutralChoice.cardClass;
}

function typeNeutralizer(categories)
{
    return neutral =>
    {
        neutral.type = NeutralChoice.type;
        neutral.categories = [
            ...categories.slice(0, -1),
            NeutralChoice.type,
        ];
    };
}

function campNeutralizer(categories)
{
    return neutral =>
    {
        neutral.camp = NeutralChoice.camp;
        neutral.magicShare = 0;
        const otherCategories = categories.filter(category =>
            !SCHOOL_CATEGORIES.includes(category)
        );
        neutral.categories = [
            NeutralChoice.school,
            ...otherCategories,
        ];
    };
}

// Each [field, label, neutralize] the Card row rescores against its neutral choice.
function neutralProperties(face)
{
    const categories = CardCategories(face);
    const campLabel = categories
        .filter(category => SCHOOL_CAMPS.includes(category))
        .map(Capitalise)
        .join(breakdownText.campSeparator());
    return [
        [
            PropertyField.cardClass,
            Capitalise(face.cls),
            neutralizeClass,
        ],
        [
            PropertyField.type,
            Capitalise(categories.at(-1)),
            typeNeutralizer(categories),
        ],
        [
            PropertyField.camp,
            campLabel,
            campNeutralizer(categories),
        ],
    ];
}

function neutralPropertyRow(face, [
    field,
    label,
    neutralize,
])
{
    const delta = rawScoreDelta(face, neutralize);
    const titleEntry = delta
        ? breakdownText.neutralChanged
        : breakdownText.noScoreEffect;
    return {
        field,
        label,
        value: delta,
        text: signedDelta(delta),
        title: titleEntry(),
    };
}

// What each card property does to the score, for the "Card" row and the Card Basics chips.
// count is the "×N" targets of an area card.
function cardPropertyScores(def, scored)
{
    const face = scored.face;
    const rows = [
        rarityScoreRow(scored),
        targetScoreRow(def, scored),
    ];
    for (const property of neutralProperties(face))
    {
        rows.push(neutralPropertyRow(face, property));
    }
    return rows;
}

function propertyPillText(row)
{
    if (!row.count)
    {
        return breakdownText.pill({
            label: row.label,
            score: row.text,
        });
    }
    return breakdownText.pillCounted({
        label: row.label,
        count: row.count,
        score: row.text,
    });
}

function cardBreakdownPills(
    def,
    scored,
    propertyScores = cardPropertyScores(def, scored),
)
{
    const pills = propertyScores.map(row =>
        breakdownPill(
            propertyPillText(row),
            row.value,
            row.title,
        )
    );
    if (scored.overridden)
    {
        const text = breakdownText.override({
            rank: RankName(scored.rank),
            cp: scored.cp,
        });
        pills.push(breakdownPill(
            text,
            null,
            breakdownText.overrideTitle(),
        ));
    }
    return pills.join('');
}

function chipTone(value)
{
    if (value > 0)
    {
        return ChipTone.positive;
    }
    return value < 0
        ? ChipTone.negative
        : ChipTone.zero;
}

function fieldChipCountHtml(row)
{
    return row.count
        ? `<span class="${BreakdownClass.featureCount}">${Symbols.times}${
            EscapeHtml(row.count)
        }</span>`
        : '';
}

// Weight chips beside Rarity, Target, Camp, Card Type and Class, in the cost chips' style.
function renderFieldChips(
    def,
    scored,
    propertyScores = cardPropertyScores(def, scored),
)
{
    for (const row of propertyScores)
    {
        const chipElement = document.getElementById(`${FIELD_SCORE_PREFIX}${row.field}`);
        if (!chipElement)
        {
            continue;
        }
        chipElement.className = `${BreakdownClass.featureScore} ${chipTone(row.value)}`;
        chipElement.title = breakdownText.chipTitle({
            label: row.label,
            score: row.text,
            title: row.title,
        });
        const totalHtml = `<span class="${BreakdownClass.featureTotal}">${
            EscapeHtml(row.text)
        }</span>`;
        chipElement.innerHTML = `${fieldChipCountHtml(row)}${totalHtml}`;
    }
}

function wasRankText(def, scored)
{
    const baseRank = state.baselineRanks[def.id];
    const shifted = baseRank !== undefined && baseRank !== scored.rank;
    return shifted
        ? breakdownText.wasRank({ rank: RankName(baseRank) })
        : '';
}

function rankPillHtml(def, scored)
{
    const wasText = wasRankText(def, scored);
    const rankTitle = EscapeHtml(`${ActForRank(scored.rank)}${wasText}`);
    const rank = breakdownText.rankPill({
        rank: RankName(scored.rank),
        cp: scored.cp,
    });
    const pillText = EscapeHtml(`${rank}${wasText}`);
    return `<span class="${BreakdownClass.rankPill}" title="${rankTitle}">${pillText}</span>`;
}

// A category that multiplies the positive score shows its multiplier beside its points.
function multiplierLabel(key)
{
    const category = key.startsWith(CATEGORY_PART_PREFIX)
        ? key.slice(CATEGORY_PART_PREFIX.length)
        : null;
    const weight = state.scoring.categories?.[category];
    return weight?.multiplier
        ? breakdownText.multiplierPart({
            part: key,
            weight: weight.weight,
        })
        : key;
}

function partLabelAndTitle(scored, key)
{
    if (key === AreaPartKey)
    {
        const count = AreaEnemyCount(state.scoring);
        return {
            label: breakdownText.areaPart({ count }),
            title: breakdownText.areaPartTitle({ count }),
        };
    }
    return {
        label: multiplierLabel(key),
        title: FeatureTitleText(DescribePartKey(key)),
    };
}

/** The Score Breakdown's words for a part: { label, title }, the area share included. */
export function PartLabelAndTitle(scored, key)
{
    return partLabelAndTitle(scored, key);
}

function partPillsHtml(scored)
{
    return Object.entries(scored.parts || {})
        .map(([key, value]) =>
        {
            const { label, title } = partLabelAndTitle(scored, key);
            const text = breakdownText.partPill({
                part: label,
                score: FormatScore(value),
            });
            return breakdownPill(
                text,
                RoundedScore(value),
                title,
            );
        })
        .join('');
}

// Every part that moves the score, in order; a part that rounds to zero is left out of the line.
function partsSumText(scored)
{
    return Object.entries(scored.parts || {})
        .filter(([, value]) => RoundedScore(value) !== 0)
        .map(([key, value]) => breakdownText.partTerm({
            part: partLabelAndTitle(scored, key).label,
            score: FormatScore(value),
        }))
        .join(breakdownText.partTermSeparator());
}

function cpFormulaText(scored)
{
    const discount = rarityDiscount(scored.rarity);
    const raw = ScoreCard(scored.face, state.scoring).raw;
    const sum = partsSumText(scored);
    const baseCp = raw - discount;
    const tokens = {
        sum,
        raw,
        discount,
        cp: baseCp,
        rank: RankName(RankOf(baseCp, state.scoring)),
        overrideCp: scored.cp,
        overrideRank: RankName(scored.rank),
    };
    const withSum = scored.overridden
        ? breakdownText.formulaOverriddenSum
        : breakdownText.formulaSum;
    const entry = sum
        ? withSum
        : scored.overridden
            ? breakdownText.formulaOverridden
            : breakdownText.formula;
    return entry(tokens);
}

function breakdownRowHtml(
    kind,
    labelEntry,
    pillsHtml,
)
{
    const label = EscapeHtml(labelEntry());
    const labelHtml = `<span class="${BreakdownClass.breakdownLabel}">${label}</span>`;
    return `<div class="${BreakdownClass.breakdownRow}" data-breakdown="${kind}">`
        + `${labelHtml}${pillsHtml}</div>`;
}

function noPartsHtml()
{
    return `<span class="${BreakdownClass.muted}">${EscapeHtml(breakdownText.none())}</span>`;
}

function costFormula(
    face,
    cost,
    unit,
)
{
    const entry = cost.multiplier === true
        ? mathText.costPositive
        : mathText.cost;
    return entry({
        amount: face[unit.toLowerCase()],
        unit,
        weight: cost.weight,
    });
}

function areaNote(area)
{
    return area > SINGLE_ENEMY_COUNT
        ? mathText.area({ count: area })
        : '';
}

function categoryFormula(scoring, key)
{
    const category = key.slice(CATEGORY_PART_PREFIX.length);
    const weight = scoring.categories?.[category];
    if (weight?.multiplier)
    {
        return mathText.categoryMultiplier({ weight: weight.weight });
    }
    return mathText.categoryFlat({ category: Capitalise(category) });
}

function keywordFormula(keyword)
{
    if (keyword.flat !== undefined)
    {
        return mathText.keywordFlat({ value: keyword.flat });
    }
    return mathText.keywordMultiplier({ value: keyword.multiplier });
}

function featureFormula(
    scoring,
    key,
    area,
)
{
    const keyword = scoring.keywords?.[key];
    if (keyword)
    {
        return keywordFormula(keyword);
    }
    const status = scoring.statuses?.[key];
    if (!status)
    {
        return mathText.weight();
    }
    const statusArea = status.target === ENEMY_TARGET
        ? areaNote(area)
        : '';
    return mathText.status({
        rounds: scoring.model?.R || DEFAULT_STATUS_ROUNDS,
        area: statusArea,
    });
}

// Damage and Block print the final amount, the authored one and the weight per unit.
function authoredFormula(
    finalAmount,
    authored,
    effectWeight,
    area,
)
{
    return mathText.authored({
        final: finalAmount,
        authored,
        weight: effectWeight.weight,
        per: effectWeight.per,
        area,
    });
}

function amountFormula(
    face,
    scoring,
    key,
    area,
)
{
    const effects = scoring.effects;
    if (key === PartKey.damage)
    {
        const authored = face._meta?.authoredDmg ?? face.dmg;
        return authoredFormula(
            face.dmg,
            authored,
            effects.damage,
            areaNote(area),
        );
    }
    if (key === PartKey.block)
    {
        const authored = face._meta?.authoredBlk ?? face.blk;
        return authoredFormula(
            face.blk,
            authored,
            effects.block,
            '',
        );
    }
    return mathText.poise({
        amount: face.poise,
        weight: effects.poiseDamage.weight,
        per: effects.poiseDamage.per,
        area: areaNote(area),
    });
}

function countRuleFormula(scoring, key)
{
    if (key === PartKey.effectCount)
    {
        const weight = scoring.effectCount?.weight ?? COUNT_RULE_FALLBACKS.effectCount;
        return mathText.effectCount({ weight });
    }
    const weight = scoring.drawbackCount?.weight ?? COUNT_RULE_FALLBACKS.drawbackCount;
    return mathText.drawbackCount({ weight });
}

// The formula behind one score part, as the Math table prints it.
function partFormula(
    scored,
    key,
    area,
)
{
    const scoring = state.scoring;
    if (Object.hasOwn(COST_PART_KEYS, key))
    {
        return costFormula(
            scored.face,
            scoring.costs[COST_PART_KEYS[key]],
            key,
        );
    }
    if (AMOUNT_PARTS.has(key))
    {
        return amountFormula(
            scored.face,
            scoring,
            key,
            area,
        );
    }
    if (key.startsWith(CATEGORY_PART_PREFIX))
    {
        return categoryFormula(scoring, key);
    }
    if (key === PartKey.effectCount || key === PartKey.drawbackCount)
    {
        return countRuleFormula(scoring, key);
    }
    return featureFormula(
        scoring,
        key,
        area,
    );
}

// Each part is scored against one enemy; the all-enemies points are the part of their own.
function partFormulaText(scored, key)
{
    if (key === AreaPartKey)
    {
        return mathText.areaPart({ count: mathAreaCount(scored) });
    }
    return partFormula(
        scored,
        key,
        SINGLE_ENEMY_COUNT,
    );
}

function mathRowHtml(
    scored,
    key,
    value,
)
{
    const rounded = RoundedScore(SafeNum(value, 0));
    const tone = rounded >= 0
        ? PillTone.positive
        : PillTone.negative;
    const sign = rounded > 0
        ? Symbols.plus
        : '';
    const formula = EscapeHtml(partFormulaText(scored, key));
    const { label } = partLabelAndTitle(scored, key);
    const formulaCell = `<td class="${BreakdownClass.formulaCell}">${formula}</td>`;
    const numCell = `<td class="${BreakdownClass.numCell} ${tone}">${sign}${EscapeHtml(rounded)}</td>`;
    return `<tr><td>${EscapeHtml(label)}</td>${formulaCell}${numCell}</tr>`;
}

function mathAreaCount(scored)
{
    const scoring = state.scoring;
    const isArea = (scored.face.tags || []).includes(areaTagOf(scoring));
    return isArea
        ? (scoring.model?.ENEMIES || DEFAULT_AREA_ENEMIES)
        : SINGLE_ENEMY_COUNT;
}

function mathTotalRowHtml(
    rowClass,
    labelEntry,
    formula,
    cellClass,
    cellValue,
)
{
    const label = EscapeHtml(labelEntry());
    const formulaHtml = EscapeHtml(formula);
    const cells = `<td>${label}</td><td class="${BreakdownClass.formulaCell}">${formulaHtml}</td>`
        + `<td class="${cellClass}">${cellValue}</td>`;
    return `<tr${rowClass}>${cells}</tr>`;
}

function cpCellText(scored)
{
    const override = scored.overridden
        ? mathText.override()
        : '';
    return mathText.cpCell({
        rank: RankName(scored.rank),
        act: ActForRank(scored.rank),
        override,
    });
}

function mathTotalsHtml(scored, discount)
{
    const discountText = discount
        ? `${Symbols.minus}${EscapeHtml(discount)}`
        : Symbols.zero;
    const rarityText = mathText.rarityCell({
        rarity: scored.rarity,
        discount,
    });
    return [
        mathTotalRowHtml(
            BreakdownClass.totalRow,
            mathText.rawScore,
            mathText.roundedSum(),
            BreakdownClass.numCell,
            EscapeHtml(scored.raw),
        ),
        mathTotalRowHtml(
            '',
            mathText.rarityDiscount,
            rarityText,
            BreakdownClass.numNegCell,
            discountText,
        ),
        mathTotalRowHtml(
            BreakdownClass.totalRow,
            mathText.cp,
            cpCellText(scored),
            BreakdownClass.numCell,
            EscapeHtml(scored.cp),
        ),
    ].join(Symbols.mathRowBreak);
}

// Every scoring term with the formula behind it, then raw score, rarity discount and CP.
function scoreMathTableHtml(scored)
{
    const discount = rarityDiscount(scored.rarity);
    const rowsHtml = Object.entries(scored.parts || {})
        .map(([key, value]) =>
            mathRowHtml(
                scored,
                key,
                value,
            )
        )
        .join('');
    return `<table class="${BreakdownClass.mathTable}"><tbody>
    ${rowsHtml}
    ${mathTotalsHtml(scored, discount)}
  </tbody></table>`;
}

export function RenderScoreParts(def, fullScored)
{
    const scored = {
        ...fullScored,
        parts: PartsWithAreaSplit(fullScored, state.scoring),
    };
    const partsElement = document.getElementById(SCORE_PARTS_LIST_ID);
    const propertyScores = cardPropertyScores(def, scored);
    renderFieldChips(
        def,
        scored,
        propertyScores,
    );
    const cardPills = cardBreakdownPills(
        def,
        scored,
        propertyScores,
    );
    const partPills = partPillsHtml(scored) || noPartsHtml();
    const mathLabel = EscapeHtml(breakdownText.math());
    const formula = EscapeHtml(cpFormulaText(scored));
    partsElement.innerHTML = `
    ${rankPillHtml(def, scored)}
    ${
        breakdownRowHtml(
            BreakdownKind.card,
            breakdownText.cardRow,
            cardPills,
        )
    }
    ${
        breakdownRowHtml(
            BreakdownKind.parts,
            breakdownText.partsRow,
            partPills,
        )
    }
    <div class="${BreakdownClass.breakdownFormula}" id="${BREAKDOWN_FORMULA_ID}">${formula}</div>
    <details class="${BreakdownClass.breakdownMath}"><summary>${mathLabel}</summary>${
        scoreMathTableHtml(scored)
    }</details>`;
}
