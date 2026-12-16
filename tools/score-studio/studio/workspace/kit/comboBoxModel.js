// The rules of the combobox list with no page in them: an id's path of parents, how close a
// text matches a word, the grouped tree of a list, and the orders the list can take. The words
// of the rules (separators, scores, sorts) are in comboBox.json.
import config from './comboBox.json' with { type: 'json' };

const { tree } = config;
const { scores } = tree;
const FIRST = 0;
const NEXT = 1;
const NONE = 0;

function splitAny(text, separators)
{
    const marks = new Set(separators);
    const parts = [];
    let current = [];
    for (const letter of text)
    {
        if (marks.has(letter))
        {
            parts.push(current.join(config.empty));
            current = [];
        }
        else
        {
            current.push(letter);
        }
    }
    parts.push(current.join(config.empty));
    return parts.filter(Boolean);
}

/**
 * The parents of an id and its own last word: a known prefix followed by any separator splits
 * first, then the rest splits at the plain separators ("ability:ash-opener" gives ability and
 * ash-opener; "a.b.c" gives a, b, c; "custom-LoadedTag" gives custom, LoadedTag).
 */
export function PathOf(id, prefixes = [])
{
    const text = String(id ?? config.empty);
    const prefix = prefixes.find((known) => text.startsWith(known)
        && tree.prefixSeparators.includes(text[known.length] ?? config.empty)
        && text.length > known.length + NEXT);
    if (prefix)
    {
        const rest = text.slice(prefix.length + NEXT);
        return [prefix, ...splitAny(rest, tree.separators)].slice(FIRST, tree.maxDepth);
    }
    return splitAny(text, tree.separators).slice(FIRST, tree.maxDepth);
}

function isWordStart(text, at)
{
    return at === FIRST || tree.wordBreaks.includes(text[at - NEXT]);
}

function isSubsequence(query, text)
{
    let at = FIRST;
    for (const letter of text)
    {
        if (letter === query[at])
        {
            at += NEXT;
        }
    }
    return at === query.length;
}

/** How close `query` is to `text`: exact, prefix, start of a word, inside, scattered, or none. */
export function MatchScore(query, text)
{
    const needle = String(query ?? config.empty).trim().toLowerCase();
    const hay = String(text ?? config.empty).toLowerCase();
    if (!needle)
    {
        return scores.substring;
    }
    if (hay === needle)
    {
        return scores.exact;
    }
    if (hay.startsWith(needle))
    {
        return scores.prefix;
    }
    const at = hay.indexOf(needle);
    if (at >= FIRST)
    {
        return isWordStart(hay, at)
            ? scores.wordStart
            : scores.substring;
    }
    return isSubsequence(needle, hay)
        ? scores.subsequence
        : scores.none;
}

/** The best score of a choice over its label, value, hint and domain. */
export function ChoiceScore(query, choice)
{
    return Math.max(...[choice.label, choice.value, choice.hint, choice.domain]
        .map((text) => MatchScore(query, text)));
}

/** The choices that match, closest first, then alphabetical by label. */
export function RankChoices(choices, query)
{
    const ranked = choices
        .map((choice) => ({
            choice,
            score: ChoiceScore(query, choice),
        }))
        .filter((entry) => entry.score > scores.none);
    ranked.sort((first, second) => second.score - first.score
        || compareLabel(first.choice, second.choice));
    return ranked.map((entry) => entry.choice);
}

function compareLabel(first, second)
{
    return String(first.label ?? first.value).localeCompare(String(second.label ?? second.value));
}

/**
 * Nested groups from the choices' paths: { label, path, children, items }, every level sorted
 * alphabetically; a choice sits in the group of its parents. `keepOrder` keeps ranked order.
 */
export function BuildTree(choices, prefixes = [], keepOrder = false)
{
    const root = {
        label: config.empty,
        path: [],
        children: new Map(),
        items: [],
    };
    for (const choice of choices)
    {
        const parents = PathOf(choice.value, prefixes).slice(FIRST, -NEXT);
        let node = root;
        for (const parent of parents)
        {
            node = childOf(node, parent);
        }
        node.items.push(choice);
    }
    return finish(root, keepOrder);
}

function childOf(node, label)
{
    if (!node.children.has(label))
    {
        node.children.set(label, {
            label,
            path: [...node.path, label],
            children: new Map(),
            items: [],
        });
    }
    return node.children.get(label);
}

function finish(node, keepOrder)
{
    const children = [...node.children.values()]
        .map((child) => finish(child, keepOrder))
        .sort((first, second) => first.label.localeCompare(second.label));
    const items = keepOrder
        ? node.items
        : [...node.items].sort(compareLabel);
    return {
        ...node,
        children,
        items,
    };
}

/** The total choices under a group, itself and below. */
export function GroupCount(node)
{
    return node.items.length
        + node.children.reduce((sum, child) => sum + GroupCount(child), NONE);
}

/** One list in a sort order: alphabetical and domain stay a tree; the others are flat. */
export function OrderChoices(choices, sort, usage = {})
{
    const byUsage = (first, second) => (usage[second.value] ?? NONE)
        - (usage[first.value] ?? NONE);
    const flat = {
        mostUsed: () => [...choices].sort((first, second) => byUsage(first, second)
            || compareLabel(first, second)),
        recent: () => [...choices].sort((first, second) => byUsage(first, second)),
        domain: () => [...choices].sort((first, second) => String(first.domain)
            .localeCompare(String(second.domain)) || compareLabel(first, second)),
    };
    return flat[sort]?.() ?? choices;
}
