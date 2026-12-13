import config from '../config/propertyLayout.json' with { type: 'json' };
import { ScoreCardEntry } from '../../cardModel.js';
import { FormatScore } from '../../inspectorScore.js';
import { RarityDiscountOf } from '../../scoreBreakdown.js';
import { state } from '../../studioState.js';
import { WEIGHT_KEY_SEPARATOR } from '../../weightRows.js';
import { ShownScoring } from '../../weightStaging.js';

const { score, words, space, join, line } = config;

/** The same engine calculation powers every visible field in a single render. */
export function CardScoreSnapshot(card, scoring = ShownScoring())
{
    return {
        scored: ScoreCardEntry(card, scoring),
        scoring,
        pending: scoring !== state.scoring,
    };
}

/** Reads signed parts from the scorer, including category multipliers and rarity discounts. */
export function FieldContribution(row, snapshot)
{
    const { scored, scoring } = snapshot;
    const key = row.weight.key;
    const split = key.indexOf(WEIGHT_KEY_SEPARATOR);
    const group = key.slice(0, split);
    const id = key.slice(split + WEIGHT_KEY_SEPARATOR.length);
    if (group === score.rarityGroup)
    {
        return { value: -RarityDiscountOf(scored.face.rarity, scoring) || 0 };
    }
    const part = group === score.categoryGroup
        ? score.categoryPrefix + id
        : score.partKeys[row.id];
    const units = scored.face[score.fields[row.id]];
    const per = Number(scoring[group]?.[id]?.per);
    return {
        value: scored.parts[part] ?? 0,
        units,
        per: Number.isFinite(per) && per > 0 ? per : 1,
    };
}

/** Human-readable distinction between the weight, scored amount and final card total. */
export function ContributionText(row, snapshot, weight)
{
    const { scored, pending } = snapshot;
    const { value, per, units } = FieldContribution(row, snapshot);
    const fields = [words.field, weight];
    const amount = Number.isFinite(units);
    if (amount)
    {
        fields.push(words.per, per);
    }
    const total = [words.total, FormatScore(value), words.score].join(space);
    const status = pending ? words.pending : words.active;
    const result = [status, scored.cp, words.score].join(space);
    return [
        fields.join(space),
        amount ? [words.units + space + units, total].join(join) : total,
        scored.overridden ? [result, words.override].join(join) : result,
        words.scope,
    ].join(line);
}
