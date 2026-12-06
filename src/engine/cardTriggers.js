// src/engine/cardTriggers.js — a card's own triggers as live sources (SPEC §3.6).
// A card instance in a configured zone hooks the bus with the same
// { on, if?, do, once?, limitPerTurn? } form relics use.

import { resolveCard as ResolveCard } from '../model/registries.js';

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
    return ResolveCard(registries, card).triggers;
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

// The piles whose cards may fire: the configured zones, or, when reserving, every pile the seat owns
// (a card can move into a zone during the action, so the reservation is a superset of what can fire).
function zonesFor(ctx, owner, reserve)
{
    if (!reserve)
    {
        return CardTriggerZones(ctx);
    }
    return CardTriggerZones(ctx).length
        ? Object.keys(owner.piles || {})
        : [];
}

function rowsForOwner(ctx, owner, ownerKey, eventType, reserve)
{
    const rows = [];
    for (const zone of zonesFor(ctx, owner, reserve))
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
                    origin: { kind: SOURCE_KIND, id: card.cardId },
                });
            });
        }
    }
    return rows;
}

/**
 * Live card trigger rows for an event type (every type when null): { key, trigger, owner, origin }. ownerKeyOf names an
 * entity's gate key; onlyEntity limits the rows to that entity's own cards; reserve lists the cards of every pile.
 */
export function CardTriggerSources(ctx, eventType, ownerKeyOf, onlyEntity = null, reserve = false)
{
    return cardOwners(ctx)
        .filter((owner) => owner.entity?.alive !== false)
        .filter((owner) => !onlyEntity || owner.entity === onlyEntity)
        .flatMap((owner) => rowsForOwner(ctx, owner, ownerKeyOf(owner.entity), eventType, reserve));
}

/** Gate keys of the card triggers outside the live zones, for the range envelope to whitelist (no edges, no sampling). */
export function CardReservedKeys(ctx, ownerKeyOf, onlyEntity)
{
    const live = new Set(CardTriggerSources(ctx, null, ownerKeyOf, onlyEntity).map((row) => row.key));
    return CardTriggerSources(ctx, null, ownerKeyOf, onlyEntity, true)
        .map((row) => row.key)
        .filter((key) => !live.has(key));
}

/** True when some live card trigger, in any seat, listens for this event type. */
export function CardTriggersListen(ctx, eventType)
{
    return CardTriggerSources(ctx, eventType, () => KEY_PREFIX).length > 0;
}
