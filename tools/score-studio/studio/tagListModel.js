// The tags a rule's Card Tag can name: the custom tags in balance plus every distinct tag on the
// cards of the active game package, each shown once however it is cased, with how many cards
// carry it. Never a card id or a card name. Pure.

const NONE = 0;
const STEP = 1;

function caseKey(tag)
{
    return String(tag).trim().toLowerCase();
}

function entryOf(tag, count)
{
    return {
        id: String(tag).trim(),
        count,
    };
}

function uniqueTags(tags)
{
    const seen = new Set();
    return (tags || []).filter(tag =>
    {
        const key = caseKey(tag);
        const isNew = key !== '' && !seen.has(key);
        seen.add(key);
        return isNew;
    });
}

/** [{ id, count }] by id: a custom tag keeps its own spelling; count is the cards carrying it. */
export function TagCounts(cards, customTags)
{
    const found = new Map();
    (customTags || []).forEach(tag =>
    {
        const id = tag.id ?? tag;
        if (caseKey(id) !== '' && !found.has(caseKey(id)))
        {
            found.set(caseKey(id), entryOf(id, NONE));
        }
    });
    (cards || []).forEach(card => uniqueTags(card.tags).forEach(tag =>
    {
        const known = found.get(caseKey(tag));
        if (known)
        {
            known.count += STEP;
            return;
        }
        found.set(caseKey(tag), entryOf(tag, STEP));
    }));
    return [...found.values()].sort((first, second) => first.id.localeCompare(second.id));
}
