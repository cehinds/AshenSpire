// src/engine/cardTriggers.js — a card's own triggers as live sources (SPEC §3.6).
// A card instance in a configured zone hooks the bus with the same
// { on, if?, do, once?, limitPerTurn? } form relics use.

import { ExpandCustomTags } from '../model/customTags.js';

const SOURCE_KIND = 'card';
const KEY_PREFIX = 'card';

function ruleConfig(ctx)
{
    const combatRules = ctx.registries?.balance?.combatRules;
    return combatRules?.cardTriggers;
}

// A card's own triggers plus those of the custom tags it carries, kept per definition.
const expandedByDefinition = new WeakMap();

function cardTriggerList(ctx, card)
{
    const definition = ctx.registries.cards.get(card.cardId);
    if (!definition)
    {
        return undefined;
    }
    const config = ctx.registries.balance?.customTags;
    const known = expandedByDefinition.get(definition);
    if (known?.config === config)
    {
        return known.expanded.triggers;
    }
    const expanded = ExpandCustomTags(definition, config);
    expandedByDefinition.set(definition, {
        config,
        expanded,
    });
    return expanded.triggers;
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

// Every seat's hand in co-op (each under its own entity), the one player's otherwise.
function cardOwners(ctx)
{
    if (ctx.players instanceof Map)
    {
        return [...ctx.players.values()].map((seat) => (
            {
                entity: seat.entity,
                piles: seat.piles,
            }
        ));
    }
    return [
        {
            entity: ctx.player,
            piles: ctx.piles,
        },
    ];
}

function rowsForOwner(ctx, owner, ownerKey, eventType)
{
    const rows = [];
    for (const zone of cardTriggerZones(ctx))
    {
        for (const card of owner.piles?.[zone] || [])
        {
            (cardTriggerList(ctx, card) || []).forEach((trigger, index) =>
            {
                if (trigger.on !== eventType)
                {
                    return;
                }
                rows.push({
                    key: `${KEY_PREFIX}:${ownerKey}:${card.instanceId}:${index}`,
                    trigger,
                    owner: owner.entity,
                    origin: { kind: SOURCE_KIND, id: card.cardId },
                });
            });
        }
    }
    return rows;
}

/**
 * Live card trigger rows for an event type: { key, trigger, owner, origin }. ownerKeyOf names an
 * entity's gate key; onlyEntity limits the rows to that entity's own cards.
 */
export function cardTriggerSources(ctx, eventType, ownerKeyOf, onlyEntity = null)
{
    return cardOwners(ctx)
        .filter((owner) => owner.entity?.alive !== false)
        .filter((owner) => !onlyEntity || owner.entity === onlyEntity)
        .flatMap((owner) => rowsForOwner(ctx, owner, ownerKeyOf(owner.entity), eventType));
}

/** True when some live card trigger, in any seat, listens for this event type. */
export function cardTriggersListen(ctx, eventType)
{
    return cardTriggerSources(ctx, eventType, () => KEY_PREFIX).length > 0;
}
