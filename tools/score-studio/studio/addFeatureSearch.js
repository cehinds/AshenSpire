// Ranks the Add feature options for a search: name and id matches only, best match first.
// The rules (tiers, word break, value prefixes) are read from addFeatureSearch.json.
import searchRules from './addFeatureSearch.json' with { type: 'json' };

const TOKEN_BREAK = new RegExp(searchRules.tokenBreak);
const WORD_FLAG_NONE = -1;
const QUERY_WORD_BREAK = /\s+/;

function idWithoutPrefix(value)
{
    const prefix = searchRules.valuePrefixes.find(candidate => value.startsWith(candidate));
    return prefix
        ? value.slice(prefix.length)
        : value;
}

function tokensOf(text)
{
    return text.split(TOKEN_BREAK).filter(Boolean);
}

// Each tier tests one search word against a candidate name (label or id) and its tokens.
const TierTests = Object.freeze({
    exact: (word, name) => name === word,
    token: (word, name, tokens) => tokens.includes(word),
    prefix: (word, name, tokens) => tokens.some(token => token.startsWith(word)),
    contains: (word, name) => name.includes(word),
});

function bestTierIndex(word, names)
{
    const { order } = searchRules.tiers;
    const matched = order.findIndex(tier =>
        names.some(name => TierTests[tier](word, name.text, name.tokens))
    );
    return matched;
}

function nameCandidates(value, label)
{
    return [
        label.toLowerCase(),
        idWithoutPrefix(value).toLowerCase(),
    ].map(text => ({
        text,
        tokens: tokensOf(text),
    }));
}

/** The rank of one option for the search words (0 is best), or null when a word misses. */
export function AddFeatureRank(value, label, words)
{
    const names = nameCandidates(value, label);
    let worst = 0;
    for (const word of words)
    {
        const tier = bestTierIndex(word, names);
        if (tier === WORD_FLAG_NONE)
        {
            return null;
        }
        worst = Math.max(worst, tier);
    }
    return worst;
}

/** The options that match every word, best rank first; equal ranks keep their list order. */
export function RankAddFeatureOptions(options, words)
{
    if (!words.length)
    {
        return options;
    }
    return options
        .map(option => ({
            option,
            rank: AddFeatureRank(option[0], option[1], words),
        }))
        .filter(entry => entry.rank !== null)
        .sort((first, second) => first.rank - second.rank)
        .map(entry => entry.option);
}

/** The choices ({ value, label }) a typed query matches, best rank first; all when it is empty. */
export function RankFeatureChoices(choices, query)
{
    const words = query.toLowerCase().split(QUERY_WORD_BREAK).filter(Boolean);
    const pairs = choices.map(choice => [choice.value, String(choice.label)]);
    const ranked = RankAddFeatureOptions(pairs, words);
    return ranked.map(([value]) => choices.find(choice => choice.value === value));
}
