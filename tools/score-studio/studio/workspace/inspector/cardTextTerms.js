// Which words and {tokens} of a card's text link to a Wording row. No DOM, so a node test can
// load it; the templates, aliases, ignored terms and patterns are all in cardTextLinks.json.
import cardTextLinks from '../config/cardTextLinks.json' with { type: 'json' };
import { FillTemplate } from '../../../../../src/model/textTemplate.js';

function termPattern(links)
{
    const { token, word, flags, separator } = links.patterns;
    return new RegExp([token, word].join(separator), flags);
}

function termOf(match, links)
{
    const { token, word } = links.patterns.groups;
    const { groups } = match;
    return groups[token] ?? groups[word].toLowerCase();
}

function rowFor(term, rowIds, links)
{
    if (links.ignore.includes(term))
    {
        return null;
    }
    const alias = links.aliases[term];
    if (alias && rowIds.has(alias))
    {
        return alias;
    }
    const candidates = links.rowTemplates.map((template) =>
    {
        return FillTemplate(template, { [links.termToken]: term });
    });
    return candidates.find((candidate) => rowIds.has(candidate)) ?? null;
}

function appendPlain(segments, text)
{
    if (!text)
    {
        return;
    }
    const last = segments[segments.length - 1];
    if (last && last.rowId === null)
    {
        last.text += text;
        return;
    }
    segments.push({
        text,
        rowId: null,
    });
}

/** The text cut into [{ text, rowId }]: linked terms carry their row id, plain runs carry null. */
export function LinkSegments(text, rowIds, links = cardTextLinks)
{
    const segments = [];
    let position = 0;
    for (const match of text.matchAll(termPattern(links)))
    {
        const rowId = rowFor(termOf(match, links), rowIds, links);
        if (rowId === null)
        {
            continue;
        }
        appendPlain(segments, text.slice(position, match.index));
        segments.push({
            text: match[0],
            rowId,
        });
        position = match.index + match[0].length;
    }
    appendPlain(segments, text.slice(position));
    return segments;
}

/** True when at least one segment links to a row. */
export function HasLinks(segments)
{
    return segments.some((segment) => segment.rowId !== null);
}
