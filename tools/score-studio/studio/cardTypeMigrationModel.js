// Pure preview and bulk application for setting Card Type on all cards matching a tag.
import config from './cardTypeMigration.json' with { type: 'json' };

const { spellCampTag } = config;

function cardMatchesFilter(card, tag, skipSpells)
{
    const tags = card?.tags || [];
    if (!tag || !tags.includes(tag))
    {
        return false;
    }
    if (skipSpells && tags.includes(spellCampTag))
    {
        return false;
    }
    return true;
}

/** Sorted unique tags found across all cards in the workspace. */
export function CollectCardTags(cards)
{
    const seen = new Set();
    for (const card of cards || [])
    {
        for (const tag of card?.tags || [])
        {
            seen.add(tag);
        }
    }
    return [...seen].sort((first, second) => first.localeCompare(second));
}

/** Lists every matching card whose Card Type or footer word will change. */
export function PreviewCardTypeMigration(cards, options)
{
    const {
        tag,
        targetCardType,
        skipSpells,
        resolveFooter,
    } = options;
    const rows = [];
    for (const card of cards || [])
    {
        if (!cardMatchesFilter(card, tag, skipSpells))
        {
            continue;
        }
        const beforeFooter = resolveFooter(card);
        const afterFooter = resolveFooter({
            ...card,
            cardType: targetCardType,
        });
        if (card.cardType === targetCardType && beforeFooter === afterFooter)
        {
            continue;
        }
        rows.push({
            id: card.id,
            name: card.name,
            beforeFooter,
            afterFooter,
        });
    }
    return rows;
}

/** Applies `targetCardType` to matching cards, keeping existing tags when `keepTags` is true. */
export function ApplyCardTypeMigration(cards, options)
{
    const {
        tag,
        targetCardType,
        keepTags,
        skipSpells,
        applyKind,
    } = options;
    let updatedCount = 0;
    for (const card of cards || [])
    {
        if (!cardMatchesFilter(card, tag, skipSpells))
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
        card._edited = true;
        updatedCount += 1;
    }
    return updatedCount;
}
