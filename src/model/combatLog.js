// Public, executed receipts only. Never project predictions or unstarted intents.
//
// Every effect line names who or what caused it (the actor and the card, move,
// status, relic or stance) and who it landed on. The cause comes from the event
// itself (cardId, moveId, triggeredBy, source); when an older or thinner event
// carries none, the card or move being resolved at that point in the stream
// stands in, but only for an event by that same actor.
import { StatusFaceScale, StatusFaceWord, StatusHasFace } from './features/statusFace.js';
import { t } from './strings.js';

/**
 * What reached the layers (Barrier, Ward, Poise, Block, then HP) after typed resistance or weakness.
 * `event.amount` is what is left after Barrier, Ward and Poise, so the whole hit is the sum. The combat
 * log's "for N" and the damage floater both read this, so the two always agree.
 */
export function hitAsLayered(event = {})
{
    const magicPoise = Number(event.magicPoise) || 0;
    const poise = Math.max(0, (Number(event.poiseAbsorbed) || 0) - magicPoise);
    return Math.max(0, Number(event.amount) || 0) + (Number(event.barrierAbsorbed) || 0)
        + (Number(event.wardAbsorbed ?? event.wardMitigated) || 0) + poise + magicPoise;
}
import {
    accuracyRollReceipt,
    contestRollReceipt,
    dodgeRollReceipt,
    evadeRollReceipt,
    critRollReceipt,
    distanceRollReceipt,
    perceptionRollReceipt,
    percentRollReceipt,
    rollCompactText,
} from './rollReceipts.js';
import { EnemyEventMoveOf } from './enemyMoveSet.js';

const word = value =>
    String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(
        /^./,
        letter => letter.toUpperCase(),
    );
const ATTACK_KIND_WORDS = {
    sweep: 'a Sweep',
    ranged: 'a ranged attack',
    spell: 'a spell',
    area: 'an area attack',
    statusOnly: 'a status effect',
    attack: 'this attack',
};
const RESOURCE_WORDS = { stamina: 'Stamina', mana: 'Mana' };
// What an engine `source` string means when no card, move or trigger raised the effect.
const SOURCE_WORDS = {
    poise: 'Poise overflow',
    defendStance: 'Defend stance',
    sleep: 'Sleep',
    barrier: 'Bonus Poise overflow',
    rating: 'rating change',
    recovery: 'Recovery',
    flux: 'flux',
};
// What moved a break meter, by ratingImpact `cause`; a relic or status cause names itself.
const IMPACT_WORDS = {
    hit: 'the hit',
    poiseDamage: 'Poise damage',
    'trait:impact': 'Impact',
    'trait:guard': 'a Defend guard',
    'charge:break': 'a charged break',
};
const PREVENTION_WORDS = { invulnerability: 'Invulnerability', decoy: 'Decoy' };
const POISE_ABSORBED_KEY = 'combat.receipt.poiseAbsorbed';

// A registry row by id, or null: a log must never throw on an id it does not know.
const row = (registry, id) => (id != null && registry?.has?.(id) ? registry.get(id) : null);

// The Poise a hit took 1:1 from the pool, with the pool before and after.
function poiseAbsorbedText(poise, poiseLeft)
{
    const absorbed = t(POISE_ABSORBED_KEY, { n: poise });
    return `${absorbed} (${poiseLeft + poise} → ${poiseLeft})`;
}

// Why an in-hand Counter or defensive Sweep was not offered (SPEC §4.10).
function rangeReturnUnavailableText(event)
{
    const reason = event.reason === 'stamina'
        ? `not enough Stamina to Advance (need ${event.required}, have ${event.available})`
        : 'out of range';
    return `Counter return skipped: ${reason}. Defense kept.`;
}

function rangeActionUnavailableText(event)
{
    return event.reason === 'stamina'
        ? t('combat.range.actionSkippedSp', {
            required: event.required,
            available: event.available,
        })
        : t('combat.range.actionSkippedRange');
}

function reactionUnavailableText(event, { registries, source, owner })
{
    const card = row(registries?.cards, event.cardId ?? event.cardIds?.[0]);
    const tags = card?.cardTags || card?.tags || [];
    const verb = tags.includes('maneuver:sweep') ? 'Sweep' : 'Counter';
    switch (event.reason)
    {
        case 'notCovered':
            return `No reaction: Counter can't answer ${
                ATTACK_KIND_WORDS[event.attackKind] || 'this attack'
            }.`;
        case 'cost':
            return event.resource === 'hp'
                ? `Not enough HP to ${
                    card?.name || 'use that card'
                } (need ${event.need}, have ${event.have}).`
                : `Not enough ${
                    RESOURCE_WORDS[event.resource] || 'Stamina'
                } to ${verb} (need ${event.need}, have ${event.have}).`;
        case 'switchOff':
            return 'No reaction: Reactions are off.';
        case 'attackerStaggered':
            return `No reaction: ${source} is staggered.`;
        case 'attackerControlled':
            return `No reaction: ${source} can't act.`;
        case 'controlled':
            return `No reaction: ${owner} must recover from control first.`;
        case 'unplayable':
            return `No reaction: ${card?.name || 'that card'} can't be played.`;
        case 'alreadyAnswered':
            return "One reaction per attack: the rest of this attack can't be answered.";
        default:
            return 'No reaction available.';
    }
}

function nameLookup({ registries, players = [], enemies = [] })
{
    const names = new Map(players.map(player => [player.id, player.name || 'Forsaken']));
    for (const enemy of enemies)
    {
        names.set(enemy.id, row(registries?.enemies, enemy.enemyId)?.name || 'Enemy');
    }
    return id => names.get(id) || (id === 'player' ? 'Forsaken' : 'Enemy');
}

/** The log's own words for one combatReactionUnavailable, without a seat prefix. */
export function reactionUnavailableNote(event, { registries, players = [], enemies = [] } = {})
{
    if (event.type === 'combatRangeReturnUnavailable')
    {
        return rangeReturnUnavailableText(event);
    }
    if (event.type === 'combatRangeActionUnavailable')
    {
        return rangeActionUnavailableText(event);
    }
    const name = nameLookup({ registries, players, enemies });
    return reactionUnavailableText(event, {
        registries,
        source: name(event.sourceId),
        owner: name(event.ownerId),
    });
}

const statusName = (registries, id) => row(registries?.statuses, id)?.name || word(id);

// The name of a trigger's origin: a status, a relic, a stance, or any other mounted property.
function originName(registries, origin)
{
    if (!origin?.id)
    {
        return null;
    }
    if (origin.kind === 'status')
    {
        return statusName(registries, origin.id);
    }
    return row(registries?.[`${origin.kind}s`], origin.id)?.name || word(origin.id);
}

export function combatLogEntries(events, { registries, players = [], enemies = [] } = {})
{
    const plainName = nameLookup({ registries, players, enemies });
    const playerIds = new Set(['player', ...players.map(player => player.id)]);
    const enemyIds = new Set(enemies.map(enemy => enemy.id));
    const references = [];
    // Carry identity through sentence construction. Matching names afterwards
    // would color card names or misidentify two fighters with the same name.
    const name = id =>
    {
        const side = playerIds.has(id) ? 'player' : enemyIds.has(id) ? 'enemy' : null;
        const index = references.push({ id, text: plainName(id), ...(side ? { side } : {}) }) - 1;
        return `\u0001${index}\u0002`;
    };
    const enemyIdOf = new Map(enemies.map(enemy => [enemy.id, enemy.enemyId]));
    // The actor's own move set first, so a level-card move (owner, 2026-11-20) reads by its card's name.
    const moveName = (actorId, moveId, enemyId) =>
    {
        const own = EnemyEventMoveOf(registries, {
            enemies,
            instanceId: actorId,
            enemyId: enemyIdOf.get(actorId) ?? enemyId ?? null,
            moveId,
        });
        const def = row(registries?.enemies, enemyIdOf.get(actorId))
            || row(registries?.enemies, enemyId);
        return own?.name || def?.moves?.[moveId]?.name || word(moveId);
    };
    // The card or move resolving right now, for events that do not name their own.
    let playing = null, moving = null;
    const rows = [];
    let round = 1;
    events.forEach((event, id) =>
    {
        if (event.type === 'playerTurnStart' && Number.isSafeInteger(event.turn))
        {
            round = Math.max(round, event.turn);
        }
        // Seats first: where several players share one fight every player entity is 'player', and the seat id tells them apart.
        const sourceKey = event.sourcePlayerId || event.sourceId || event.playerId;
        const targetKey = event.targetPlayerId
            || (event.targetId === 'player'
                ? event.playerId || event.sourcePlayerId || 'player'
                : event.targetId);
        const source = name(sourceKey);
        const target = name(targetKey);

        // Who caused this event, and with what. Returns { actorKey, label } (either may be null).
        const causeOf = () =>
        {
            // Preparation (a charge-up, Counter priming) runs while the selected move
            // may still be a hidden intent: name the actor, never the move.
            if (event.preparing)
            {
                return { actorKey: sourceKey, label: null, preparing: true };
            }
            const origin = event.triggeredBy;
            const card = row(registries?.cards, event.cardId)?.name;
            if (card)
            {
                return { actorKey: sourceKey, label: card };
            }
            if (event.moveId)
            {
                return { actorKey: sourceKey, label: moveName(event.sourceId, event.moveId) };
            }
            // A trigger's owner, by seat when it is this event's target or source (a multi-seat fight's players are all 'player').
            if (origin?.id)
            {
                return {
                    actorKey: origin.ownerId === event.targetId
                        ? targetKey
                        : origin.ownerId === event.sourceId
                        ? sourceKey
                        : origin.ownerId,
                    label: originName(registries, origin),
                };
            }
            if (event.statusId)
            {
                return { actorKey: null, label: `${statusName(registries, event.statusId)} flux` };
            }
            const said = event.source || event.reason;
            if (typeof said === 'string' && SOURCE_WORDS[said])
            {
                return { actorKey: sourceKey, label: SOURCE_WORDS[said] };
            }
            // Nothing on the event: what is resolving now, when it is this actor's (or the event names no actor).
            const now = [moving, playing].find(act =>
                act?.label && (!sourceKey || sourceKey === act.actorKey)
            );
            if (now)
            {
                return { actorKey: now.actorKey, label: now.label };
            }
            return { actorKey: sourceKey || null, label: null };
        };
        // "Forsaken's Blight Touch", "Guard" (the target's own), "from Forsaken", or null.
        const causeText = ({ self = targetKey } = {}) =>
        {
            const { actorKey, label, preparing } = causeOf();
            const actor = actorKey ? name(actorKey) : null;
            if (preparing)
            {
                return actorKey && actorKey !== self ? `${actor} preparing` : 'preparing';
            }
            if (label)
            {
                return actorKey && actorKey !== self ? `${actor}'s ${label}` : label;
            }
            return actorKey && actorKey !== self ? `from ${actor}` : null;
        };
        const paren = text => (text ? ` (${text})` : '');
        // "Wyrm Lord's Tail Sweep" / "Forsaken's Strike" / "Wyrm Lord's attack".
        const attackText = () =>
        {
            const { label } = causeOf();
            return `${source}'s ${label || 'attack'}`;
        };

        let text, rollReceipt = null, lineReceipts = null;
        switch (event.type)
        {
            case 'cardPreparing':
                playing = {
                    actorKey: sourceKey,
                    label: row(registries?.cards, event.cardId)?.name || null,
                };
                break;
            case 'cardResolved':
                playing = null;
                break;
            case 'enemyActorTurnStarted':
            case 'enemyTurnEnd':
                moving = null;
                break;
            case 'playerTurnStart':
            case 'playerTurnEnd':
            case 'enemyTurnStart':
                moving = playing = null;
                break;
            case 'cardPlayed':
            {
                const card = row(registries?.cards, event.cardId)?.name || 'a card';
                playing = { actorKey: sourceKey, label: card === 'a card' ? null : card };
                const costs = [
                    `${event.staminaSpent ?? event.energySpent ?? 0} Stamina`,
                    ...(event.manaSpent ? [`${event.manaSpent} Mana`] : []),
                ];
                const on = event.targetId && targetKey !== sourceKey ? ` on ${target}` : '';
                text = `${source} played ${card}${
                    event.upcastTier ? ` (Upcast ${event.upcastTier})` : ''
                }${on} · ${costs.join(', ')}.`;
                break;
            }
            case 'enemyMoveStarted':
            {
                const move = moveName(event.sourceId, event.moveId, event.enemyId);
                moving = { actorKey: sourceKey, label: move };
                text = event.reaction
                    ? `${source} reacts with ${move}.`
                    : `${source} used ${move}.`;
                break;
            }
            case 'counterStacksChanged':
                if (event.decay)
                {
                    text = `${source}'s Counter fades to ${event.stacks}.`;
                }
                break;
            case 'reflectTriggered':
                text =
                    `${source} reflected ${event.amount} back at ${target} (${event.stacks} stack${
                        event.stacks === 1 ? '' : 's'
                    }).`;
                break;
            case 'combatCounterTriggered':
            {
                const { label } = causeOf();
                const withCard = label ? ` with ${label}` : '';
                const { amount, counterBase: base, counterStackShare: share } = event;
                if (event.wardOnly === true || !Number.isFinite(amount) || amount <= 0)
                {
                    text = `${source} counterattacked ${target}${withCard}.`;
                    break;
                }
                // A complete Core receipt records base and stack bonus. Advantage is the remainder.
                let detail = '';
                if (Array.isArray(event.counterHits) && event.counterHits.length > 1)
                {
                    detail = ` (${event.counterHits.length} hits: ${
                        event.counterHits.map(row => row.amount).join(' + ')
                    })`;
                }
                else if (
                    [amount, base, share].every(Number.isSafeInteger) && base >= 0 && share >= 0
                    && base + share <= amount
                )
                {
                    const advantage = amount - base - share;
                    detail = ` (base ${base} + stack bonus ${share}${
                        advantage ? ` + advantage ${advantage}` : ''
                    })`;
                }
                text = `${source} countered ${target}${withCard} for ${amount}${detail}.`;
                break;
            }
            // SPEC §17 Contests: "Read Intent contest: 9 vs 9 · success"; the full detail itemises d20 + attributes + rank vs Poise + attributes + level.
            case 'contestPassed':
            case 'contestFailed':
            {
                rollReceipt = contestRollReceipt(event);
                const card = row(registries?.cards, event.cardId)?.name;
                if (rollReceipt)
                {
                    text = `${source} → ${target}: ${
                        rollCompactText(`${card ? `${card} ` : ''}contest`, rollReceipt)
                    }`;
                }
                break;
            }
            // A critical-hit roll, a perception (Intent read) check, a status buildup chance and a status recovery roll.
            case 'critRolled':
                rollReceipt = critRollReceipt(event);
                if (rollReceipt)
                {
                    text = `${source} → ${target}: ${rollCompactText('Crit', rollReceipt)}`;
                }
                break;
            case 'perceptionRolled':
                rollReceipt = perceptionRollReceipt(event);
                if (rollReceipt)
                {
                    text = `${name(event.ownerId || 'player')} → ${name(event.enemyInstanceId)}: ${
                        rollCompactText('Perception', rollReceipt)
                    }`;
                }
                break;
            case 'statusChanceRolled':
            case 'statusRecoveryRolled':
            {
                const recovery = event.type === 'statusRecoveryRolled';
                rollReceipt = percentRollReceipt(
                    event,
                    recovery ? 'statusRecovery' : 'statusChance',
                );
                if (rollReceipt)
                {
                    text = `${target}'s ${
                        rollCompactText(
                            `${statusName(registries, event.status)} ${
                                recovery ? 'recovery' : 'buildup'
                            }`,
                            rollReceipt,
                        )
                    }`;
                }
                break;
            }
            case 'attackHit':
            case 'attackMissed':
            {
                const outcome = event.type === 'attackHit' ? 'hit' : 'missed';
                const dice = Array.isArray(event.dice) && event.dice.length
                    ? event.dice.join(', ')
                    : event.d20 ?? 'automatic';
                rollReceipt = accuracyRollReceipt(event);
                // Every roll reads "<what>: <total> vs <DC> · hit|miss"; the bonuses are in the full-detail receipt.
                if (rollReceipt)
                {
                    text = `${source} → ${target}: ${
                        rollCompactText(causeOf().label || 'Attack', rollReceipt)
                    }${event.missReason === 'range' ? ' (out of range)' : ''}`;
                }
                else if (event.evasionDie != null)
                {
                    text = `${source} ${outcome} ${target}: d20 [${dice}] + Precision ${
                        event.accuracy ?? 0
                    } = ${event.attackTotal} vs d20 [${event.evasionDie}] + Evasion ${
                        event.evasion ?? 0
                    } = ${event.evasionTotal} · ${event.mode || 'normal'} · ${
                        event.hitChance ?? 100
                    }% chance.`;
                }
                else if (event.fixedDefense && event.dice?.length)
                {
                    text = `${source} ${outcome} ${target}: d20 [${dice}] + Precision ${
                        event.accuracy ?? 0
                    } = ${event.attackTotal} vs Evasion ${event.evasion ?? 0} · ${
                        event.mode || 'normal'
                    } · ${event.hitChance ?? 100}% chance.`;
                }
                else if (event.opposed || event.fixedDefense)
                {
                    // Core automatic outcome: no dice were rolled, so say why instead of showing a die.
                    const why = event.missReason === 'range'
                        ? 'out of range'
                        : event.missReason === 'evaded'
                        ? 'evaded'
                        : event.bypass
                        ? 'Evasion bypassed'
                        : 'automatic';
                    text = `${source} ${outcome} ${target}: ${why} · Precision ${
                        event.accuracy ?? 0
                    } · ${event.hitChance ?? 100}% chance.`;
                }
                else
                {
                    text = `${source} ${outcome} ${target}: d20 [${dice}] + Precision ${
                        event.accuracy ?? 0
                    } vs Evasion ${event.evasion ?? 0} · ${event.mode || 'normal'} · stance ×${
                        event.stanceFactor ?? 1
                    } · ${event.hitChance ?? 100}% chance${
                        event.missReason === 'range' ? ' (out of range)' : ''
                    }.`;
                }
                break;
            }
            case 'damageDealt':
            {
                const hit = `${attackText()} hit ${target}`;
                // Silenced: a hit that is all Force is negated whole.
                if (event.silencedImmune)
                {
                    text = `${hit}: ${target} is immune to Force (Silenced).`;
                    break;
                }
                const barrier = event.barrierAbsorbed || 0,
                    ward = event.wardAbsorbed || 0,
                    magicPoise = event.magicPoise || 0,
                    poise = Math.max(0, (event.poiseAbsorbed || 0) - magicPoise),
                    poiseDamage = event.poiseDamage || 0;
                const blocked = event.blocked || 0;
                const hp = Math.max(0, event.amount - blocked);
                // What reached the layers (Barrier, Ward, Block, Poise, then HP), after typed resistance or weakness.
                const layered = hitAsLayered(event);
                // The hit as it arrived. Newer events say so (`incoming`); an older one's typed reduction is
                // the whole protection before Block (`resisted`) less what Barrier and Ward took.
                const incoming = Number.isFinite(event.incoming)
                    ? event.incoming
                    : layered + Math.max(0, (event.resisted ?? 0) - barrier - ward);
                const typed = incoming - layered;
                // The blow as dealt (printed amount and rating bonus), before statuses, matchups and criticals.
                const base = Number.isFinite(event.base) ? event.base : incoming;
                const mod = incoming - base;
                const kind = event.damageType ? `${word(event.damageType)} ` : '';
                const parts = [
                    ...(mod
                        ? [`modifiers ${mod > 0 ? '+' : '−'}${
                            Math.abs(mod)
                        } (${base} → ${incoming})`]
                        : []),
                    ...(event.weaknesses || []).filter(row => row.effect === 'damage').map(row =>
                        `Weak to ${word(row.to)} +${row.amount}%`
                    ),
                    ...(typed > 0 ? [`${kind}resisted ${typed} (${incoming} → ${layered})`] : []),
                    ...(typed < 0 ? [`${kind}weakness +${-typed} (${incoming} → ${layered})`] : []),
                    ...(barrier
                        ? [`Bonus Poise absorbed ${barrier} (${
                            (event.barrierRemaining || 0) + barrier
                        } → ${event.barrierRemaining || 0})`]
                        : []),
                    ...(ward && !event.wardHpBuffer
                        ? [`Ward absorbed ${ward} (${(event.wardRemaining || 0) + ward} → ${
                            event.wardRemaining || 0
                        })`]
                        : []),
                    // A piercing hit: the part that went past Block, and how much of it Poise took 1:1 first.
                    ...(event.pierced > 0
                        ? [t(
                            event.piercePoise > 0
                                ? 'combat.receipt.piercedPoise'
                                : 'combat.receipt.pierced',
                            { n: event.pierced, poise: event.piercePoise || 0 },
                        )]
                        : []),
                    ...(blocked
                        ? [`Block absorbed ${blocked} (${
                            (event.blockRemaining || 0) + blocked + (event.pierced || 0)
                        } → ${event.blockRemaining || 0})`]
                        : []),
                    ...(ward && event.wardHpBuffer
                        ? [`Ward absorbed ${ward} (${(event.wardHpRemaining || 0) + ward} → ${
                            event.wardHpRemaining || 0
                        })`]
                        : []),
                    // Magic hits Poise first, 1:1 (owner, 2026-10-31), before the Block it leaves.
                    ...(magicPoise
                        ? [
                            t('combat.receipt.magicPoise', { n: magicPoise })
                            + ` (${(event.poiseRemaining || 0) + magicPoise + poise} → ${
                                (event.poiseRemaining || 0) + poise
                            })`,
                        ]
                        : []),
                    ...(poise
                        ? [poiseAbsorbedText(poise, event.poiseRemaining || 0)]
                        : []),
                    // Smash vs a defensive stance: the Poise pool loses a share of the hit; none of the hit is absorbed by it.
                    ...(poiseDamage
                        ? [`Poise damage ${poiseDamage} (${
                            (event.poiseRemaining || 0) + poiseDamage
                        } → ${event.poiseRemaining || 0})`]
                        : []),
                    // Silenced: the hit's Force part was negated, the rest went on.
                    ...(event.forceImmune > 0
                        ? [`${event.forceImmune} Force IMMUNE (Silenced)`]
                        : []),
                ];
                text = `${hit} for ${base}${
                    parts.length ? `: ${parts.join(', ')}` : ''
                }; ${hp} HP dealt.`;
                break;
            }
            // Each roll, with what it needed. A failed roll is logged too: the hit then lands.
            case 'combatAvoidanceResolved':
            {
                const e = event.evade, d = event.distance, attack = attackText();
                const lines = [];
                if (event.prevention)
                {
                    lines.push(
                        `${target} avoided ${attack} (${
                            PREVENTION_WORDS[event.prevention] || word(event.prevention)
                        }).`,
                    );
                }
                const receipts = lines.map(() => null);
                if (d)
                {
                    // Distance is a d20 against a target (owner, 2026-11-01); a log written before that holds a d100 under the chance.
                    const needs = Number.isFinite(d.target)
                            ? `${d.target} or more`
                            : `${d.chance} or less`,
                        die = Number.isFinite(d.target) ? 'd20 ' : '';
                    lines.push(
                        d.success
                            ? `${target} avoided ${attack} at range: distance ${die}roll ${d.roll}, needed ${needs}.`
                            : `${target}'s range failed against ${attack}: distance ${die}rolled ${d.roll}, needed ${needs}.`,
                    );
                    receipts.push(distanceRollReceipt(d));
                }
                if (e)
                {
                    const roll = Number.isFinite(e.total) && e.total !== e.roll
                        ? `${e.roll} + ${e.total - e.roll} = ${e.total}`
                        : `${e.roll}`;
                    lines.push(
                        e.success
                            ? `${target} evaded ${attack}: Evade roll ${roll} beat ${e.difficulty}.`
                            : `${target}'s Evade failed against ${attack}: rolled ${roll}, needed more than ${e.difficulty}.`,
                    );
                    receipts.push(evadeRollReceipt(e));
                }
                text = lines.length ? lines : null;
                // Each receipt belongs to its own row only: a failed distance row never shows the Evade's d20.
                lineReceipts = receipts;
                break;
            }
            case 'barrierBroken':
                text = `${target}'s bonus Poise broke${paren(causeText())}.`;
                break;
            case 'wardBroken':
            case 'poiseBroken':
            {
                const pool = event.type === 'wardBroken' ? 'Ward' : 'Poise';
                const toll = event.poiseBreak
                    ? 'staggered'
                    : event.poiseBreak === false
                    ? null
                    : event.interrupted
                    ? 'interrupted'
                    : Number.isFinite(event.staminaLoss)
                    ? (event.staminaLoss ? `−${event.staminaLoss} Stamina next turn` : null)
                    : pool === 'Poise'
                    ? 'staggered'
                    : null;
                const by = causeText();
                text = `${target}'s ${pool} broke${
                    paren([by && `by ${by.replace(/^from /, '')}`, toll].filter(Boolean).join('; '))
                }.`;
                break;
            }
            case 'persistentWardChanged':
                if (event.restored > 0)
                {
                    const by = causeText();
                    text = `${target} restored ${event.restored} Ward (${
                        event.value - event.restored
                    } → ${event.value})${by ? ` from ${by.replace(/^from /, '')}` : ''}.`;
                }
                break;
            case 'barrierGained':
                text = `${target} gained ${event.amount} Poise${paren(causeText())}.`;
                break;
            // The break meters (stagger for Poise, disruption for Ward). One blow can move one several times
            // (its hit, its damage-type rider, its printed Poise damage, its Impact trait): `cause` says which.
            case 'ratingImpact':
            {
                if (!(event.amount > 0))
                {
                    break;
                }
                const meter = event.meter === 'ward' ? 'disruption' : 'stagger';
                const [kind, key] = String(event.cause || '').split(':');
                const by = causeText();
                const what = IMPACT_WORDS[event.cause] || (kind === 'rider' ? word(key) : null);
                const from = what
                    ? ` from ${what}${paren(by)}`
                    : by
                    ? ` from ${by.replace(/^from /, '')}`
                    : '';
                text =
                    `${target}'s ${meter} meter took ${event.amount}${from} (${event.value}/${event.max}${
                        event.breaks > 0 ? ', broke' : ''
                    }).`;
                break;
            }
            case 'blockGained':
                text = `${target} gained ${event.amount} Block${paren(causeText())}.`;
                break;
            case 'healed':
                text = `${target} recovered ${event.amount} HP${paren(causeText())}.`;
                break;
            case 'hpLost':
            {
                if (event.cause === 'attack')
                {
                    break;
                }
                const why = causeText()
                    || (event.cause && event.cause !== 'effect' ? word(event.cause) : null);
                text = `${target} lost ${event.amount} HP${paren(why)}.`;
                break;
            }
            case 'statusApplied':
            {
                const stacks = event.stacks > 1 ? `${event.stacks} ` : '';
                // Barrier stacks read as the Poise they give (owner, 2026-11-15: "Gain N Poise").
                if (StatusHasFace(event.status) && Number.isFinite(event.stacks))
                {
                    text = `${target} gained ${
                        event.stacks * StatusFaceScale(event.status, registries)
                    } ${StatusFaceWord(event.status)}${paren(causeText())}.`;
                    break;
                }
                text = `${target} gained ${stacks}${statusName(registries, event.status)}${
                    paren(causeText())
                }.`;
                break;
            }
            case 'statusExpired':
                text = `${target}'s ${statusName(registries, event.status)} expired.`;
                break;
            // The framework dodge (v1): the player rolls on playing a dodge card; a success lays down a guard.
            case 'dodgeRolled':
            {
                rollReceipt = dodgeRollReceipt(event);
                const dodger = name(sourceKey || 'player');
                const via = paren(causeText({ self: sourceKey }));
                text = event.success
                    ? `${dodger}'s Dodge roll ${
                        event.check ?? event.roll
                    } beat ${event.difficulty}${via}${
                        event.temporaryGuard > 0 ? `: +${event.temporaryGuard} Block` : ''
                    }.`
                    : `${dodger}'s Dodge failed${via}: rolled ${
                        event.check ?? event.roll
                    } against ${event.difficulty}.`;
                break;
            }
            case 'enemyDied':
            {
                const by = causeText();
                text = `${target} was defeated${by ? ` by ${by.replace(/^from /, '')}` : ''}.`;
                break;
            }
            case 'playerDowned':
                text = `${name(event.playerId || 'player')} was downed${
                    event.reason ? ` (${word(event.reason)})` : ''
                }.`;
                break;
            case 'combatReactionChosen':
                if (event.autoCounter)
                {
                    text = `${name(event.ownerId)} answered with a Counter and no card.`;
                }
                else if (!event.cardInstanceId)
                {
                    text = `${name(event.ownerId)} skipped the reaction.`;
                }
                break;
            case 'combatRangeReturnUnavailable':
            {
                const why = rangeReturnUnavailableText(event);
                text = players.length > 1 ? `${name(event.ownerId)}: ${why}` : why;
                break;
            }
            case 'combatRangeActionUnavailable':
            {
                const why = rangeActionUnavailableText(event);
                text = players.length > 1 ? `${name(event.ownerId)}: ${why}` : why;
                break;
            }
            case 'combatReactionUnavailable':
            {
                const why = reactionUnavailableText(event, {
                    registries,
                    source: name(event.sourceId),
                    owner: name(event.ownerId),
                });
                text = players.length > 1 ? `${name(event.ownerId)}: ${why}` : why;
                break;
            }
            // `poise` is the nominal break bonus before Poise Guard absorbs any of it: pressure, not damage taken.
            case 'combatGuardBroken':
            {
                const who = event.sourceId || event.sourcePlayerId
                    ? `${attackText()} broke `
                    : 'Broke ';
                text = `${who}${
                    event.targetId || event.targetPlayerId ? `${target}'s` : 'the'
                } Block!${event.poise > 0 ? ` (+${event.poise} Poise pressure)` : ''}`;
                break;
            }
            case 'impactDealt':
                if (event.poiseDamage || event.wardDamage)
                {
                    text = `${attackText()} dealt ${event.poiseDamage || 0} Poise and ${
                        event.wardDamage || 0
                    } Ward pressure to ${target}.`;
                }
                break;
            default:
                break;
        }
        [].concat(text || []).forEach((line, lineIndex) =>
        {
            const receipt = lineReceipts ? lineReceipts[lineIndex] : rollReceipt;
            const segments = [];
            let cursor = 0;
            for (const match of line.matchAll(/\u0001(\d+)\u0002/g))
            {
                if (match.index > cursor)
                {
                    segments.push({ text: line.slice(cursor, match.index) });
                }
                segments.push({ ...references[Number(match[1])] });
                cursor = match.index + match[0].length;
            }
            if (cursor < line.length)
            {
                segments.push({ text: line.slice(cursor) });
            }
            rows.push({
                id,
                round,
                text: segments.map(segment => segment.text).join(''),
                segments,
                ...(event.damageReceipt ? { damageReceipt: event.damageReceipt } : {}),
                ...(receipt ? { rollReceipt: receipt } : {}),
            });
        });
    });
    return rows;
}
