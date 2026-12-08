// Pure preview, tag collection, and bulk application for setting Card Type on matching cards.
import config from './cardTypeMigration.json' with { type: 'json' };

const {
    cardTaggingFamily,
    prefixes,
    scoringNotePrefix,
    searchSeparator,
    spellCampTag,
} = config;

function ensureTaggingIndex(cardTagging)
{
    if (!cardTagging)
    {
        return null;
    }
    if (cardTagging instanceof Map)
    {
        return cardTagging;
    }
    return BuildCardTaggingIndex(cardTagging);
}

export function BuildCardTaggingIndex(taggingRows)
{
    const index = new Map();
    for (const row of taggingRows || [])
    {
        if (row?.family !== cardTaggingFamily || !row.objectId || !row.tagId)
        {
            continue;
        }
        let tags = index.get(row.objectId);
        if (!tags)
        {
            tags = new Set();
            index.set(row.objectId, tags);
        }
        tags.add(row.tagId);
    }
    return index;
}

function addIndexedTags(tags, cardId, cardTaggingIndex)
{
    if (!cardTaggingIndex || !cardId)
    {
        return;
    }
    for (const tag of cardTaggingIndex.get(cardId) || [])
    {
        tags.add(tag);
    }
    if (cardId.startsWith(prefixes.coreCard))
    {
        const shortId = cardId.slice(prefixes.coreCard.length);
        for (const tag of cardTaggingIndex.get(shortId) || [])
        {
            tags.add(tag);
        }
    }
}

function cardOwnAndIndexedTags(card, cardTaggingIndex)
{
    const tags = new Set();
    for (const tag of card?.tags || [])
    {
        if (tag)
        {
            tags.add(tag);
        }
    }
    addIndexedTags(tags, card?.id, cardTaggingIndex);
    return tags;
}

export function CardFilterTokens(card, cardTagging)
{
    const cardTaggingIndex = ensureTaggingIndex(cardTagging);
    const tokens = cardOwnAndIndexedTags(card, cardTaggingIndex);
    for (const effect of card?.effects || [])
    {
        if (effect?.op)
        {
            tokens.add(`${prefixes.effect}${effect.op}`);
        }
    }
    for (const keyword of card?.keywords || [])
    {
        if (keyword)
        {
            tokens.add(`${prefixes.keyword}${keyword}`);
        }
    }
    return tokens;
}

function cardMatchesFilter(
    card,
    tag,
    skipSpells,
    cardTaggingIndex,
)
{
    if (!tag)
    {
        return false;
    }
    const ownTags = cardOwnAndIndexedTags(card, cardTaggingIndex);
    if (skipSpells && ownTags.has(spellCampTag))
    {
        return false;
    }
    if (tag.startsWith(prefixes.effect))
    {
        const op = tag.slice(prefixes.effect.length);
        return (card?.effects || []).some(effect => effect?.op === op);
    }
    if (tag.startsWith(prefixes.keyword))
    {
        const keyword = tag.slice(prefixes.keyword.length);
        return (card?.keywords || []).includes(keyword);
    }
    return ownTags.has(tag);
}

export function CollectCardTags(cards, options = {})
{
    const cardTaggingIndex = ensureTaggingIndex(options.cardTagging);
    const seen = new Set();
    for (const card of cards || [])
    {
        for (const tag of cardOwnAndIndexedTags(card, cardTaggingIndex))
        {
            seen.add(tag);
        }
    }
    for (const tag of options.extraTags || [])
    {
        if (tag)
        {
            seen.add(tag);
        }
    }
    for (const tag of options.registeredTags || [])
    {
        if (tag?.id)
        {
            seen.add(tag.id);
        }
    }
    for (const tag of options.customTags || [])
    {
        const id = tag?.id || tag?.value;
        if (id)
        {
            seen.add(id);
        }
    }
    for (const key of Object.keys(options.scoringTags || {}))
    {
        if (key && !key.startsWith(scoringNotePrefix))
        {
            seen.add(key);
        }
    }
    return [...seen].sort((first, second) => first.localeCompare(second));
}

function ensureChoiceEntry(entries, id)
{
    let entry = entries.get(id);
    if (!entry)
    {
        entry = {
            id,
            label: '',
            badge: '',
            searchParts: new Set([id]),
        };
        entries.set(id, entry);
    }
    return entry;
}

function recordSearchTerms(entry, values)
{
    for (const value of values)
    {
        if (value)
        {
            entry.searchParts.add(value);
        }
    }
}

function addCatalogChoices(entries, options)
{
    const {
        registeredTags = [],
        customTags = [],
        scoringTags = {},
        effectOptions = [],
        badges = {},
    } = options;
    for (const tag of registeredTags)
    {
        if (!tag?.id)
        {
            continue;
        }
        const entry = ensureChoiceEntry(entries, tag.id);
        entry.label = tag.label || entry.label;
        recordSearchTerms(entry, [tag.label, tag.blurb, tag.domain]);
    }
    for (const tag of customTags)
    {
        const id = tag?.id || tag?.value;
        if (!id)
        {
            continue;
        }
        const entry = ensureChoiceEntry(entries, id);
        const label = tag.label || tag.name || '';
        entry.label = entry.label || label;
        recordSearchTerms(entry, [label, tag.hint]);
    }
    for (const [key, weight] of Object.entries(scoringTags || {}))
    {
        if (!key || key.startsWith(scoringNotePrefix))
        {
            continue;
        }
        const entry = ensureChoiceEntry(entries, key);
        const label = weight?.label || '';
        entry.label = entry.label || label;
        recordSearchTerms(entry, [label]);
    }
    for (const [value, label] of effectOptions)
    {
        if (!value)
        {
            continue;
        }
        const entry = ensureChoiceEntry(entries, value);
        entry.label = label || entry.label;
        entry.badge = badges.effect || '';
        recordSearchTerms(entry, [label, value.slice(prefixes.effect.length)]);
    }
}

function countCardTokens(cards, cardTaggingIndex, entries, badges)
{
    const counts = new Map();
    for (const card of cards || [])
    {
        for (const token of CardFilterTokens(card, cardTaggingIndex))
        {
            counts.set(token, (counts.get(token) || 0) + 1);
            const entry = ensureChoiceEntry(entries, token);
            if (token.startsWith(prefixes.effect))
            {
                entry.badge = entry.badge || badges.effect || '';
                recordSearchTerms(entry, [token.slice(prefixes.effect.length)]);
            }
            else if (token.startsWith(prefixes.keyword))
            {
                entry.badge = entry.badge || badges.keyword || '';
                recordSearchTerms(entry, [token.slice(prefixes.keyword.length)]);
            }
        }
    }
    return counts;
}

function formatChoiceLabel(entry, formatLabelWithId)
{
    if (!entry.label || entry.label.toLowerCase() === entry.id.toLowerCase())
    {
        return entry.id;
    }
    if (formatLabelWithId)
    {
        return formatLabelWithId({
            label: entry.label,
            id: entry.id,
        });
    }
    return entry.label;
}

function compareChoices(first, second)
{
    const firstHasMatches = first.matchCount > 0;
    const secondHasMatches = second.matchCount > 0;
    if (firstHasMatches !== secondHasMatches)
    {
        return firstHasMatches
            ? -1
            : 1;
    }
    return first.id.localeCompare(second.id);
}

export function BuildMigrationTagChoices(cards, options = {})
{
    const cardTaggingIndex = ensureTaggingIndex(options.cardTagging);
    const entries = new Map();
    const badges = options.badges || {};
    addCatalogChoices(entries, options);
    const counts = countCardTokens(cards, cardTaggingIndex, entries, badges);
    const choices = [];
    for (const entry of entries.values())
    {
        const matchCount = counts.get(entry.id) || 0;
        const label = formatChoiceLabel(entry, options.formatLabelWithId);
        choices.push({
            id: entry.id,
            label,
            badge: entry.badge,
            meta: options.formatCount
                ? options.formatCount(matchCount)
                : String(matchCount),
            searchText: [...entry.searchParts].join(searchSeparator),
            matchCount,
        });
    }
    return choices.sort(compareChoices);
}

export function PreviewCardTypeMigration(cards, options)
{
    const {
        tag,
        targetCardType,
        skipSpells,
        resolveFooter,
        cardTagging,
    } = options;
    const cardTaggingIndex = ensureTaggingIndex(cardTagging);
    const changedRows = [];
    const sameRows = [];
    for (const card of cards || [])
    {
        if (
            !cardMatchesFilter(
                card,
                tag,
                skipSpells,
                cardTaggingIndex,
            )
        )
        {
            continue;
        }
        const beforeFooter = resolveFooter(card);
        const afterFooter = resolveFooter({
            ...card,
            cardType: targetCardType,
        });
        const changed = beforeFooter !== afterFooter;
        const row = {
            id: card.id,
            name: card.name,
            beforeFooter,
            afterFooter,
            changed,
            alreadySame: !changed,
            needsUpdate: card.cardType !== targetCardType,
        };
        if (changed)
        {
            changedRows.push(row);
        }
        else
        {
            sameRows.push(row);
        }
    }
    return [...changedRows, ...sameRows];
}

export function ApplyCardTypeMigration(cards, options)
{
    const {
        tag,
        targetCardType,
        keepTags,
        skipSpells,
        applyKind,
        cardTagging,
    } = options;
    const cardTaggingIndex = ensureTaggingIndex(cardTagging);
    let updatedCount = 0;
    for (const card of cards || [])
    {
        if (
            !cardMatchesFilter(
                card,
                tag,
                skipSpells,
                cardTaggingIndex,
            )
        )
        {
            continue;
        }
        if (card.cardType === targetCardType)
        {
            continue;
        }
        if (keepTags)
        {
            card.cardType = targetCardType;
        }
        else if (applyKind)
        {
            applyKind(card, targetCardType);
        }
        else
        {
            continue;
        }
        card._edited = true;
        updatedCount += 1;
    }
    return updatedCount;
}
