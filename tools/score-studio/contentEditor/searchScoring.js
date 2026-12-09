// Pure ranking and snippet helpers shared by the Game rules search box and the all-rules index.
import searchConfig from './rulesSearchIndex.json' with { type: 'json' };
import boxConfig from './sectionSearchBox.json' with { type: 'json' };

const { scores, numbers } = boxConfig;
const { textLimits, snippet: snippetConfig, text: words } = searchConfig;
const WORD_SPLIT = /[\s/_.-]+/;
const CAMEL_BOUNDARY = /([a-z0-9])([A-Z])/g;
const WHITESPACE_RUN = /\s+/g;

export function Normalized(value)
{
    return String(value ?? '').trim().toLowerCase();
}

function wordParts(label)
{
    return String(label ?? '')
        .replace(CAMEL_BOUNDARY, words.camelReplacement)
        .toLowerCase()
        .split(WORD_SPLIT);
}

/** Lower is better; `scores.none` means no match. `query` must already be normalized. */
export function ScoreMatch(
    label,
    meta,
    query,
    text = '',
)
{
    if (!query)
    {
        return scores.prefix;
    }
    const lowerLabel = Normalized(label);
    if (lowerLabel.startsWith(query))
    {
        return scores.prefix;
    }
    if (wordParts(label).some((part) => part.startsWith(query)))
    {
        return scores.wordStart;
    }
    if (lowerLabel.includes(query))
    {
        return scores.labelContains;
    }
    if (Normalized(meta).includes(query))
    {
        return scores.metaContains;
    }
    return Normalized(text).includes(query)
        ? scores.textContains
        : scores.none;
}

function collectLeaves(
    value,
    depth,
    leaves,
)
{
    if (typeof value === words.stringType)
    {
        leaves.push(value);
        return;
    }
    if (depth >= textLimits.maxDepth || !value || typeof value !== words.objectType)
    {
        return;
    }
    for (const child of Object.values(value))
    {
        collectLeaves(child, depth + numbers.one, leaves);
    }
}

/** Every string inside `value`, joined, capped so one huge entry cannot slow the search. */
export function StringLeavesText(value)
{
    const leaves = [];
    collectLeaves(value, numbers.zero, leaves);
    return leaves
        .join(words.leafSeparator)
        .slice(numbers.zero, textLimits.maxLength);
}

/** The text of a wording row: every form cell of one id. */
export function WordingRowText(table, id)
{
    return table.config.forms
        .map((form) => table.Cell(id, form.column))
        .filter(Boolean)
        .join(words.leafSeparator);
}

/** A short one-line excerpt of `text` centred on the first match of `query`. */
export function SnippetAround(text, query)
{
    const flat = String(text ?? '').replace(WHITESPACE_RUN, words.spaceReplacement).trim();
    const needle = Normalized(query);
    const index = flat.toLowerCase().indexOf(needle);
    if (!needle || index === numbers.none)
    {
        return '';
    }
    const start = Math.max(numbers.zero, index - snippetConfig.radius);
    const end = Math.min(flat.length, index + needle.length + snippetConfig.radius);
    const head = start > numbers.zero ? snippetConfig.ellipsis : '';
    const tail = end < flat.length ? snippetConfig.ellipsis : '';
    return `${head}${flat.slice(start, end).trim()}${tail}`;
}

/** The snippet around a match, else the start of the text, so a row always shows its words. */
export function TextPreview(text, query)
{
    const matched = SnippetAround(text, query);
    if (matched)
    {
        return matched;
    }
    const flat = String(text ?? '').replace(WHITESPACE_RUN, words.spaceReplacement).trim();
    const limit = snippetConfig.radius * numbers.two;
    return flat.length > limit
        ? `${flat.slice(numbers.zero, limit).trim()}${snippetConfig.ellipsis}`
        : flat;
}
