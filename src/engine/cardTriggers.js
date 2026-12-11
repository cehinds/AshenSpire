// src/engine/cardTriggers.js — a card's own triggers as live sources (SPEC §3.6).
// A card instance in a configured zone hooks the bus with the same
// { on, if?, do, once?, limitPerTurn? } form relics use.

import { resolveCard as ResolveCard } from '../model/registries.js';
import { IsPowerCard } from './powers.js';

const SOURCE_KIND = 'card';
const KEY_PREFIX = 'card';

function ruleConfig(ctx)
{
    const combatRules = ctx.registries?.balance?.combatRules;
    return combatRules?.cardTriggers;
}

// The instance's own triggers plus those of the custom tags it carries, from the card as this
// instance resolves (an upgrade or an equipment profile can change its tags).
function cardTriggerList(registries, card)
{
    if (!registries.cards.has(card.cardId))
    {
        return undefined;
    }
    const resolved = ResolveCard(registries, card);
    // A Power installs its triggers on play, so it does not fire them from the hand.
    return IsPowerCard({ registries }, resolved)
        ? undefined
        : resolved.triggers;
}

/** The pile names whose cards' triggers are live, [] when the rule is off. */
export function CardTriggerZones(ctx)
{
    const rule = ruleConfig(ctx);
    if (!rule || rule.enabled !== true)
    {
        return [];
    }
    return rule.zones || [];
}

// A seat's own registries in co-op, so its cards resolve to its own definitions.
function seatRegistries(ctx, seatId)
{
    const perSeat = ctx.registriesForPlayer?.(seatId);
    return perSeat || ctx.registries;
}

// Every seat's hand in co-op (each under its own entity), the one player's otherwise.
function cardOwners(ctx)
{
    if (ctx.players instanceof Map)
    {
        return [...ctx.players.entries()].map(([seatId, seat]) => (
            {
                entity: seat.entity,
                piles: seat.piles,
                registries: seatRegistries(ctx, seatId),
            }
        ));
    }
    return [
        {
            entity: ctx.player,
            piles: ctx.piles,
            registries: ctx.registries,
        },
    ];
}

function rowsForOwner(ctx, owner, ownerKey, eventType)
{
    const rows = [];
    for (const zone of CardTriggerZones(ctx))
    {
        for (const card of owner.piles?.[zone] || [])
        {
            (cardTriggerList(owner.registries, card) || []).forEach((trigger, index) =>
            {
                if (eventType && trigger.on !== eventType)
                {
                    return;
                }
                rows.push({
                    key: `${KEY_PREFIX}:${ownerKey}:${card.instanceId}:${index}`,
                    trigger,
                    owner: owner.entity,
                    card: card.instanceId,
                    origin: { kind: SOURCE_KIND, id: card.cardId },
                });
            });
        }
    }
    return rows;
}

/**
 * Live card trigger rows for an event type (every type when null): { key, trigger, owner, origin }. ownerKeyOf names an
 * entity's gate key; onlyEntity limits the rows to that entity's own cards.
 */
export function CardTriggerSources(ctx, eventType, ownerKeyOf, onlyEntity = null)
{
    return cardOwners(ctx)
        .filter((owner) => owner.entity?.alive !== false)
        .filter((owner) => !onlyEntity || owner.entity === onlyEntity)
        .flatMap((owner) => rowsForOwner(ctx, owner, ownerKeyOf(owner.entity), eventType));
}

/** True for a gate key a card trigger scheduled under; the range plan treats one with no edge as independent. */
export function IsCardTriggerKey(key)
{
    return typeof key === 'string' && key.startsWith(`${KEY_PREFIX}:`);
}

/** True when some live card trigger, in any seat, listens for this event type. */
export function CardTriggersListen(ctx, eventType)
{
    return CardTriggerSources(ctx, eventType, () => KEY_PREFIX).length > 0;
}
