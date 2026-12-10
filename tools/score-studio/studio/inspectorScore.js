// Inspector score chips: what each Active Features row and cost adds to the raw score.
// It also draws the banner's rank, rarity and CP, and rescores live while a number is typed.
import scoreConfig from './inspectorScore.json' with { type: 'json' };
import { StaminaCostOf } from '../../../src/model/chargedCost.js';
import { RankName } from '../../../src/model/combatPower.js';
import { state } from './studioState.js';
import {
    Clone,
    EscapeHtml,
    registries,
} from './studioCore.js';
import { EFFECT_SCORE_KEYS } from './featureText.js';
import { FaceAmountFor } from './cardText.js';
import { ScoreCardEntry } from './cardModel.js';
import { SetRankBadge } from './cardFace.js';
import { RenderShownCosts, ShownTagsOf } from './inspector.js';
import { RenderCardTextView, RenderUpgradeTextView } from './cardTextView.js';
import { RenderScoreParts } from './scoreBreakdown.js';
import { TextGroup } from './kit/text.js';
import { ScoreMatchTolerance } from './scoringRules.js';

// Effects the scorer counts once per effect, whatever the amount (see cardDefToFace).
const COUNTED_ONCE_OPS = new Set(scoreConfig.countedOnceOps);
// Statuses ScoreCard values in closed form, not weight x stacks (exactStatus in combatPower.js).
const EXACT_SCORED_STATUSES = new Set(scoreConfig.exactScoredStatuses);
const scoreText = TextGroup(scoreConfig.textGroup);
// Scores show one decimal place.
const SCORE_ROUNDING = scoreConfig.scoreRounding;
// Score parts whose amount the reference fight measures with the hero's bonus, and the face field.
const HERO_SCORED_COUNTS = Object.freeze(scoreConfig.heroScoredCounts);
const RARITY_ORDER = Object.freeze(scoreConfig.rarityOrder);
const ScoreTone = Object.freeze(scoreConfig.scoreTones);
const EffectOp = Object.freeze(scoreConfig.effectOps);
const BARRIER_STATUS = scoreConfig.barrierStatus;
const SELF_TARGET = scoreConfig.selfTarget;
const CostChipId = Object.freeze(scoreConfig.costChipIds);
const CostPart = Object.freeze(scoreConfig.costParts);
const FEATURE_SCORE_OPEN = scoreConfig.featureScoreOpen;
const SCORE_SUMMARY_ID = scoreConfig.ids.scoreSummary;
const INSPECTOR_PREVIEW_ID = scoreConfig.ids.inspectorPreview;
const FEATURE_ROW_SELECTOR = scoreConfig.selectors.featureRow;
const FEATURE_SCORE_SELECTOR = scoreConfig.selectors.featureScore;
const ScoreClass = Object.freeze(scoreConfig.classes);
const ARIA_HIDDEN_ATTRIBUTE = scoreConfig.ariaHiddenAttribute;
const SummaryClass = Object.freeze(scoreConfig.summaryClasses);
const Symbols = Object.freeze(scoreConfig.symbols);
const FIRST_LETTER = /^./;

function scoreClass(value)
{
    const rounded = RoundedScore(value);
    if (rounded > 0)
    {
        return ScoreTone.positive;
    }
    return rounded < 0
        ? ScoreTone.negative
        : ScoreTone.zero;
}

function statusScoreRow(effect)
{
    const status = state.scoring.statuses?.[effect.status];
    const selfTarget = effect.target === SELF_TARGET;
    const helpsPlayer = status
        ? (status.target === SELF_TARGET) === selfTarget
        : true;
    const decaysToOne = state.scoring.cardModel?.decayOneStatuses?.includes(effect.status);
    return {
        part: status
            ? effect.status
            : null,
        count: effect.stacks ?? 1,
        unitWeight: status?.weight,
        per: 1,
        sign: helpsPlayer
            ? 1
            : -1,
        exact: EXACT_SCORED_STATUSES.has(effect.status),
        capAt: decaysToOne
            ? state.scoring.model?.R
            : null,
    };
}

function barrierScoreRow(effect)
{
    const status = state.scoring.statuses?.[BARRIER_STATUS];
    return {
        part: status
            ? BARRIER_STATUS
            : null,
        count: effect.amount ?? 1,
        unitWeight: status?.weight,
        per: 1,
        sign: 1,
        exact: false,
        capAt: null,
    };
}

function countedAmount(def, effect)
{
    if (effect.op === EffectOp.removeStatus && effect.target !== SELF_TARGET)
    {
        return 0;
    }
    if (COUNTED_ONCE_OPS.has(effect.op))
    {
        return 1;
    }
    const amount = FaceAmountFor(def, def.effects.indexOf(effect)) ?? effect.amount ?? 1;
    const hits = effect.op === EffectOp.damage
        ? (effect.hits || 1)
        : 1;
    return amount * hits;
}

function effectScoreRow(def, effect)
{
    const keys = EFFECT_SCORE_KEYS[effect.op];
    const effectWeight = keys
        ? state.scoring.effects?.[keys.weight]
        : null;
    return {
        part: keys?.part ?? null,
        count: countedAmount(def, effect),
        unitWeight: effectWeight?.weight,
        per: effectWeight?.per ?? 1,
        sign: 1,
    };
}

function attributeScoreRow(effect)
{
    const status = effect.target === SELF_TARGET
        ? state.scoring.statuses?.[effect.attribute]
        : null;
    const rawAmount = effect.amount ?? 1;
    return {
        part: status
            ? effect.attribute
            : null,
        count: Math.abs(rawAmount),
        unitWeight: status?.weight,
        per: 1,
        sign: rawAmount < 0
            ? -1
            : 1,
        exact: false,
        capAt: null,
    };
}

function effectRowFor(def, effect)
{
    if (effect.op === EffectOp.applyStatus)
    {
        return statusScoreRow(effect);
    }
    if (effect.op === EffectOp.gainBarrier)
    {
        return barrierScoreRow(effect);
    }
    if (effect.op === EffectOp.changeAttribute && Boolean(effect.attribute))
    {
        return attributeScoreRow(effect);
    }
    return effectScoreRow(def, effect);
}

// The count is the card's own number; the score reads the fight's number, hero's bonus included.
function addHeroScoredCounts(rows, face)
{
    for (const [part, scored] of Object.entries(HERO_SCORED_COUNTS))
    {
        const first = rows.find(row => row.part === part);
        if (first && Number.isFinite(face[scored]))
        {
            first.scoredCount = face[scored];
        }
    }
}

function expectedScore(
    row,
    sameRows,
    count,
)
{
    if (row.scoredCount !== undefined)
    {
        return row.sign * row.unitWeight * count / row.per;
    }
    return sameRows.reduce(
        (sum, sameRow) => sum + sameRow.sign * sameRow.unitWeight * sameRow.count / sameRow.per,
        0,
    );
}

function scoreNote(
    row,
    count,
    expected,
    total,
)
{
    if (row.capAt && count > row.capAt)
    {
        return scoreText.capped();
    }
    return Math.abs(expected - total) > ScoreMatchTolerance()
        ? scoreText.adjusted()
        : '';
}

function scoreChipTitle(
    row,
    rows,
    total,
)
{
    const totalText = scoreText.chipTotal({ score: FormatScore(total) });
    if (row.count === null || row.unitWeight === undefined)
    {
        return `${totalText[0].toUpperCase()}${totalText.slice(1)}`;
    }
    if (row.exact)
    {
        return scoreText.exactStacks({
            count: row.count,
            total: totalText,
        });
    }
    return perUnitTitle(
        row,
        rows,
        total,
        totalText,
    );
}

// "weight per unit x count = total", with the capped, targeting and hero's bonus notes.
function perUnitTitle(
    row,
    rows,
    total,
    totalText,
)
{
    const sameRows = rows.filter(sameRow => sameRow.part === row.part);
    const ownCount = sameRows.reduce((sum, sameRow) => sum + sameRow.count, 0);
    const count = row.scoredCount ?? ownCount;
    const note = scoreNote(
        row,
        count,
        expectedScore(
            row,
            sameRows,
            count,
        ),
        total,
    );
    const heroNote = count !== ownCount
        ? scoreText.heroBonus({
            own: ownCount,
            count,
        })
        : '';
    return scoreText.perUnit({
        weight: row.unitWeight,
        per: row.per,
        count,
        total: totalText,
        note,
        hero: heroNote,
    });
}

function chipCountHtml(chip)
{
    if (chip.count === null || chip.count === undefined)
    {
        return '';
    }
    return `<span class="${ScoreClass.featureCount}">${Symbols.times}${chip.count}</span>`;
}

// A row whose part the row above already totals.
function sharedChipHtml(countHtml)
{
    const title = EscapeHtml(scoreText.sharedTitle());
    const shared = EscapeHtml(scoreText.shared());
    return `<span class="${ScoreClass.featureScore} ${ScoreClass.isZero}" title="${title}">`
        + `${countHtml}<span class="${ScoreClass.featureTotal}">${shared}</span></span>`;
}

function costScoreRows(def)
{
    const hpEffect = (def.effects || []).find(effect => effect.op === EffectOp.loseHp);
    const loseHpWeight = state.scoring.effects?.loseHp;
    const costs = state.scoring.costs;
    return [
        {
            id: CostChipId.sp,
            part: CostPart.sp,
            count: StaminaCostOf(def) ?? 0,
            unitWeight: costs?.sp?.weight,
            per: costs?.sp?.per ?? 1,
            sign: 1,
        },
        {
            id: CostChipId.mp,
            part: CostPart.mp,
            count: def.manaCost ?? 0,
            unitWeight: costs?.mp?.weight,
            per: costs?.mp?.per ?? 1,
            sign: 1,
        },
        {
            id: CostChipId.hp,
            part: CostPart.hp,
            count: hpEffect?.amount ?? 0,
            unitWeight: loseHpWeight?.weight,
            per: loseHpWeight?.per ?? 1,
            sign: 1,
        },
    ];
}

function hasTrend(now, then)
{
    return Number.isFinite(now) && Number.isFinite(then) && now !== then;
}

function trendClass(now, then)
{
    if (!hasTrend(now, then))
    {
        return '';
    }
    return now > then
        ? ScoreClass.trendUp
        : ScoreClass.trendDown;
}

function trendTitle(
    thenLabel,
    now,
    then,
)
{
    if (!hasTrend(now, then))
    {
        return '';
    }
    const trend = now > then
        ? scoreText.trendUp
        : scoreText.trendDown;
    return ` title="${EscapeHtml(trend({ then: thenLabel }))}"`;
}

// Arrow after CP: green and down when CP is below the in-game card, red and up when above.
function cpTrendHtml(scored, before)
{
    if (!Number.isFinite(before?.cp) || before.cp === scored.cp)
    {
        return `<span class="${ScoreClass.cpTrend}" ${ARIA_HIDDEN_ATTRIBUTE}></span>`;
    }
    const down = scored.cp < before.cp;
    const wordsEntry = down
        ? scoreText.cpDown
        : scoreText.cpUp;
    const words = EscapeHtml(wordsEntry({ cp: before.cp }));
    const trendClassName = down
        ? ScoreClass.isDown
        : ScoreClass.isUp;
    const arrowEntry = down
        ? scoreText.arrowDown
        : scoreText.arrowUp;
    const arrow = EscapeHtml(arrowEntry());
    const cpTrendClass = `${ScoreClass.cpTrend} ${trendClassName}`;
    const attributes = `class="${cpTrendClass}" title="${words}" aria-label="${words}"`;
    return `<span ${attributes}>${arrow}</span>`;
}

function rarityIndex(rarity)
{
    return RARITY_ORDER.indexOf(String(rarity || '').toLowerCase());
}

// The rank's title: its move against the in-game card, else its shift against the repo baseline.
function rankTitleAttribute(
    def,
    scored,
    before,
)
{
    const thenLabel = before
        ? RankName(before.rank)
        : '';
    const trend = trendTitle(
        thenLabel,
        scored.rank,
        before?.rank,
    );
    if (trend)
    {
        return trend;
    }
    const baseRank = state.baselineRanks[def.id];
    if (baseRank === undefined || baseRank === scored.rank)
    {
        return '';
    }
    const was = scoreText.wasBefore({ rank: RankName(baseRank) });
    return ` title="${EscapeHtml(was)}"`;
}

function rankSummaryHtml(
    def,
    scored,
    before,
)
{
    const trend = trendClass(scored.rank, before?.rank);
    const title = rankTitleAttribute(
        def,
        scored,
        before,
    );
    return `<span class="${SummaryClass.rank}${trend}"${title}>${
        EscapeHtml(RankName(scored.rank))
    }</span>`;
}

function raritySummaryHtml(scored, before)
{
    const rarityName = String(scored.rarity || '');
    const rarity = rarityName.replace(FIRST_LETTER, letter => letter.toUpperCase());
    const rarityNow = rarityIndex(scored.rarity);
    const rarityThen = before
        ? rarityIndex(before.rarity)
        : -1;
    const comparable = rarityNow >= 0 && rarityThen >= 0;
    const trend = comparable
        ? trendClass(rarityNow, rarityThen)
        : '';
    const title = comparable
        ? trendTitle(
            before.rarity,
            rarityNow,
            rarityThen,
        )
        : '';
    const overridden = scored.overridden
        ? scoreText.overridden()
        : '';
    return `<span class="${SummaryClass.rarity}${trend}"${title}>${
        EscapeHtml(rarity)
    }${overridden}</span>`;
}

function cpSummaryHtml(scored, before)
{
    const cpText = EscapeHtml(scoreText.cp({ cp: scored.cp }));
    return `<span class="${SummaryClass.cp}">${cpText}</span>${cpTrendHtml(scored, before)}`;
}

export function RoundedScore(value)
{
    return Math.round(value * SCORE_ROUNDING) / SCORE_ROUNDING;
}

export function FormatScore(value)
{
    const rounded = RoundedScore(value);
    if (rounded === 0)
    {
        return Symbols.zero;
    }
    const sign = rounded > 0
        ? Symbols.plus
        : '';
    return `${sign}${rounded}`;
}

// One entry per Active Features row, in render order: which part it feeds and how to explain it.
// `face` (the scored face) lets the damage and Block chips explain the hero's total.
export function FeatureScoreRows(def, face = null)
{
    const effects = (def.effects || []).filter(effect => effect.op !== EffectOp.loseHp);
    const rows = effects.map(effect => effectRowFor(def, effect));
    for (const keyword of def.keywords || [])
    {
        rows.push({
            part: keyword,
            count: null,
        });
    }
    for (const tag of ShownTagsOf(def))
    {
        rows.push({
            part: tag,
            count: null,
        });
    }
    if (face)
    {
        addHeroScoredCounts(rows, face);
    }
    return rows;
}

// Turns rows into chips. The total comes from ScoreCard's parts, so a chip matches the score.
// Rows sharing a part key (two damage effects) show the total on the first row only.
export function FeatureScoreChips(rows, parts)
{
    const firstRowForPart = new Map();
    return rows.map((row, index) =>
    {
        if (!row.part)
        {
            return null;
        }
        if (firstRowForPart.has(row.part))
        {
            return {
                count: row.count,
                shared: true,
            };
        }
        firstRowForPart.set(row.part, index);
        const total = parts[row.part] || 0;
        return {
            count: row.count,
            total,
            title: scoreChipTitle(
                row,
                rows,
                total,
            ),
        };
    });
}

export function ChipHtml(chip)
{
    if (!chip)
    {
        return '';
    }
    const countHtml = chipCountHtml(chip);
    if (chip.shared)
    {
        return sharedChipHtml(countHtml);
    }
    const title = EscapeHtml(chip.title);
    const total = `<span class="${ScoreClass.featureTotal}">${FormatScore(chip.total)}</span>`;
    const chipClass = `${ScoreClass.featureScore} ${scoreClass(chip.total)}`;
    return `<span class="${chipClass}" title="${title}">${countHtml}${total}</span>`;
}

function costChipOf(row, parts)
{
    const total = parts[row.part] || 0;
    return {
        count: row.count,
        total,
        title: scoreChipTitle(
            row,
            [row],
            total,
        ),
    };
}

function amountOf(effect)
{
    return Number.isFinite(effect.amount)
        ? effect.amount
        : 0;
}

function hpCostShare(partTotal, amount, amounts)
{
    const amountSum = amounts.reduce((sum, each) => sum + each, 0);
    return amountSum
        ? partTotal * amount / amountSum
        : partTotal / amounts.length;
}

// One score per loseHp effect, in card order, for the Effects list: each prices its share of
// the HP cost part by amount, so the rows add up to the card total.
export function HpCostScores(def, scored)
{
    const hpRow = costScoreRows(def).find((row) => row.id === CostChipId.hp);
    const partTotal = (scored.parts || {})[hpRow.part] || 0;
    const amounts = (def.effects || [])
        .filter((effect) => effect.op === EffectOp.loseHp)
        .map(amountOf);
    return amounts.map((amount) =>
    {
        const total = hpCostShare(partTotal, amount, amounts);
        const row = {
            ...hpRow,
            count: amount,
        };
        return {
            sign: hpRow.sign,
            chip: {
                count: amount,
                total,
                title: scoreChipTitle(
                    row,
                    [row],
                    total,
                ),
            },
        };
    });
}

// Score chips beside the SP, MP and HP cost inputs in Card Basics.
export function RenderCostChips(def, scored)
{
    const parts = scored.parts || {};
    for (const row of costScoreRows(def))
    {
        const chipElement = document.getElementById(row.id);
        if (!chipElement)
        {
            continue;
        }
        const chip = costChipOf(row, parts);
        const withId = `<span id="${row.id}" class="${ScoreClass.featureScore}`;
        chipElement.outerHTML = ChipHtml(chip).replace(FEATURE_SCORE_OPEN, withId);
    }
}

// The card as it ships in the game, scored with the game's weights; null for cards the game lacks.
export function InGameScore(def)
{
    if (!registries.cards.has(def.id))
    {
        return null;
    }
    const original = registries.cards.get(def.id);
    const scored = ScoreCardEntry(Clone(original), state.repoScoring);
    return {
        cp: scored.cp,
        rank: scored.rank,
        rarity: original.rarity || scored.rarity,
    };
}

// The card banner, right of the name: rank, rarity, then CP; spans only, it sits inside a button.
// Each value is compared with the in-game card: higher reads red, lower reads green.
export function RenderScoreSummary(def, scored)
{
    const before = InGameScore(def);
    document.getElementById(SCORE_SUMMARY_ID).innerHTML = rankSummaryHtml(
        def,
        scored,
        before,
    )
        + raritySummaryHtml(scored, before)
        + cpSummaryHtml(scored, before);
}

// Live rescore while a number is typed: chips, summary and breakdown update in place.
// The feature list is never rebuilt, so focus and a held spinner survive.
export function RefreshInspectorScoreInPlace(def)
{
    const scored = ScoreCardEntry(def);
    SetRankBadge(
        document.getElementById(INSPECTOR_PREVIEW_ID),
        def,
        scored,
    );
    RenderScoreSummary(def, scored);
    RenderScoreParts(def, scored);
    RenderCostChips(def, scored);
    RenderShownCosts(def);
    RenderCardTextView(def);
    RenderUpgradeTextView(def);
    const chips = FeatureScoreChips(FeatureScoreRows(def, scored.face), scored.parts || {});
    const rowElements = [...document.querySelectorAll(FEATURE_ROW_SELECTOR)];
    rowElements.forEach((rowElement, index) =>
    {
        const oldChip = rowElement.querySelector(FEATURE_SCORE_SELECTOR);
        const html = ChipHtml(chips[index]);
        if (oldChip && html)
        {
            oldChip.outerHTML = html;
        }
    });
}
