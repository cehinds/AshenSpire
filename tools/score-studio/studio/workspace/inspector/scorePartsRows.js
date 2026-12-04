// The rows of the Score parts section: the CP and rank, then every part of the score with the
// rarity discount and the rounding as parts of their own, so the rows add up to the CP shown.
// Nothing here changes the card or the scoring.
import inspector from '../config/inspector.json' with { type: 'json' };
import { RankName, ScoreCard } from '../../../../../src/model/combatPower.js';
import { StudioText } from '../../../studioText.js';
import { state } from '../../studioState.js';
import { ScoreCardEntry } from '../../cardModel.js';
import { DescribePartKey, FeatureTitleText } from '../../featureText.js';
import { FormatScore } from '../../inspectorScore.js';
import { PartLabelAndTitle, RarityDiscountOf } from '../../scoreBreakdown.js';
import { PartsWithAreaSplit } from '../../scorePartsSplit.js';
import { Capitalise } from '../../studioCore.js';

const { scoreRowIds, scoreParts } = inspector.studioSections;
const SCORE_TEXT = 'workspaceInspector.studio.scoreParts';
const NO_PARTS = {};
const NO_NUMBER = 0;
const CAMEL_BOUNDARY = /([a-z])([A-Z])/g;
const SPACED = '$1 $2';

/** What the rows read from outside the card: its score, parts, rarity discount and words. */
export const ScorePartsDeps = Object.freeze({
    scoreOf: (def) => ScoreCardEntry(def),
    rawOf: (scored) => ScoreCard(scored.face, state.scoring).raw,
    partsOf: (scored) => PartsWithAreaSplit(scored, state.scoring) || NO_PARTS,
    rarityDiscountOf: (rarity) => RarityDiscountOf(rarity),
    partWordsOf: (scored, key) => PartLabelAndTitle(scored, key),
    partTipOf: (key) =>
    {
        const info = DescribePartKey(key);
        return info
            ? FeatureTitleText(info)
            : '';
    },
    formatScore: FormatScore,
    rankNameOf: RankName,
});

function words(path, tokens)
{
    return StudioText(`${SCORE_TEXT}.${path}`, tokens);
}

// pullRetreat reads "Pull retreat"; a key that is already words keeps its capitals.
function readable(name)
{
    const spaced = name.replace(CAMEL_BOUNDARY, SPACED);
    return spaced === name
        ? Capitalise(name)
        : Capitalise(spaced.toLowerCase());
}

function prefixOf(key)
{
    return scoreParts.prefixes.find((entry) => key.startsWith(entry.prefix));
}

function labelOf(key)
{
    const entry = prefixOf(key);
    if (!entry)
    {
        return readable(key);
    }
    return words(`prefixes.${entry.key}`, { name: readable(key.slice(entry.prefix.length)) });
}

function tipOf(key, deps)
{
    const described = deps.partTipOf(key);
    if (described)
    {
        return described;
    }
    const entry = prefixOf(key);
    if (entry)
    {
        return words(`prefixTips.${entry.key}`, { name: readable(key.slice(entry.prefix.length)) });
    }
    const path = `tips.${key}`;
    const text = words(path);
    return text === `${SCORE_TEXT}.${path}`
        ? ''
        : text;
}

function partRow(scored, key, value, deps)
{
    const { label, title } = deps.partWordsOf(scored, key);
    // The Breakdown's own words stay (the area share, a multiplier suffix); a bare key is read.
    const named = label.startsWith(key)
        ? `${labelOf(key)}${label.slice(key.length)}`
        : label;
    return {
        id: `part:${key}`,
        label: named,
        tip: title || tipOf(key, deps),
        text: deps.formatScore(value),
        value,
    };
}

function rarityRow(scored, discount, deps)
{
    const value = -discount;
    return {
        id: scoreRowIds.rarity,
        label: words('rarity', { rarity: Capitalise(scored.rarity) }),
        tip: words('rarityTip', { discount }),
        text: deps.formatScore(value),
        value,
    };
}

function roundingRow(value, deps)
{
    return {
        id: scoreRowIds.rounding,
        label: words('rounding'),
        tip: words('roundingTip'),
        text: deps.formatScore(value),
        value,
    };
}

function isShown(row, deps)
{
    return deps.formatScore(row.value) !== deps.formatScore(NO_NUMBER);
}

function cpRows(scored, scoredCp, deps)
{
    const shown = Math.round(scored.cp);
    const overridden = Boolean(scored.overridden);
    const rows = [
        {
            id: scoreRowIds.cp,
            label: words('cp'),
            tip: words('cpTip'),
            text: overridden
                ? words('cpOverridden', { cp: shown })
                : String(shown),
        },
    ];
    if (overridden)
    {
        rows.push({
            id: scoreRowIds.scored,
            label: words('scored'),
            tip: words('scoredTip'),
            text: String(scoredCp),
        });
    }
    rows.push({
        id: scoreRowIds.rank,
        label: words('rank'),
        tip: words('rankTip'),
        text: deps.rankNameOf(scored.rank),
    });
    return rows;
}

/**
 * The CP and rank, then each part of the score that is not zero, the biggest first. The parts,
 * the rarity discount and the rounding of the raw score add up to the CP (the scored CP while an
 * override replaces it).
 */
export function PartRows(def, deps = ScorePartsDeps)
{
    const scored = deps.scoreOf(def);
    const parts = deps.partsOf(scored);
    const raw = deps.rawOf(scored);
    const discount = deps.rarityDiscountOf(scored.rarity);
    const sum = Object.values(parts).reduce((total, value) => total + value, NO_NUMBER);
    const rows = [
        ...Object.entries(parts).map(([key, value]) => partRow(scored, key, value, deps)),
        rarityRow(scored, discount, deps),
    ]
        .filter((row) => isShown(row, deps))
        .sort((first, second) => Math.abs(second.value) - Math.abs(first.value));
    const rounding = roundingRow(raw - sum, deps);
    return [
        ...cpRows(scored, raw - discount, deps),
        ...rows,
        ...(isShown(rounding, deps)
            ? [rounding]
            : []),
    ];
}
