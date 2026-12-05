// src/engine/cardTriggers.js — a card's own triggers as live sources (SPEC §3.6).
// A card instance in a configured zone hooks the bus with the same
// { on, if?, do, once?, limitPerTurn? } form relics use.

const SOURCE_KIND = 'card';
const KEY_PREFIX = 'card';

function ruleConfig(ctx)
{
    const combatRules = ctx.registries?.balance?.combatRules;
    return combatRules?.cardTriggers;
}

function cardTriggerList(ctx, card)
{
    const definition = ctx.registries.cards.get(card.cardId);
    return definition?.triggers;
}

/** The pile names whose cards' triggers are live, [] when the rule is off. */
export function cardTriggerZones(ctx)
{
    const rule = ruleConfig(ctx);
    if (!rule || rule.enabled !== true)
    {
        return [];
    }
    return rule.zones || [];
}

/** Live card trigger rows for one owner: { key, trigger, origin }. */
export function cardTriggerSources(ctx, ownerKey, eventType = null)
{
    const rows = [];
    for (const zone of cardTriggerZones(ctx))
    {
        for (const card of ctx.piles?.[zone] || [])
        {
            const triggers = cardTriggerList(ctx, card);
            (triggers || []).forEach((trigger, index) =>
            {
                if (eventType && trigger.on !== eventType)
                {
                    return;
                }
                rows.push({
                    key: `${KEY_PREFIX}:${ownerKey}:${card.instanceId}:${index}`,
                    trigger,
                    origin: { kind: SOURCE_KIND, id: card.cardId },
                });
            });
        }
    }
    return rows;
}

/** True when some live card trigger listens for this event type. */
export function cardTriggersListen(ctx, eventType)
{
    return cardTriggerSources(ctx, 'listen', eventType).length > 0;
}
