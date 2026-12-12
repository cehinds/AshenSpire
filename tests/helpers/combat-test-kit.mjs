// Small helpers the JSON-driven combat reaction tests share.
import copyRules from '../fixtures/card-copy-rules.json' with { type: 'json' };

/**
 * A JSON round trip, the shape a save keeps.
 * @param {object} value Anything JSON can hold.
 * @returns {object} A deep copy.
 */
export function Persist(value)
{
    return JSON.parse(JSON.stringify(value));
}

/**
 * The rows whose fields all equal the criteria.
 * @param {object[]} rows The rows to filter.
 * @param {object} criteria Field values a row must carry.
 * @returns {object[]} The matching rows.
 */
export function Select(rows, criteria)
{
    return rows.filter(row => Object.entries(criteria).every(([key, value]) => row[key] === value));
}

/**
 * How many rows match the criteria.
 * @param {object[]} rows The rows to count in.
 * @param {object} criteria Field values a row must carry.
 * @returns {number} The match count.
 */
export function CountOf(rows, criteria)
{
    return Select(rows, criteria).length;
}

/**
 * A copy of a command template with its overrides applied.
 * @param {object} template A command from the fixture.
 * @param {object} overrides Fields to set on the copy.
 * @returns {object} The command to send.
 */
export function Command(template, overrides = {})
{
    return {
        ...structuredClone(template),
        ...overrides,
    };
}

/**
 * The indexes 0..count-1, for walking a fixed number of steps.
 * @param {number} count How many steps.
 * @returns {number[]} The indexes.
 */
export function Steps(count)
{
    return [...Array(count).keys()];
}

const CARD_FAMILY = copyRules.family;

function cardTagSets(content)
{
    const byCard = new Map();
    for (const row of content.tagging)
    {
        if (row.family !== CARD_FAMILY)
        {
            continue;
        }
        const tags = byCard.get(row.objectId) ?? new Set();
        tags.add(row.tagId);
        byCard.set(row.objectId, tags);
    }
    return byCard;
}

/**
 * The first card that has every wanted tag and the wanted type, found by what it is, not by id.
 * @param {object} content A content bundle.
 * @param {object} selector The wanted `tags`, optional `withoutTags` and `type`.
 * @returns {object} The card.
 */
export function FindCard(content, selector)
{
    const byCard = cardTagSets(content);
    const found = content.cards.find(card =>
    {
        const tags = byCard.get(card.id) ?? new Set();
        const typed = !selector.type || card.type === selector.type;
        const wanted = selector.tags.every(tag => tags.has(tag));
        const unwanted = (selector.withoutTags ?? []).some(tag => tags.has(tag));
        return typed && wanted && !unwanted;
    });
    if (!found)
    {
        throw new Error(JSON.stringify(selector));
    }
    return found;
}

function copiedCard(source, spec)
{
    const card = {
        ...source,
        ...structuredClone(spec.fields ?? {}),
        id: spec.id,
    };
    for (const field of spec.clearFields ?? [])
    {
        card[field] = undefined;
    }
    if (spec.effects)
    {
        card.effects = structuredClone(spec.effects);
    }
    if (spec.prependEffects)
    {
        card.effects = [...structuredClone(spec.prependEffects), ...source.effects];
    }
    return card;
}

function copiedTags(
    content,
    source,
    spec,
)
{
    const copies = content.tagging
        .filter(row => row.family === CARD_FAMILY && row.objectId === source.id)
        .map(row => ({
            ...row,
            objectId: spec.id,
        }));
    const added = (spec.addTags ?? []).map(tagId => ({
        family: CARD_FAMILY,
        scope: copyRules.scope,
        objectId: spec.id,
        tagId,
    }));
    return [...copies, ...added];
}

/**
 * The content plus test-owned copies of shipped cards, each found by tags and given its own id.
 * @param {object} content A content bundle.
 * @param {object[]} specs Each spec: id, from (selector) or fromCopy, and the changes.
 * @returns {object} The content with the copies and their tags added.
 */
export function WithCardCopies(content, specs)
{
    let current = content;
    for (const spec of specs)
    {
        const source = spec.fromCopy
            ? current.cards.find(card => card.id === spec.fromCopy)
            : FindCard(current, spec.from);
        current = {
            ...current,
            cards: [...current.cards, copiedCard(source, spec)],
            tagging: [
                ...current.tagging,
                ...copiedTags(
                    current,
                    source,
                    spec,
                ),
            ],
        };
    }
    return current;
}
