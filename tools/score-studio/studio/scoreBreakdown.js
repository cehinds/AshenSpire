// The inspector's Score Breakdown: what each card property does to the score, the score parts,
// the CP formula and the Math table, and the weight chips beside the Card Basics fields.
import {
    CardCategories,
    ScoreCard,
    RankName,
    RankOf,
} from '../../../src/model/combatPower.js';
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

const TARGET_LABELS = Object.freeze({
    enemy: 'Single enemy',
    allEnemies: 'All enemies',
    randomEnemy: 'Random enemy',
    self: 'Self',
    ally: 'Ally',
    allAllies: 'All allies',
});
const NO_SCORE_EFFECT_TITLE = "Doesn't change the score; used for naming and rewards";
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
const FIELD_SCORE_PREFIX = 'field-score-';
const SCORE_PARTS_LIST_ID = 'score-parts-list';
const CATEGORY_PART_PREFIX = 'category:';
const ENEMY_TARGET = 'enemy';
const ZERO_DELTA = '±0';
const AMOUNT_PARTS = new Set([
    'damage',
    'block',
    'poise',
]);
const MATH_ROW_BREAK = '\n    ';
const TOTAL_ROW_CLASS = ' class="total"';
const NO_PARTS_HTML = '<span class="studio-muted">None</span>';

function rarityDiscount(rarity, scoringRef = state.scoring)
{
    // Same lookup as CombatPower: rarity.discount wins over items.rarityDiscount.
    const discounts = {
        ...(scoringRef.items?.rarityDiscount || {}),
        ...(scoringRef.rarity?.discount || {}),
    };
    return SafeNum(discounts[rarity], 0);
}

// How much one property of the card moves its raw score: rescore a copy with that property set
// to a neutral value and take the difference. Zero means ScoreCard does not read it.
function rawScoreDelta(face, neutralize)
{
    const neutral = {
        ...face,
        tags: [...face.tags],
        kw: [...face.kw],
        statuses: face.statuses.map(status => [...status]),
    };
    neutralize(neutral);
    return ScoreCard(face, state.scoring).raw - ScoreCard(neutral, state.scoring).raw;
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

function breakdownPill(text, value, title)
{
    const titleText = EscapeHtml(title || '');
    return `<span class="part-pill ${pillTone(value)}" title="${titleText}">${
        EscapeHtml(text)
    }</span>`;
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

function rarityScoreRow(sc)
{
    const discount = rarityDiscount(sc.rarity);
    return {
        field: 'rarity',
        label: Capitalise(sc.rarity),
        value: discount
            ? -discount
            : 0,
        text: `−${discount}`,
        title: `Rarity discount: CP = raw − ${discount}`,
    };
}

function targetScoreRow(def, face)
{
    const scoring = state.scoring;
    const target = GetCardTarget(def);
    const isArea = face.tags.includes(areaTagOf(scoring));
    const targetDelta = rawScoreDelta(face, neutral =>
    {
        neutral.tags = neutral.tags.filter(tag =>
            !TARGETING_TAG_PREFIXES.some(prefix => tag.startsWith(prefix))
        );
        neutral.tags.push(SINGLE_TARGET_TAG);
    });
    return {
        field: 'target',
        label: TARGET_LABELS[target] || Capitalise(target),
        count: isArea
            ? scoring.model?.ENEMIES ?? DEFAULT_AREA_ENEMIES
            : null,
        value: targetDelta,
        text: signedDelta(targetDelta),
        title: targetDelta
            ? 'Change against the same card hitting a single enemy'
            : 'Scores the same as hitting a single enemy',
    };
}

// Each [field, label, neutralize] the Card row rescores against its neutral choice.
function neutralProperties(face)
{
    const categories = CardCategories(face);
    const campLabel = categories
        .filter(category => SCHOOL_CAMPS.includes(category))
        .map(Capitalise)
        .join(' + ');
    return [
        ['class', Capitalise(face.cls), neutral =>
        {
            neutral.cls = NeutralChoice.cardClass;
        }],
        ['type', Capitalise(categories.at(-1)), neutral =>
        {
            neutral.type = NeutralChoice.type;
            neutral.categories = [...categories.slice(0, -1), NeutralChoice.type];
        }],
        ['camp', campLabel, neutral =>
        {
            neutral.camp = NeutralChoice.camp;
            neutral.magicShare = 0;
            const otherCategories = categories.filter(category =>
                !SCHOOL_CATEGORIES.includes(category)
            );
            neutral.categories = [NeutralChoice.school, ...otherCategories];
        }],
    ];
}

function neutralPropertyRow(face, [field, label, neutralize])
{
    const delta = rawScoreDelta(face, neutralize);
    return {
        field,
        label,
        value: delta,
        text: signedDelta(delta),
        title: delta
            ? 'Change against the neutral choice'
            : NO_SCORE_EFFECT_TITLE,
    };
}

// What each card property does to the score: one source for the Score Breakdown "Card" row and
// the weight chips beside the Card Basics fields. count is the "×N" targets of an area card.
function cardPropertyScores(def, sc)
{
    const face = sc.face;
    const rows = [
        rarityScoreRow(sc),
        targetScoreRow(def, face),
    ];
    for (const property of neutralProperties(face))
    {
        rows.push(neutralPropertyRow(face, property));
    }
    return rows;
}

function cardBreakdownPills(def, sc, propertyScores = cardPropertyScores(def, sc))
{
    const pills = propertyScores.map(row =>
    {
        const countText = row.count
            ? ` ×${row.count}`
            : '';
        return breakdownPill(`${row.label}${countText} ${row.text}`, row.value, row.title);
    });
    if (sc.overridden)
    {
        const text = `Override → ${RankName(sc.rank)} / CP ${sc.cp}`;
        pills.push(breakdownPill(text, null, "A scoring override sets this card's rank or CP"));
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

// Weight chips beside Rarity, Target, Camp, Card Type and Class, in the cost chips' style.
function renderFieldChips(def, sc, propertyScores = cardPropertyScores(def, sc))
{
    for (const row of propertyScores)
    {
        const chipElement = document.getElementById(`${FIELD_SCORE_PREFIX}${row.field}`);
        if (!chipElement)
        {
            continue;
        }
        const countHtml = row.count
            ? `<span class="feature-count">×${EscapeHtml(row.count)}</span>`
            : '';
        chipElement.className = `feature-score ${chipTone(row.value)}`;
        chipElement.title = `${row.label}: ${row.text}. ${row.title}`;
        chipElement.innerHTML = `${countHtml}<span class="feature-total">${
            EscapeHtml(row.text)
        }</span>`;
    }
}

function rankPillHtml(def, sc)
{
    const baseRank = state.baselineRanks[def.id];
    const shifted = baseRank !== undefined && baseRank !== sc.rank;
    const wasTitle = shifted
        ? ` (was ${RankName(baseRank)})`
        : '';
    const wasText = shifted
        ? ` (was ${EscapeHtml(RankName(baseRank))})`
        : '';
    const rankTitle = EscapeHtml(`${ActForRank(sc.rank)}${wasTitle}`);
    const rank = `Rank: ${EscapeHtml(RankName(sc.rank))} (CP ${EscapeHtml(sc.cp)})`;
    return `<span class="part-pill rank-pill" title="${rankTitle}">${rank}${wasText}</span>`;
}

function partPillsHtml(sc)
{
    return Object.entries(sc.parts || {})
        .map(([key, value]) =>
        {
            const title = FeatureTitleText(DescribePartKey(key));
            return breakdownPill(`${key}: ${FormatScore(value)}`, RoundedScore(value), title);
        })
        .join('');
}

function cpFormulaText(sc)
{
    const discount = rarityDiscount(sc.rarity);
    const raw = ScoreCard(sc.face, state.scoring).raw;
    const baseCp = raw - discount;
    const baseRank = RankName(RankOf(baseCp, state.scoring));
    const overrideText = sc.overridden
        ? `; override → CP ${sc.cp}, ${RankName(sc.rank)}`
        : '';
    return `Raw ${raw} − rarity ${discount} = CP ${baseCp} → ${baseRank}${overrideText}`;
}

function breakdownRowHtml(kind, label, pillsHtml)
{
    const labelHtml = `<span class="breakdown-label">${label}</span>`;
    return `<div class="breakdown-row" data-breakdown="${kind}">${labelHtml}${pillsHtml}</div>`;
}

export function RenderScoreParts(def, sc)
{
    const partsElement = document.getElementById(SCORE_PARTS_LIST_ID);
    const propertyScores = cardPropertyScores(def, sc);
    renderFieldChips(def, sc, propertyScores);
    const cardPills = cardBreakdownPills(def, sc, propertyScores);
    const partPills = partPillsHtml(sc) || NO_PARTS_HTML;
    partsElement.innerHTML = `
    ${rankPillHtml(def, sc)}
    ${breakdownRowHtml('card', 'Card', cardPills)}
    ${breakdownRowHtml('parts', 'Parts', partPills)}
    <div class="breakdown-formula" id="breakdown-formula">${EscapeHtml(cpFormulaText(sc))}</div>
    <details class="breakdown-math"><summary>Math</summary>${scoreMathTableHtml(sc)}</details>`;
}

function costFormula(face, cost, unit)
{
    const positiveNote = cost.multiplier === true
        ? ' × positive score'
        : '';
    return `${face[unit.toLowerCase()]} ${unit} × ${cost.weight}${positiveNote}`;
}

function areaNote(area)
{
    return area > 1
        ? ` × ${area} AoE`
        : '';
}

function categoryFormula(scoring, key)
{
    const category = key.slice(CATEGORY_PART_PREFIX.length);
    const weight = scoring.categories?.[category];
    return weight?.multiplier
        ? `×${weight.weight} of positive score`
        : `${Capitalise(category)} flat`;
}

function featureFormula(scoring, key, area)
{
    const keyword = scoring.keywords?.[key];
    if (keyword)
    {
        return keyword.flat !== undefined
            ? `flat ${keyword.flat}`
            : `×${keyword.multiplier}`;
    }
    const status = scoring.statuses?.[key];
    if (status)
    {
        const statusArea = status.target === ENEMY_TARGET
            ? areaNote(area)
            : '';
        return `status over ${scoring.model?.R || DEFAULT_STATUS_ROUNDS}R${statusArea}`;
    }
    return 'weight';
}

function amountFormula(face, scoring, key, area)
{
    const effects = scoring.effects;
    if (key === 'damage')
    {
        const authored = face._meta?.authoredDmg ?? face.dmg;
        const weight = `${effects.damage.weight}/${effects.damage.per}`;
        return `${face.dmg} final (authored ${authored}) × ${weight}${areaNote(area)}`;
    }
    if (key === 'block')
    {
        const authored = face._meta?.authoredBlk ?? face.blk;
        const weight = `${effects.block.weight}/${effects.block.per}`;
        return `${face.blk} final (authored ${authored}) × ${weight}`;
    }
    const weight = `${effects.poiseDamage.weight}/${effects.poiseDamage.per}`;
    return `${face.poise} Poise × ${weight}${areaNote(area)}`;
}

// The formula behind one score part, as the Math table prints it.
function partFormula(sc, key, area)
{
    const scoring = state.scoring;
    if (key === 'SP')
    {
        return costFormula(sc.face, scoring.costs.sp, 'SP');
    }
    if (key === 'MP')
    {
        return costFormula(sc.face, scoring.costs.mp, 'MP');
    }
    if (AMOUNT_PARTS.has(key))
    {
        return amountFormula(sc.face, scoring, key, area);
    }
    if (key.startsWith(CATEGORY_PART_PREFIX))
    {
        return categoryFormula(scoring, key);
    }
    if (key === 'effect count')
    {
        const weight = scoring.effectCount?.weight ?? COUNT_RULE_FALLBACKS.effectCount;
        return `multi-effect bonus (+${weight}/extra)`;
    }
    if (key === 'drawback count')
    {
        const weight = scoring.drawbackCount?.weight ?? COUNT_RULE_FALLBACKS.drawbackCount;
        return `drawback cost (${weight}/drawback)`;
    }
    return featureFormula(scoring, key, area);
}

function mathRowHtml(sc, key, value, area)
{
    const rounded = RoundedScore(SafeNum(value, 0));
    const tone = rounded >= 0
        ? PillTone.positive
        : PillTone.negative;
    const sign = rounded > 0
        ? '+'
        : '';
    const formula = EscapeHtml(partFormula(sc, key, area));
    return `<tr><td>${EscapeHtml(key)}</td><td class="formula">${formula}</td>`
        + `<td class="num ${tone}">${sign}${EscapeHtml(rounded)}</td></tr>`;
}

function mathAreaCount(sc)
{
    const scoring = state.scoring;
    const isArea = (sc.face.tags || []).includes(areaTagOf(scoring));
    return isArea
        ? (scoring.model?.ENEMIES || DEFAULT_AREA_ENEMIES)
        : 1;
}

// valueCell is the value cell's class attribute value, quotes included, then the value.
function mathTotalRowHtml(rowClass, label, formula, valueCell)
{
    const cells = `<td>${label}</td><td class="formula">${formula}</td><td class=${valueCell}</td>`;
    return `<tr${rowClass}>${cells}</tr>`;
}

function mathTotalsHtml(sc, discount)
{
    const discountText = discount
        ? `−${EscapeHtml(discount)}`
        : '0';
    const overrideNote = sc.overridden
        ? ' (override)'
        : '';
    const rank = EscapeHtml(RankName(sc.rank));
    const act = EscapeHtml(ActForRank(sc.rank));
    const rarityText = `${EscapeHtml(sc.rarity)} (−${EscapeHtml(discount)})`;
    return [
        mathTotalRowHtml(
            TOTAL_ROW_CLASS,
            'Raw score',
            'rounded sum',
            `"num">${EscapeHtml(sc.raw)}`,
        ),
        mathTotalRowHtml('', 'Rarity discount', rarityText, `"num neg">${discountText}`),
        mathTotalRowHtml(
            TOTAL_ROW_CLASS,
            'Combat Power (CP)',
            `${rank} · ${act}${overrideNote}`,
            `"num">${EscapeHtml(sc.cp)}`,
        ),
    ].join(MATH_ROW_BREAK);
}

// Every scoring term with the formula behind it, then raw score, rarity discount and CP.
function scoreMathTableHtml(sc)
{
    const scoring = state.scoring;
    const area = mathAreaCount(sc);
    const discount = SafeNum(
        scoring.rarity?.discount?.[sc.rarity] ?? scoring.items?.rarityDiscount?.[sc.rarity],
        0,
    );
    const rowsHtml = Object.entries(sc.parts || {})
        .map(([key, value]) => mathRowHtml(sc, key, value, area))
        .join('');
    return `<table class="score-math-table"><tbody>
    ${rowsHtml}
    ${mathTotalsHtml(sc, discount)}
  </tbody></table>`;
}
