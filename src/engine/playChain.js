// The tags of each card the player played this turn, so a `chain` condition can ask whether the
// card being played shares a group with the one before it. The log lives on the player's
// counters, resets at the start of the owner's turn and is appended after a play has been
// announced, so a trigger on that play still reads the previous card as the last one.
import { playChain as config } from '../content/generated/playChain.js';

const FIRST = 0;

function logOf(player)
{
    return player?.counters?.[config.counterKey] ?? [];
}

/** Empties the log: a new turn starts a new chain. */
export function ResetPlayLog(player)
{
    if (player?.counters)
    {
        player.counters[config.counterKey] = [];
    }
}

/** Appends one played card's tags; the log keeps only its newest plays. */
export function RecordPlay(player, tags)
{
    if (!player?.counters)
    {
        return;
    }
    const kept = logOf(player).slice(-(config.logLimit - 1));
    player.counters[config.counterKey] = [
        ...kept,
        [...(tags || [])],
    ];
}

/** The tags of the card played just before now this turn, or null at the first play. */
export function LastPlayTags(player)
{
    const log = logOf(player);
    return log.length > FIRST
        ? log[log.length - 1]
        : null;
}

/** The part of the first tag that starts with `family` ("maneuver:smash" gives "smash"). */
export function GroupValue(tags, family)
{
    const tag = (tags || []).find((candidate) => candidate.startsWith(family));
    return tag
        ? tag.slice(family.length)
        : null;
}

/**
 * How many plays just before now, unbroken, share the candidate's group in `family` (the run
 * length a chain has built); 0 when the candidate has no group or `value` names another one.
 */
export function ChainLength(player, candidateTags, family, value)
{
    const now = GroupValue(candidateTags, family);
    if (now === null || (value !== undefined && value !== now))
    {
        return FIRST;
    }
    const log = [...logOf(player)].reverse();
    const broken = log.findIndex((tags) => GroupValue(tags, family) !== now);
    return broken === -1
        ? log.length
        : broken;
}

/**
 * Whether a card with `candidateTags` continues the chain: the previous play and this one share
 * a group in `family`, and, when `value` is given, that group is `value`.
 */
export function ChainHolds(previousTags, candidateTags, family, value)
{
    if (!previousTags)
    {
        return false;
    }
    const before = GroupValue(previousTags, family);
    const now = GroupValue(candidateTags, family);
    if (before === null || before !== now)
    {
        return false;
    }
    return value === undefined || value === now;
}
