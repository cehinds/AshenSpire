// Plain words and a worked example for each Weights tab row, so every number reads as a sentence:
// "[1] pts per [3] damage" with "6 damage = 2 pts" under it. The examples use the scorer's own math
// (src/model/combatPower.js), so they never print a number the scorer would not.
import {
    BaseFace,
    ScoreCard,
    CombatPower,
    RankOf,
    RankName,
    RankRange,
    UpgradeTagSurcharge,
} from '../../src/model/combatPower.js';
import { LookUpPath } from '../../src/model/valuePath.js';
import { StudioText, StudioTextAreas } from './studioText.js';

// Where the rows' words live in studioText/weightsTab.json.
const SENTENCE_TEXT = 'weightsTab.sentences';
const EXAMPLE_TEXT = 'weightsTab.examples';
const POINTS_TEXT = 'weightsTab.points';
const EFFECT_UNIT_TEXT = 'weightsTab.effectUnits';
const NOTE_KEY = '$note';

// A text group as a plain id table, without its $note, so a missing id looks up as before.
function textTable(groupPath)
{
    const { value } = LookUpPath(StudioTextAreas(), groupPath);
    const entries = Object.entries(value || {}).filter(([key]) => key !== NOTE_KEY);
    return Object.freeze(Object.fromEntries(entries));
}

const sentenceText = (key, tokens) => StudioText(`${SENTENCE_TEXT}.${key}`, tokens);
const exampleText = (key, tokens) => StudioText(`${EXAMPLE_TEXT}.${key}`, tokens);

// The thing an effect's "per" counts. Anything not listed falls back to the effect's own label.
const EFFECT_UNITS = textTable(EFFECT_UNIT_TEXT);

// Effects the scorer counts once per effect, whatever the amount (see cardDefToFace in studio.js).
const COUNTED_ONCE_EFFECTS = new Set(['removeStatus', 'pullEnemy', 'swapRows', 'moveEngagement']);
// Effects cardDefToFace (studio.js) scores with another row's weight (EFFECT_SCORE_KEYS there):
// their own box does nothing.
const BORROWED_EFFECT_WEIGHTS = Object.freeze({
    ward: 'block',
    restorePoise: 'block',
    gainEnergy: 'restoreStamina',
    swapRows: 'pullEnemy',
});
// Effects the scorer never reads, with the line each shows; Evade stacks score through the
// evade status row, and gainBarrier through barrier.
const UNREAD_EFFECTS = Object.freeze({
    evadeStack: exampleText('unreadEvade'),
    gainBarrier: exampleText('unreadBarrier'),
    addCard: exampleText('notScoredYet'),
    buildup: exampleText('notScoredYet'),
});
// Statuses ScoreCard values with a fixed formula that ignores the weight
// (exactStatus in combatPower.js).
const FORMULA_STATUSES = new Set(['burn', 'venom', 'shock', 'chill']);
// A round positive score for the multiplier examples.
const EXAMPLE_POSITIVE_SCORE = 20;
const DEFAULT_EXAMPLE = Object.freeze({ name: '', positive: EXAMPLE_POSITIVE_SCORE });
const EXAMPLE_RAW_SCORE = 10;
const EXAMPLE_STACKS = 3;
const EXAMPLE_EFFECTS = 3;
const EXAMPLE_DRAWBACKS = 2;
const EXAMPLE_HITS = 3;
const EXAMPLE_COST_AMOUNT = 2;
// The sample gear the item rows work out: a Hammer, Plate armour, a weapon art and a trait.
const EXAMPLE_WEAPON_POISE = 3;
const EXAMPLE_ARMOUR_POISE = 6;
const EXAMPLE_WEAPON_ART_RAW = 12;
const EXAMPLE_TRAIT_WORTH = 4;
const EXAMPLE_IMPROVED_DAMAGE = 10;
const EMPTY_WORDS = '';

export function effectUnit(id, label)
{
    return EFFECT_UNITS[id] || label || id;
}

function num(value)
{
    const rounded = Math.round(Number(value) * 10) / 10;
    return Object.is(rounded, -0)
        ? '0'
        : String(rounded);
}

function pts(value)
{
    const text = num(value);
    const pointsKey = text === '1' || text === '-1'
        ? 'one'
        : 'many';
    return StudioText(`${POINTS_TEXT}.${pointsKey}`, { value: text });
}

function signedPts(value)
{
    const text = pts(value);
    return Number(value) > 0
        ? StudioText(`${POINTS_TEXT}.positive`, { points: text })
        : text;
}

function tagKind(tag)
{
    if (!tag)
    {
        return 'flat';
    }
    if (tag.multiplier !== undefined)
    {
        return 'times';
    }
    if (tag.pMultiplier !== undefined)
    {
        return 'share';
    }
    if (tag.per !== undefined)
    {
        return 'per';
    }
    return 'flat';
}

// One row's words: before the weight box, between it and the per box, and after.
function rowWords(beforeKey, midKey, tokens = {})
{
    return {
        before: beforeKey
            ? sentenceText(beforeKey, tokens)
            : EMPTY_WORDS,
        mid: midKey
            ? sentenceText(midKey, tokens)
            : EMPTY_WORDS,
        after: EMPTY_WORDS,
    };
}

// The unit word of a flat or multiplier-form weight: "pts" or "× P".
function unitWord(isMultiplied)
{
    return isMultiplied
        ? sentenceText('multipliedUnit')
        : sentenceText('points');
}

// The words around a row's boxes; `scoring` is the config the row shows (staged or applied).
export function weightSentence(groupKey, id, scoring, label)
{
    switch (groupKey)
    {
        case 'costs':
            return rowWords(null, 'costMid', {
                unit: unitWord(multiplied(scoring, 'costs', id)),
                cost: String(id).toUpperCase(),
            });
        case 'effects':
            return {
                ...rowWords(null, 'effectMid', {
                    unit: unitWord(multiplied(scoring, 'effects', id)),
                }),
                after: effectUnit(id, label),
            };
        case 'statuses':
            return statusSentence(id, scoring);
        case 'keywords':
            return scoring.keywords?.[id]?.flat !== undefined
                ? rowWords('adds', 'points')
                : rowWords('adds', 'timesPositive');
        case 'rarity':
            return rowWords(null, 'rarityMid', { rarity: id });
        case 'rank':
            return rankSentence(id, scoring);
        case 'categories':
            return scoring.categories?.[id]?.multiplier
                ? rowWords('times', 'positiveScore')
                : rowWords('adds', 'points');
        case 'tags':
            return tagSentence(scoring.tags?.[id]);
        case 'upgradeTags':
            return upgradeTagSentence(id, scoring);
        case 'items':
            return itemParamSentence(id);
        case 'gearFields':
            return rowWords(null, 'gearFieldMid');
        default:
            return rowWords(null, null);
    }
}

function statusSentence(id, scoring)
{
    if (!multiplied(scoring, 'statuses', id))
    {
        return rowWords(null, 'statusPoints');
    }
    return FORMULA_STATUSES.has(id)
        ? rowWords(null, 'statusFormula')
        : rowWords(null, 'statusMultiplied');
}

function itemParamSentence(id)
{
    switch (id)
    {
        case 'weaponPoiseDamage.perPoint':
            return rowWords(null, 'weaponPoisePerPoint');
        case 'weaponPoiseDamage.baseline':
            return rowWords('freeUpTo', 'weaponPoiseBaseline');
        case 'poiseThreshold.perPoint':
            return rowWords(null, 'armourPoisePerPoint');
        case 'poiseThreshold.baseline':
            return rowWords('freeUpTo', 'armourPoiseBaseline');
        case 'plays.weaponArt':
            return rowWords('times', 'weaponArt');
        case 'range.reach':
            return rowWords('reachAdds', 'points');
        case 'range.ranged':
            return rowWords('rangedAdds', 'points');
        case 'conditionFactor':
            return rowWords('conditionFactor', null);
        case 'attributeBudgetCost':
            return rowWords('attributeBudgetBefore', 'attributeBudgetMid');
        default:
            return rowWords(null, 'points');
    }
}

function upgradeTagSentence(id, scoring)
{
    if (id === 'improved.effectMultPerStack')
    {
        return rowWords('times', 'compoundingPerStack');
    }
    const rule = scoring.upgradeTags?.[id];
    if (rule?.mode === 'multiplicative')
    {
        return rowWords('adds', 'timesPositiveCompounding');
    }
    return rowWords('startsAt', 'doublesPerStack');
}

function rankSentence(id, scoring)
{
    switch (id)
    {
        case 'unrankedMax':
            return rowWords('unrankedUpTo', 'cp');
        case 'width':
            return rowWords('rankSpans', 'cp');
        case 'maxRank':
            return rowWords('highestRank', null);
        case 'effectCount':
            return rowWords(null, 'perExtraEffect', {
                unit: unitWord(scoring?.effectCount?.multiplier === true),
            });
        case 'drawbackCount':
            return rowWords(null, 'perDrawback', {
                unit: unitWord(scoring?.drawbackCount?.multiplier === true),
            });
        default:
            return rowWords(null, null);
    }
}

function tagSentence(tag)
{
    switch (tagKind(tag))
    {
        case 'times':
            return rowWords('times', 'positiveScore');
        case 'share':
            return tag?.per !== undefined
                ? rowWords('adds', 'timesPositivePer')
                : rowWords('adds', 'timesPositive');
        case 'per':
            return rowWords(null, 'pointsPer');
        default:
            return rowWords('adds', 'points');
    }
}

// A cost, effect or status in multiplier form (owner, 2026-11-27): it scores P x weight per unit.
const multiplied = (scoring, section, id) => scoring?.[section]?.[id]?.multiplier === true;

// "Positive score 20" or, for the card in hand, "Strike (positive score 14)".
function positiveLead(example)
{
    const tokens = {
        name: example.name,
        positive: num(example.positive),
    };
    return example.name
        ? exampleText('leadNamed', tokens)
        : exampleText('lead', tokens);
}

// An example line led by the card it is worked out on: "Strike (positive score 14): 2 SP = 4 pts".
function ledBy(example, text)
{
    return exampleText('withLead', {
        lead: positiveLead(example),
        text,
    });
}

// One short line showing what the row's numbers do to a card, worked out with the scorer's math.
// `card` ({name, positive}) leads the multiplier-form examples; without it they use score 20.
export function weightExample(groupKey, id, scoring, label, card = null)
{
    const example = Number.isFinite(card?.positive)
        ? { name: card.name || '', positive: card.positive }
        : { name: '', positive: EXAMPLE_POSITIVE_SCORE };
    switch (groupKey)
    {
        case 'costs':
            return costExample(id, scoring, example);
        case 'effects':
            return effectExample(id, scoring, label, example);
        case 'statuses':
            return statusExample(id, scoring, example);
        case 'keywords':
            return keywordExample(id, scoring);
        case 'rarity':
            return rarityExample(id, scoring);
        case 'rank':
            return rankExample(id, scoring, example);
        case 'categories':
            return categoryExample(id, scoring, label);
        case 'tags':
            return tagExample(id, scoring, example);
        case 'upgradeTags':
            return upgradeTagExample(id, scoring);
        case 'items':
            return itemParamExample(id, scoring);
        case 'gearFields':
            return gearFieldExample(id, scoring, label);
        default:
            return '';
    }
}

function weaponPoiseExample(items)
{
    const base = Number(items.weaponPoiseDamage?.baseline ?? 1);
    const per = Number(items.weaponPoiseDamage?.perPoint ?? 1);
    return exampleText('weaponPoise', {
        poise: EXAMPLE_WEAPON_POISE,
        points: signedPts((EXAMPLE_WEAPON_POISE - base) * per),
    });
}

function armourPoiseExample(items)
{
    const base = Number(items.poiseThreshold?.baseline ?? 0);
    const per = Number(items.poiseThreshold?.perPoint ?? 0.5);
    return exampleText('armourPoise', {
        poise: EXAMPLE_ARMOUR_POISE,
        points: signedPts(Math.max(0, EXAMPLE_ARMOUR_POISE - base) * per),
    });
}

function itemParamExample(id, scoring)
{
    const items = scoring.items || {};
    switch (id)
    {
        case 'weaponPoiseDamage.perPoint':
        case 'weaponPoiseDamage.baseline':
            return weaponPoiseExample(items);
        case 'poiseThreshold.perPoint':
        case 'poiseThreshold.baseline':
            return armourPoiseExample(items);
        case 'plays.weaponArt':
            return exampleText('weaponArt', {
                raw: EXAMPLE_WEAPON_ART_RAW,
                points: signedPts(
                    EXAMPLE_WEAPON_ART_RAW * (Number(items.plays?.weaponArt ?? 0.25)),
                ),
            });
        case 'range.reach':
            return exampleText('reach', { points: signedPts(Number(items.range?.reach ?? 2)) });
        case 'range.ranged':
            return exampleText('ranged', { points: signedPts(Number(items.range?.ranged ?? 3)) });
        case 'conditionFactor':
            return exampleText('conditionFactor', {
                worth: EXAMPLE_TRAIT_WORTH,
                points: signedPts(EXAMPLE_TRAIT_WORTH * (Number(items.conditionFactor ?? 0.65))),
            });
        case 'attributeBudgetCost':
            return exampleText('attributeBudget', { cost: num(items.attributeBudgetCost ?? 3) });
        default:
            return '';
    }
}

function improvedExample(scoring)
{
    const factor = Math.max(1, Number(scoring.upgradeTags?.improved?.effectMultPerStack) || 1.1);
    const damage = EXAMPLE_IMPROVED_DAMAGE;
    return exampleText('improvedStacks', {
        one: num(factor),
        two: num(factor * factor),
        three: num(factor * factor * factor),
        damage,
        oneDamage: Math.round(damage * factor),
        twoDamage: Math.round(damage * factor * factor),
        threeDamage: Math.round(damage * factor * factor * factor),
    });
}

function upgradeTagExample(id, scoring)
{
    if (id === 'improved.effectMultPerStack')
    {
        return improvedExample(scoring);
    }
    const rule = scoring.upgradeTags?.[id];
    if (!rule)
    {
        return '';
    }
    if (rule.surchargeEnabled === false)
    {
        return exampleText('surchargeDisabled');
    }
    const stackPoints = {
        one: signedPts(UpgradeTagSurcharge(rule, 1, EXAMPLE_POSITIVE_SCORE)),
        two: signedPts(UpgradeTagSurcharge(rule, 2, EXAMPLE_POSITIVE_SCORE)),
        three: signedPts(UpgradeTagSurcharge(rule, 3, EXAMPLE_POSITIVE_SCORE)),
    };
    if (rule.mode === 'multiplicative')
    {
        return ledBy(DEFAULT_EXAMPLE, exampleText('upgradeMultiplicative', stackPoints));
    }
    return exampleText('upgradeFlat', stackPoints);
}

function gearFieldExample(id, scoring, label)
{
    const field = scoring.items?.gearFields?.[id];
    if (!field)
    {
        return '';
    }
    const weight = Number(field.weight) || 0;
    const conditionFactor = Number(scoring.items?.conditionFactor ?? 0.65);
    return exampleText('gearField', {
        field: field.label || label || id,
        always: signedPts(weight),
        conditional: signedPts(weight * conditionFactor),
    });
}

function costExample(
    id,
    scoring,
    example,
)
{
    const row = scoring.costs?.[id];
    const weight = Number(row?.weight) || 0;
    const per = Number(row?.per) > 0
        ? Number(row.per)
        : 1;
    const isMultiplied = multiplied(scoring, 'costs', id);
    const scale = isMultiplied
        ? example.positive
        : 1;
    const text = exampleText('cost', {
        amount: EXAMPLE_COST_AMOUNT,
        cost: String(id).toUpperCase(),
        points: pts(scale * weight * EXAMPLE_COST_AMOUNT / per),
    });
    return isMultiplied
        ? ledBy(example, text)
        : text;
}

// An effect the scorer reads through another row's weight: that row's example, in this row's unit.
function borrowedEffectExample(id, source, scoring, label, example)
{
    const sourceExample = effectExample(source, scoring, source, example).replace(
        effectUnit(source, source),
        effectUnit(id, label),
    );
    return exampleText('borrowed', {
        source,
        example: sourceExample,
    });
}

// The line an effect with its own weight shows, before any lead.
function ownEffectLine(id, entry, label, scale)
{
    const per = Math.max(1, Number(entry.per) || 1);
    const weight = Number(entry.weight) || 0;
    if (COUNTED_ONCE_EFFECTS.has(id))
    {
        return exampleText('countedOnce', { points: signedPts(scale * weight / per) });
    }
    if (id === 'counterStack')
    {
        return exampleText('anyCounter', { points: signedPts(scale * weight / per) });
    }
    const amount = per * 2;
    return exampleText('effectAmount', {
        amount,
        unit: effectUnit(id, label),
        points: pts(scale * weight * amount / per),
    });
}

// ScoreCard's effect value: weight x amount / per (ew in combatPower.js), times P in multiplier
// form.
function effectExample(id, scoring, label, example)
{
    if (UNREAD_EFFECTS[id])
    {
        return UNREAD_EFFECTS[id];
    }
    const source = BORROWED_EFFECT_WEIGHTS[id];
    if (source)
    {
        return borrowedEffectExample(id, source, scoring, label, example);
    }
    const entry = scoring.effects?.[id];
    if (!entry)
    {
        return '';
    }
    const isMultiplied = multiplied(scoring, 'effects', id);
    const scale = isMultiplied
        ? example.positive
        : 1;
    const line = ownEffectLine(id, entry, label, scale);
    return isMultiplied
        ? ledBy(example, line)
        : line;
}

// The note after a status's stacks: a formula's points, or the stack cap of a one-round status.
function statusNote(id, scoring, formulaNote)
{
    if (FORMULA_STATUSES.has(id))
    {
        return formulaNote;
    }
    const decayOne = (scoring.cardModel?.decayOneStatuses || []).includes(id);
    return decayOne
        ? exampleText('decayNote', { rounds: scoring.model?.R })
        : '';
}

// The scorer's real value for a few stacks, so capped and formula statuses show what they score.
// Multiplier form: P x weight x the flat form at weight 1 (a formula status's formula value).
function statusExample(id, scoring, example)
{
    const status = scoring.statuses?.[id];
    if (!status)
    {
        return '';
    }
    const target = status.target === 'self'
        ? 'self'
        : 'enemy';
    const face = { ...BaseFace(), statuses: [[id, EXAMPLE_STACKS, target]] };
    if (multiplied(scoring, 'statuses', id))
    {
        const unitScoring = {
            ...scoring,
            statuses: { ...scoring.statuses, [id]: { ...status, weight: 1, multiplier: false } },
        };
        const units = ScoreCard(face, unitScoring).parts[id] || 0;
        const text = exampleText('stacks', {
            stacks: EXAMPLE_STACKS,
            points: pts(example.positive * (Number(status.weight) || 0) * units),
            note: statusNote(id, scoring, exampleText('formulaPoints', { points: num(units) })),
        });
        return ledBy(example, text);
    }
    const value = ScoreCard(face, scoring).parts[id] || 0;
    return exampleText('stacks', {
        stacks: EXAMPLE_STACKS,
        points: pts(value),
        note: statusNote(id, scoring, exampleText('formulaNote')),
    });
}

// ScoreCard's keyword value: flat, or the positive score times the multiplier, held to `min`.
function keywordExample(id, scoring)
{
    const keyword = scoring.keywords?.[id];
    if (!keyword)
    {
        return '';
    }
    if (keyword.surchargeEnabled === false)
    {
        return exampleText('surchargeDisabled');
    }
    const flat = keyword.flat !== undefined;
    let value = flat
        ? Number(keyword.flat) || 0
        : EXAMPLE_POSITIVE_SCORE * (Number(keyword.multiplier) || 0);
    // ScoreCard holds either form to `min` (at least min, or at most a negative min).
    if (keyword.min !== undefined)
    {
        value = keyword.min < 0
            ? Math.min(value, keyword.min)
            : Math.max(value, keyword.min);
    }
    return flat
        ? exampleText('anyCardWithIt', { points: signedPts(value) })
        : ledBy(DEFAULT_EXAMPLE, signedPts(value));
}

function rarityExample(id, scoring)
{
    const cp = CombatPower(EXAMPLE_RAW_SCORE, id, scoring);
    return exampleText('rarity', {
        score: EXAMPLE_RAW_SCORE,
        cp: num(cp),
        rank: RankName(RankOf(cp, scoring)),
    });
}

function effectCountExample(scoring, example)
{
    if (scoring.effectCount?.surchargeEnabled === false)
    {
        return exampleText('surchargeDisabled');
    }
    const skipped = scoring.effectCount?.skipFirst
        ? 1
        : 0;
    const extra = Math.max(0, EXAMPLE_EFFECTS - skipped);
    const weight = Number(scoring.effectCount?.weight) || 0;
    const isMultiplied = scoring.effectCount?.multiplier === true;
    const scale = isMultiplied
        ? example.positive
        : 1;
    const text = exampleText('effects', {
        count: EXAMPLE_EFFECTS,
        points: pts(scale * weight * extra),
    });
    return isMultiplied
        ? ledBy(example, text)
        : text;
}

function drawbackCountExample(scoring, example)
{
    const rule = scoring.drawbackCount;
    if (!rule || rule.surchargeEnabled === false)
    {
        return exampleText('surchargeDisabled');
    }
    const weight = Number(rule.weight) || 0;
    const total = rule.multiplier === true
        ? example.positive * weight * EXAMPLE_DRAWBACKS
        : weight * EXAMPLE_DRAWBACKS;
    return exampleText('drawbacks', {
        count: EXAMPLE_DRAWBACKS,
        points: pts(total),
    });
}

function rankExample(id, scoring, example)
{
    const rank = scoring.rank || {};
    switch (id)
    {
        case 'unrankedMax':
            return exampleText('unrankedMax', {
                max: num(rank.unrankedMax),
                next: num(rank.unrankedMax + 1),
                rank: RankName(RankOf(rank.unrankedMax + 1, scoring)),
            });
        case 'width':
        {
            const cp = Math.max(rank.width * 2 + 1, rank.unrankedMax + 1);
            return exampleText('rankAt', {
                cp: num(cp),
                rank: RankName(RankOf(cp, scoring)),
            });
        }
        case 'maxRank':
            return exampleText('maxRank', {
                rank: num(rank.maxRank),
                range: RankRange(rank.maxRank, scoring),
            });
        case 'effectCount':
            return effectCountExample(scoring, example);
        case 'drawbackCount':
            return drawbackCountExample(scoring, example);
        default:
            return '';
    }
}

// ScoreCard's category value: the flat weight, or with multiplier on, positive score x
// (weight - 1).
function categoryExample(id, scoring, label)
{
    const category = scoring.categories?.[id];
    if (!category)
    {
        return '';
    }
    if (category.surchargeEnabled === false)
    {
        return exampleText('surchargeDisabled');
    }
    const weight = Number(category.weight) || 0;
    if (category.multiplier)
    {
        return ledBy(DEFAULT_EXAMPLE, signedPts(EXAMPLE_POSITIVE_SCORE * (weight - 1)));
    }
    return exampleText('categoryFlat', {
        category: label || id,
        points: signedPts(weight),
    });
}

// ScoreCard reads a tag multiplier only for Counterstrike; the area tag instead scores damage,
// Poise and enemy statuses once per enemy (model.ENEMIES); other multiplier tags are not scored.
function timesTagExample(id, tag, scoring)
{
    const model = scoring.cardModel || {};
    if (id === model.areaTag)
    {
        return exampleText('areaTag', { enemies: num(scoring.model?.ENEMIES) });
    }
    if (id !== model.counterstrikeTag)
    {
        return exampleText('notScoredYet');
    }
    const points = signedPts(EXAMPLE_POSITIVE_SCORE * ((Number(tag.multiplier) || 0) - 1));
    return ledBy(DEFAULT_EXAMPLE, points);
}

// ScoreCard counts a per-hit pMultiplier tag once per hit, as its flat form does.
function shareTagExample(tag, example)
{
    const share = example.positive * (Number(tag.pMultiplier) || 0);
    if (tag.per === 'hit')
    {
        const text = exampleText('hits', {
            hits: EXAMPLE_HITS,
            points: signedPts(share * EXAMPLE_HITS),
        });
        return ledBy(example, text);
    }
    return ledBy(example, signedPts(share));
}

// ScoreCard's tag value: weight once, or once per hit; multiplier tags scale the positive score.
function tagExample(id, scoring, example)
{
    const tag = scoring.tags?.[id];
    if (!tag)
    {
        return '';
    }
    if (tag.surchargeEnabled === false)
    {
        return exampleText('surchargeDisabled');
    }
    switch (tagKind(tag))
    {
        case 'times':
            return timesTagExample(id, tag, scoring);
        case 'share':
            return shareTagExample(tag, example);
        case 'per':
            return tag.per === 'hit'
                ? exampleText('hits', {
                    hits: EXAMPLE_HITS,
                    points: pts((Number(tag.weight) || 0) * EXAMPLE_HITS),
                })
                : exampleText('anyCardWithIt', { points: signedPts(tag.weight) });
        default:
        {
            const honed = tag.perN !== undefined && id === scoring.cardModel?.honedTag;
            const weight = honed
                ? (Number(tag.weight) || 0) + (Number(tag.perN) || 0)
                : tag.weight;
            return exampleText('anyCardWithIt', { points: signedPts(weight) });
        }
    }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Flat or multiplier: the "multiply instead" switch on keyword and multiplier-tag rows (owner, 2026-11-24). Unchecked stores the
// flat form, checked the multiplier form; switching resets the number to the no-change value, as the category switch does.
// ---------------------------------------------------------------------------------------------------------------------------------

/** The multiplier field a tag row switches to: 'multiplier' or 'pMultiplier' (the tag's own, else the repo's), or null for a flat-only tag. */
export function TagMultiplierKey(tag, repoTag)
{
    for (const source of [tag, repoTag])
    {
        if (source?.pMultiplier !== undefined)
        {
            return 'pMultiplier';
        }
        if (source?.multiplier !== undefined)
        {
            return 'multiplier';
        }
    }
    return null;
}

/** Switch a keyword between flat (adds `flat`) and multiplier (adds positive score x `multiplier`); both start at 0. */
export function SetKeywordForm(keyword, multiply)
{
    if (multiply)
    {
        delete keyword.flat;
        keyword.multiplier = 0;
    }
    else
    {
        delete keyword.multiplier;
        keyword.flat = 0;
    }
}

/**
 * Switch a cost, effect or status between flat (weight per unit) and multiplier form (P x weight per unit). On starts at weight 0
 * (no change); off goes back to the repo's flat weight, else 0. Off drops the flag unless the repo spells it out.
 */
export function SetWeightForm(entry, repoEntry, multiply)
{
    if (multiply)
    {
        entry.multiplier = true;
        entry.weight = 0;
        return;
    }
    if (repoEntry && 'multiplier' in repoEntry)
    {
        entry.multiplier = false;
    }
    else
    {
        delete entry.multiplier;
    }
    entry.weight = repoEntry && repoEntry.multiplier !== true && Number.isFinite(repoEntry.weight)
        ? repoEntry.weight
        : 0;
}

/**
 * Switch a tag between flat (adds `weight`) and its multiplier: 'multiplier' starts at 1 (x1), 'pMultiplier' at 0.
 * Switching back to flat restores the repo's flat weight when the repo tag is flat, so on then off stages nothing.
 */
export function SetTagForm(tag, multKey, multiply, repoTag = null)
{
    delete tag.multiplier;
    delete tag.pMultiplier;
    const repoIsFlat = repoTag && repoTag.multiplier === undefined
        && repoTag.pMultiplier === undefined && Number.isFinite(repoTag.weight);
    tag.weight = !multiply && repoIsFlat ? repoTag.weight : 0;
    if (multiply)
    {
        tag[multKey] = multKey === 'multiplier' ? 1 : 0;
    }
}
