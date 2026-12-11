// Which mark a card's trait tag draws down the right edge: a sigil from the Sigils list, or the
// tag's own glyph. A tag that folds into a trigger (Chain) may pick its mark by the stance.
import { TagFold } from './cardTextGrammar.js';
import { ExpandCustomTags } from './customTags.js';
import {
    balanceCardSigils,
    balanceCardText,
    nodes,
} from './effectConfig.js';
import words from './railMarks.json' with { type: 'json' };

const BLANK = '';

/** The mark kinds a tag can name: its own glyph, or a sigil id. */
export const RailMarkKind = Object.freeze({
    glyph: 'glyph',
    sigil: 'sigil',
});

function sigilKnown(sigilId)
{
    const wanted = sigilId.toLowerCase();
    return balanceCardSigils.marks.some((mark) => mark.id.toLowerCase() === wanted);
}

function markOf(value)
{
    const named = String(value ?? BLANK);
    if (words.glyphMarks.includes(named))
    {
        return { kind: RailMarkKind.glyph };
    }
    return named && sigilKnown(named)
        ? {
            kind: RailMarkKind.sigil,
            sigil: named.toLowerCase(),
        }
        : null;
}

// The conditions a trigger holds that are not negated, joined groups opened.
function plainPredicates(condition)
{
    if (!condition || condition.p === words.notPredicate)
    {
        return [];
    }
    return words.joinPredicates.includes(condition.p)
        ? (condition[words.predicateList] || []).flatMap(plainPredicates)
        : [condition];
}

function foldedStance(def, tagId)
{
    const triggers = ExpandCustomTags(def)?.triggers || [];
    for (const trigger of triggers)
    {
        const fold = TagFold([tagId], trigger.on, plainPredicates(trigger.if));
        if (fold)
        {
            return fold.stance;
        }
    }
    return BLANK;
}

function stanceMark(def, tagId)
{
    const stanceMarks = balanceCardText.foldTags?.[tagId]?.railSigils;
    if (!stanceMarks)
    {
        return null;
    }
    const key = foldedStance(def, tagId) || words.anyStanceKey;
    return markOf(stanceMarks[key]);
}

function tagMark(tagId)
{
    return markOf(nodes.find((node) => node.id === tagId)?.railSigil);
}

/** The right-edge mark a card's tag draws ({ kind, sigil? }), or null when it draws none. */
export function RailMarkFor(def, tagId)
{
    return stanceMark(def, tagId) ?? tagMark(tagId);
}
