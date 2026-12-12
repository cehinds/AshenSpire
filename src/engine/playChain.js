// The tags of each card an owner played this turn, so a `chain` condition can ask whether the
// card being played shares a group with the ones before it. The log is kept on the combat, not
// on the player, so the event log's player snapshots stay as they were. It resets when the
// owner's turn starts and is appended after a play has been resolved, so every effect and
// trigger of that play reads only the plays before it. Tunables: balance.combatRules.playChain.

const FIRST = 0;

function rulesOf(ctx)
{
    return ctx.registries.balance.combatRules.playChain;
}

function ownerKeyOf(ctx, owner)
{
    return ctx.playerIdForEntity?.(owner) ?? owner?.id;
}

function logOf(ctx, owner)
{
    return ctx?.[rulesOf(ctx).stateKey]?.[ownerKeyOf(ctx, owner)] ?? [];
}

function setLog(ctx, owner, log)
{
    const { stateKey } = rulesOf(ctx);
    ctx[stateKey] = {
        ...(ctx[stateKey] || {}),
        [ownerKeyOf(ctx, owner)]: log,
    };
}

/** The log state as a snapshot field, under the configured state key; empty when none is kept. */
export function PlayLogSnapshotField(ctx)
{
    const { stateKey } = rulesOf(ctx);
    return ctx[stateKey]
        ? { [stateKey]: ctx[stateKey] }
        : {};
}

/** Puts a snapshot's saved log state back on the restored combat. */
export function RestorePlayLogs(ctx, saved)
{
    const { stateKey } = rulesOf(ctx);
    if (saved[stateKey])
    {
        ctx[stateKey] = saved[stateKey];
    }
}

/** The tags of every card the owner has played this turn, oldest first. */
export function PlayLogOf(ctx, owner)
{
    return logOf(ctx, owner);
}

/** Empties the owner's log: a new turn starts a new chain. */
export function ResetPlayLog(ctx, owner)
{
    if (ctx?.[rulesOf(ctx).stateKey])
    {
        setLog(ctx, owner, []);
    }
}

/** Keeps a play's tags on its pending play to be logged when it resolves; logs at once if none. */
export function HoldPlayForChain(ctx, owner, tags)
{
    if (ctx.pendingAbilityPlay)
    {
        ctx.pendingAbilityPlay.chainTags = tags;
        return;
    }
    RecordPlay(ctx, owner, tags);
}

/** Appends one played card's tags; the log keeps only its newest plays. */
export function RecordPlay(ctx, owner, tags)
{
    const kept = logOf(ctx, owner).slice(-(rulesOf(ctx).logLimit - 1));
    setLog(ctx, owner, [
        ...kept,
        [...(tags || [])],
    ]);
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
export function ChainLength(ctx, owner, candidateTags, family, value)
{
    const now = GroupValue(candidateTags, family);
    if (now === null || (value !== undefined && value !== now))
    {
        return FIRST;
    }
    const log = [...logOf(ctx, owner)].reverse();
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
