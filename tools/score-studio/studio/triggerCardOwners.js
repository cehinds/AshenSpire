import config from './triggerBuilder.json' with { type: 'json' };

export function CardReactionOwners(cards)
{
    return cards.flatMap((card, index) => Object.entries(config.cardLifecycles)
        .map(([lifecycle, spec]) =>
        {
            const effects = card[spec.field] || [];
            return {
                key: [config.codes.card, card.id, lifecycle].join(config.codes.colon),
                kind: config.codes.card,
                id: card.id,
                lifecycle,
                reactionId: card.reactionIds?.[lifecycle],
                label: [card.name || card.id, spec.label].join(config.codes.separator),
                path: config.paths.cards,
                pointer: [index, spec.field],
                sharing: [],
                rules: effects.length ? [{
                    on: spec.event,
                    do: structuredClone(effects),
                    reactionId: card.reactionIds?.[lifecycle],
                }] : [],
            };
        }));
}

export function ReplaceCardReaction(root, owner, trigger, remove)
{
    const copy = structuredClone(root);
    const card = copy[owner.pointer[0]];
    const field = config.cardLifecycles[owner.lifecycle].field;
    card.reactionIds = { ...card.reactionIds };
    if (remove)
    {
        delete card.reactionIds[owner.lifecycle];
        if (!Object.keys(card.reactionIds).length)
        {
            delete card.reactionIds;
        }
        if (owner.lifecycle === Object.keys(config.cardLifecycles)[0])
        {
            card[field] = [];
        }
        else
        {
            delete card[field];
        }
        return copy;
    }
    card[field] = structuredClone(trigger.do);
    card.reactionIds[owner.lifecycle] = trigger.reactionId;
    return copy;
}
