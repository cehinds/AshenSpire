// The inspector's Score Breakdown: card property pills, score parts, the CP formula and Math table.
// It also draws the weight chips beside the Card Basics fields.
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
import {
    AreaEnemyCount,
    AreaPartKey,
    PartsWithAreaSplit,
} from './scorePartsSplit.js';

// Each target's label text key; a target not listed shows its own name, capitalised.
const TARGET_LABELS = Object.freeze({
    enemy: 'weightsTab.breakdownTargets.enemy',
    allEnemies: 'weightsTab.breakdownTargets.allEnemies',
    randomEnemy: 'weightsTab.breakdownTargets.randomEnemy',
    self: 'cardsTab.targets.self',
    ally: 'weightsTab.breakdownTargets.ally',
    allAllies: 'weightsTab.breakdownTargets.allAllies',
});
const BreakdownText = Object.freeze({
    noScoreEffect: 'weightsTab.breakdown.noScoreEffect',
    rarityTitle: 'weightsTab.breakdown.rarityTitle',
    targetChanged: 'weightsTab.breakdown.targetChanged',
    targetSame: 'weightsTab.breakdown.targetSame',
    neutralChanged: 'weightsTab.breakdown.neutralChanged',
    campSeparator: 'weightsTab.breakdown.campSeparator',
    pill: 'weightsTab.breakdown.pill',
    pillCounted: 'weightsTab.breakdown.pillCounted',
    override: 'weightsTab.breakdown.override',
    overrideTitle: 'weightsTab.breakdown.overrideTitle',
    chipTitle: 'weightsTab.breakdown.chipTitle',
    wasRank: 'weightsTab.breakdown.wasRank',
    rankPill: 'weightsTab.breakdown.rankPill',
    partPill: 'weightsTab.breakdown.partPill',
    formula: 'weightsTab.breakdown.formula',
    formulaOverridden: 'weightsTab.breakdown.formulaOverridden',
    formulaSum: 'weightsTab.breakdown.formulaSum',
    formulaOverriddenSum: 'weightsTab.breakdown.formulaOverriddenSum',
    partTerm: 'weightsTab.breakdown.partTerm',
    partTermSeparator: 'weightsTab.breakdown.partTermSeparator',
    cardRow: 'weightsTab.breakdown.cardRow',
    partsRow: 'weightsTab.breakdown.partsRow',
    none: 'weightsTab.breakdown.none',
    math: 'weightsTab.breakdown.math',
    areaPart: 'weightsTab.breakdown.areaPart',
    multiplierPart: 'weightsTab.breakdown.multiplierPart',
    areaPartTitle: 'weightsTab.breakdown.areaPartTitle',
});
const MathText = Object.freeze({
    cost: 'weightsTab.breakdownMath.cost',
    costPositive: 'weightsTab.breakdownMath.costPositive',
    area: 'weightsTab.breakdownMath.area',
    categoryMultiplier: 'weightsTab.breakdownMath.categoryMultiplier',
    categoryFlat: 'weightsTab.breakdownMath.categoryFlat',
    keywordFlat: 'weightsTab.breakdownMath.keywordFlat',
    keywordMultiplier: 'weightsTab.breakdownMath.keywordMultiplier',
    status: 'weightsTab.breakdownMath.status',
    weight: 'weightsTab.breakdownMath.weight',
    authored: 'weightsTab.breakdownMath.authored',
    poise: 'weightsTab.breakdownMath.poise',
    effectCount: 'weightsTab.breakdownMath.effectCount',
    drawbackCount: 'weightsTab.breakdownMath.drawbackCount',
    rawScore: 'weightsTab.breakdownMath.rawScore',
    roundedSum: 'weightsTab.breakdownMath.roundedSum',
    rarityDiscount: 'weightsTab.breakdownMath.rarityDiscount',
    rarityCell: 'weightsTab.breakdownMath.rarityCell',
    cp: 'weightsTab.breakdownMath.cp',
    cpCell: 'weightsTab.breakdownMath.cpCell',
    override: 'weightsTab.breakdownMath.override',
    areaPart: 'weightsTab.breakdownMath.areaPart',
});
const SINGLE_ENEMY_COUNT = 1;
const DEFAULT_AREA_TAG = 'targeting:area';
const SINGLE_TARGET_TAG = 'targeting:single';
const TARGETING_TAG_PREFIXES = Object.freeze([
    'targeting:',
    'targeting.',
]);
// How many enemies an area card scores against when scoring.json sets no model.ENEMIES.
const DEFAULT_AREA_ENEMIES = 2;
// The rounds a status is valued over when scoring.json sets no model.R.
const DEFAULT_STATUS_ROUNDS = 3;
const NeutralChoice = Object.freeze({
    cardClass: 'colorless',
    type: 'skill',
    camp: 'physical',
    school: 'martial',
});
const SCHOOL_CAMPS = Object.freeze([
    'martial',
    'magic',
]);
// The Card Basics fields that carry a weight chip, by the chip id's suffix.
const PropertyField = Object.freeze({
    rarity: 'rarity',
    target: 'target',
    cardClass: 'class',
    type: 'type',
    camp: 'camp',
});
const PillTone = Object.freeze({
    positive: 'pos',
    negative: 'neg',
    zero: 'zero',
});
const ChipTone = Object.freeze({
    positive: 'is-pos',
    negative: 'is-neg',
    zero: 'is-zero',
});
const BreakdownKind = Object.freeze({
    card: 'card',
    parts: 'parts',
});
const PartKey = Object.freeze({
    sp: 'SP',
    mp: 'MP',
    damage: 'damage',
    block: 'block',
    poise: 'poise',
    effectCount: 'effect count',
    drawbackCount: 'drawback count',
});
// The scoring.costs entry each cost part reads.
const COST_PART_KEYS = Object.freeze({
    [PartKey.sp]: 'sp',
    [PartKey.mp]: 'mp',
});
const AMOUNT_PARTS = new Set([
    PartKey.damage,
    PartKey.block,
    PartKey.poise,
]);
const FIELD_SCORE_PREFIX = 'field-score-';
const SCORE_PARTS_LIST_ID = 'score-parts-list';
const CATEGORY_PART_PREFIX = 'category:';
const ENEMY_TARGET = 'enemy';
const ZERO_DELTA = '±0';
const MINUS_SIGN = '−';
const PLUS_SIGN = '+';
const ZERO_TEXT = '0';
const MATH_ROW_BREAK = '\n    ';
const TOTAL_ROW_CLASS = ' class="total"';
const MUTED_CLASS = 'studio-muted';
const PART_PILL_CLASS = 'part-pill';
const RANK_PILL_CLASS = 'part-pill rank-pill';
const FEATURE_SCORE_CLASS = 'feature-score';
const FEATURE_COUNT_CLASS = 'feature-count';
const FEATURE_TOTAL_CLASS = 'feature-total';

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
    const toneClass = `${PART_PILL_CLASS} ${pillTone(value)}`;
    return `<span class="${toneClass}" title="${titleText}">${EscapeHtml(text)}</span>`;
}

function signedDelta(value)
{
    return value === 0
        ? ZERO_DELTA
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
        title: StudioText(BreakdownText.rarityTitle, { discount }),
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
    const titleKey = targetDelta
        ? BreakdownText.targetChanged
        : BreakdownText.targetSame;
    return {
        field: PropertyField.target,
        label: targetLabel(target),
        count: isArea
            ? scoring.model?.ENEMIES ?? DEFAULT_AREA_ENEMIES
            : null,
        value: targetDelta,
        text: signedDelta(targetDelta),
        title: StudioText(titleKey),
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
        .join(StudioText(BreakdownText.campSeparator));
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
    const titleKey = delta
        ? BreakdownText.neutralChanged
        : BreakdownText.noScoreEffect;
    return {
        field,
        label,
        value: delta,
        text: signedDelta(delta),
        title: StudioText(titleKey),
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
        return StudioText(BreakdownText.pill, {
            label: row.label,
            score: row.text,
        });
    }
    return StudioText(BreakdownText.pillCounted, {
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
        const text = StudioText(BreakdownText.override, {
            rank: RankName(scored.rank),
            cp: scored.cp,
        });
        pills.push(breakdownPill(
            text,
            null,
            StudioText(BreakdownText.overrideTitle),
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
        ? `<span class="${FEATURE_COUNT_CLASS}">×${EscapeHtml(row.count)}</span>`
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
        chipElement.className = `${FEATURE_SCORE_CLASS} ${chipTone(row.value)}`;
        chipElement.title = StudioText(BreakdownText.chipTitle, {
            label: row.label,
            score: row.text,
            title: row.title,
        });
        const totalHtml = `<span class="${FEATURE_TOTAL_CLASS}">${EscapeHtml(row.text)}</span>`;
        chipElement.innerHTML = `${fieldChipCountHtml(row)}${totalHtml}`;
    }
}

function wasRankText(def, scored)
{
    const baseRank = state.baselineRanks[def.id];
    const shifted = baseRank !== undefined && baseRank !== scored.rank;
    return shifted
        ? StudioText(BreakdownText.wasRank, { rank: RankName(baseRank) })
        : '';
}

function rankPillHtml(def, scored)
{
    const wasText = wasRankText(def, scored);
    const rankTitle = EscapeHtml(`${ActForRank(scored.rank)}${wasText}`);
    const rank = StudioText(BreakdownText.rankPill, {
        rank: RankName(scored.rank),
        cp: scored.cp,
    });
    const pillText = EscapeHtml(`${rank}${wasText}`);
    return `<span class="${RANK_PILL_CLASS}" title="${rankTitle}">${pillText}</span>`;
}

// A category that multiplies the positive score shows its multiplier beside its points.
function multiplierLabel(key)
{
    const category = key.startsWith(CATEGORY_PART_PREFIX)
        ? key.slice(CATEGORY_PART_PREFIX.length)
        : null;
    const weight = state.scoring.categories?.[category];
    return weight?.multiplier
        ? StudioText(BreakdownText.multiplierPart, {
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
            label: StudioText(BreakdownText.areaPart, { count }),
            title: StudioText(BreakdownText.areaPartTitle, { count }),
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
            const text = StudioText(BreakdownText.partPill, {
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
        .map(([key, value]) => StudioText(BreakdownText.partTerm, {
            part: partLabelAndTitle(scored, key).label,
            score: FormatScore(value),
        }))
        .join(StudioText(BreakdownText.partTermSeparator));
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
        ? BreakdownText.formulaOverriddenSum
        : BreakdownText.formulaSum;
    const key = sum
        ? withSum
        : scored.overridden
            ? BreakdownText.formulaOverridden
            : BreakdownText.formula;
    return StudioText(key, tokens);
}

function breakdownRowHtml(
    kind,
    labelKey,
    pillsHtml,
)
{
    const label = EscapeHtml(StudioText(labelKey));
    const labelHtml = `<span class="breakdown-label">${label}</span>`;
    return `<div class="breakdown-row" data-breakdown="${kind}">${labelHtml}${pillsHtml}</div>`;
}

function noPartsHtml()
{
    return `<span class="${MUTED_CLASS}">${EscapeHtml(StudioText(BreakdownText.none))}</span>`;
}

function costFormula(
    face,
    cost,
    unit,
)
{
    const key = cost.multiplier === true
        ? MathText.costPositive
        : MathText.cost;
    return StudioText(key, {
        amount: face[unit.toLowerCase()],
        unit,
        weight: cost.weight,
    });
}

function areaNote(area)
{
    return area > 1
        ? StudioText(MathText.area, { count: area })
        : '';
}

function categoryFormula(scoring, key)
{
    const category = key.slice(CATEGORY_PART_PREFIX.length);
    const weight = scoring.categories?.[category];
    if (weight?.multiplier)
    {
        return StudioText(MathText.categoryMultiplier, { weight: weight.weight });
    }
    return StudioText(MathText.categoryFlat, { category: Capitalise(category) });
}

function keywordFormula(keyword)
{
    if (keyword.flat !== undefined)
    {
        return StudioText(MathText.keywordFlat, { value: keyword.flat });
    }
    return StudioText(MathText.keywordMultiplier, { value: keyword.multiplier });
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
        return StudioText(MathText.weight);
    }
    const statusArea = status.target === ENEMY_TARGET
        ? areaNote(area)
        : '';
    return StudioText(MathText.status, {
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
    return StudioText(MathText.authored, {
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
    return StudioText(MathText.poise, {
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
        return StudioText(MathText.effectCount, { weight });
    }
    const weight = scoring.drawbackCount?.weight ?? COUNT_RULE_FALLBACKS.drawbackCount;
    return StudioText(MathText.drawbackCount, { weight });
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
        return StudioText(MathText.areaPart, { count: mathAreaCount(scored) });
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
        ? PLUS_SIGN
        : '';
    const formula = EscapeHtml(partFormulaText(scored, key));
    const { label } = partLabelAndTitle(scored, key);
    return `<tr><td>${EscapeHtml(label)}</td><td class="formula">${formula}</td>`
        + `<td class="num ${tone}">${sign}${EscapeHtml(rounded)}</td></tr>`;
}

function mathAreaCount(scored)
{
    const scoring = state.scoring;
    const isArea = (scored.face.tags || []).includes(areaTagOf(scoring));
    return isArea
        ? (scoring.model?.ENEMIES || DEFAULT_AREA_ENEMIES)
        : 1;
}

// valueCell is the value cell's class attribute value, quotes included, then the value.
function mathTotalRowHtml(
    rowClass,
    labelKey,
    formula,
    valueCell,
)
{
    const label = EscapeHtml(StudioText(labelKey));
    const formulaHtml = EscapeHtml(formula);
    const cells = `<td>${label}</td><td class="formula">${formulaHtml}</td>`
        + `<td class=${valueCell}</td>`;
    return `<tr${rowClass}>${cells}</tr>`;
}

function cpCellText(scored)
{
    const override = scored.overridden
        ? StudioText(MathText.override)
        : '';
    return StudioText(MathText.cpCell, {
        rank: RankName(scored.rank),
        act: ActForRank(scored.rank),
        override,
    });
}

function mathTotalsHtml(scored, discount)
{
    const discountText = discount
        ? `${MINUS_SIGN}${EscapeHtml(discount)}`
        : ZERO_TEXT;
    const rarityText = StudioText(MathText.rarityCell, {
        rarity: scored.rarity,
        discount,
    });
    return [
        mathTotalRowHtml(
            TOTAL_ROW_CLASS,
            MathText.rawScore,
            StudioText(MathText.roundedSum),
            `"num">${EscapeHtml(scored.raw)}`,
        ),
        mathTotalRowHtml(
            '',
            MathText.rarityDiscount,
            rarityText,
            `"num neg">${discountText}`,
        ),
        mathTotalRowHtml(
            TOTAL_ROW_CLASS,
            MathText.cp,
            cpCellText(scored),
            `"num">${EscapeHtml(scored.cp)}`,
        ),
    ].join(MATH_ROW_BREAK);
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
    return `<table class="score-math-table"><tbody>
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
    const mathLabel = EscapeHtml(StudioText(BreakdownText.math));
    const formula = EscapeHtml(cpFormulaText(scored));
    partsElement.innerHTML = `
    ${rankPillHtml(def, scored)}
    ${
        breakdownRowHtml(
            BreakdownKind.card,
            BreakdownText.cardRow,
            cardPills,
        )
    }
    ${
        breakdownRowHtml(
            BreakdownKind.parts,
            BreakdownText.partsRow,
            partPills,
        )
    }
    <div class="breakdown-formula" id="breakdown-formula">${formula}</div>
    <details class="breakdown-math"><summary>${mathLabel}</summary>${
        scoreMathTableHtml(scored)
    }</details>`;
}
