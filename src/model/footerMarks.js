// The marks a card's tags add to its footer, in tag order, each once. A tag draws one by its
// Footer mark column (Game rules > Tags); where they sit and how big each mark is is the footer
// settings of the Sigils list.
import { ActiveRailConfig } from './cardIconRailConfig.js';
import { ExpandCustomTags } from './customTags.js';
import {
    balanceCardSigils,
    balanceCardText,
    balanceCardTypes,
    nodes,
} from './effectConfig.js';
import {
    MarkBoxDeclarations,
    MarkBoxKeys,
    ResolveMarkBox,
} from './markBoxEdit.js';
import words from './footerMarks.json' with { type: 'json' };

/** Where the tags' marks sit against the category mark. */
export const FooterMarkPlacement = Object.freeze({ ...words.placements });

function sigilIdOf(value)
{
    const wanted = String(value ?? words.blank).toLowerCase();
    return balanceCardSigils.marks.some((mark) => mark.id.toLowerCase() === wanted)
        ? wanted
        : null;
}

function tagIdsOf(def)
{
    const expanded = ExpandCustomTags(def) ?? def;
    const lists = [
        expanded?.cardTags,
        expanded?.tags,
    ];
    return lists
        .filter(Array.isArray)
        .flat()
        .filter((tagId) => typeof tagId === typeof words.blank);
}

function footerSigilOf(tagId, tagRows)
{
    const row = tagRows.find((node) => node.id === tagId);
    return row
        ? sigilIdOf(row.footerSigil)
        : null;
}

/** The sigil ids a card's tags ask the footer to draw, in tag order, each once. */
export function FooterTagSigilIds(def, tagRows = nodes)
{
    const found = tagIdsOf(def)
        .map((tagId) => footerSigilOf(tagId, tagRows))
        .filter(Boolean);
    return [...new Set(found)];
}

/** The tag marks to draw: the card's own mark ids are never drawn a second time. */
export function FooterTagMarkIds(tagSigilIds, ownMarkIds)
{
    const drawn = new Set(ownMarkIds.filter(Boolean));
    return (tagSigilIds ?? []).filter((sigilId) => !drawn.has(sigilId));
}

/** Tag marks and the category's marks in the footer's order. */
export function FooterMarkOrder(
    tagMarkIds,
    ownMarkIds,
    config = balanceCardSigils.footer,
)
{
    return config.tagMarkPlacement === FooterMarkPlacement.after
        ? [...ownMarkIds, ...tagMarkIds]
        : [...tagMarkIds, ...ownMarkIds];
}

/** The footer box settings for a footer that holds this many marks (the last row covers more). */
export function FooterBoxFor(
    markCount,
    config = balanceCardSigils.footer,
)
{
    const rows = config[words.boxField][words.countKeyField];
    const counts = Object.keys(rows)
        .map(Number)
        .sort((left, right) => left - right);
    const wanted = counts.filter((count) => count <= Math.max(markCount, Math.min(...counts))).pop();
    return {
        ...config[words.boxField],
        ...rows[wanted],
    };
}

/** The accessible name of a footer: its marks' names in order, then the word is its own text. */
export function FooterMarkLabels(markIds, labelOf)
{
    return markIds
        .map(labelOf)
        .filter(Boolean)
        .join(words.labelSeparator);
}

/** How the footer's marks fit their box: an SVG preserveAspectRatio value. */
export function FooterFit(config = balanceCardSigils.footer)
{
    return config[words.boxField].fit;
}

/**
 * Studio follows the content editor: the marks each tag row names, and the footer settings,
 * replace the shipped ones until the page reloads.
 */
export function SetFooterMarkPreview({
    tagMarks = {},
    footer = null,
    foldRailSigils = {},
})
{
    for (const [tagId, railSigils] of Object.entries(foldRailSigils))
    {
        const rule = balanceCardText.foldTags?.[tagId];
        if (rule)
        {
            rule.railSigils = railSigils;
        }
    }
    for (const [tagId, marks] of Object.entries(tagMarks))
    {
        const row = nodes.find((node) => node.id === tagId);
        for (const field of words.tagMarkFields)
        {
            if (row)
            {
                row[field] = marks[field] ?? words.blank;
            }
        }
    }
    if (footer)
    {
        Object.assign(balanceCardSigils.footer, footer);
    }
}

/** One string that changes whenever a mark setting or a tag's marks do, for face caches. */
export function FooterMarkSignature()
{
    const tagMarks = nodes.map((node) => words.tagMarkFields.map((field) => node[field]));
    return JSON.stringify([
        tagMarks,
        balanceCardSigils.footer,
        balanceCardSigils.marks,
        balanceCardText.foldTags,
        ActiveRailConfig(),
        balanceCardTypes,
    ]);
}

/** The group's box: the footer's size for this many marks and its offset. */
export function FooterGroupBox(markCount, config = balanceCardSigils.footer)
{
    return {
        [MarkBoxKeys.size]: FooterBoxFor(markCount, config)[MarkBoxKeys.size],
        [MarkBoxKeys.offsetX]: config[MarkBoxKeys.offsetX],
        [MarkBoxKeys.offsetY]: config[MarkBoxKeys.offsetY],
    };
}

/** The CSS declarations that size and move one footer mark: its override over the group's. */
export function FooterMarkDeclarations(markId, markCount, config = balanceCardSigils.footer)
{
    const override = config[MarkBoxKeys.overrides]?.[markId];
    const box = ResolveMarkBox(FooterGroupBox(markCount, config), override);
    return MarkBoxDeclarations(box, words.markSizeVariable, words.units.cqw);
}
