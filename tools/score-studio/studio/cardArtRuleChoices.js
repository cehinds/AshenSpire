import { CardArtRuleMatches } from '../../../src/ui/globalCardArtLayers.js';
import { ProjectEditedCard } from './cardText.js';
import { StudioText } from '../studioText.js';
import { state } from './studioState.js';
import { studioRegistries } from './studioCore.js';

function cardRuleSubject(card)
{
    return card?._edited || card?._custom ? ProjectEditedCard(card) : card;
}

export function CurrentCardRuleScope()
{
    const card = cardRuleSubject(state.cards.find(entry => entry.id === state.selectedCardId));
    const tags = [...(card?.cardTags || []), ...(card?.tags || [])];
    const tag = tags.map(entry => typeof entry === 'string' ? entry : entry?.id).find(Boolean);
    if (tag)
    {
        return { matchKind: 'tag', matchValue: tag };
    }
    return { matchKind: 'type', matchValue: card?.type || '' };
}

export function RuleMatchOptions(kind, current)
{
    const choices = new Map();
    function add(id, label = id)
    {
        if (id && !choices.has(id))
        {
            choices.set(id, label || id);
        }
    }
    if (kind === 'tag')
    {
        for (const tag of studioRegistries.tags || [])
        {
            const label = tag.label && tag.label !== tag.id
                ? StudioText('artTab.rules.tagLabel', { label: tag.label, id: tag.id })
                : tag.id;
            add(tag.id, label);
        }
    }
    if (kind === 'status')
    {
        for (const status of studioRegistries.statuses.all())
        {
            add(status.id, status.name);
        }
    }
    for (const card of kind === 'status' ? [] : state.cards)
    {
        const subject = cardRuleSubject(card);
        if (kind === 'type')
        {
            add(subject.type);
        }
        if (kind === 'tag')
        {
            for (const tag of [...(subject.tags || []), ...(subject.cardTags || [])])
            {
                add(typeof tag === 'string' ? tag : tag?.id);
            }
        }
    }
    add(current);
    return [...choices].sort((first, second) => first[1].localeCompare(second[1]));
}

export function RuleCoverage(rule)
{
    let count = 0;
    let selected = false;
    for (const card of state.cards)
    {
        if (CardArtRuleMatches(cardRuleSubject(card), rule))
        {
            count += 1;
            selected ||= card.id === state.selectedCardId;
        }
    }
    return StudioText(selected ? 'artTab.rules.matchesSelected' : 'artTab.rules.missesSelected', {
        count,
        total: state.cards.length,
    });
}
