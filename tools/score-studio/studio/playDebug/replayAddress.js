// The game address a replay starts from, and the parts of an address a replay keeps. Pure, so the
// recorder, the player and the tests share it.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playWatch.json' with { type: 'json' };

const { replay } = config;
const QUERY_MARK = '?';
const HASH_MARK = '#';
const START = 0;
const NOT_FOUND = -1;
const ignored = new Set([...replay.ignoredParams, protocol.watch.replay.baselinesParam]);

function pageOf(address)
{
    const cuts = [QUERY_MARK, HASH_MARK]
        .map((mark) => address.indexOf(mark))
        .filter((index) => index > NOT_FOUND);
    return cuts.length > START
        ? address.slice(START, Math.min(...cuts))
        : address;
}

function queryOf(address)
{
    const from = address.indexOf(QUERY_MARK);
    return from === NOT_FOUND
        ? ''
        : address.slice(from + 1).split(HASH_MARK)[START];
}

/** What a replay keeps of an address: { setup, params } without the seed, stamp and flag. */
export function AddressParts(address)
{
    const query = new URLSearchParams(queryOf(address));
    const params = {};
    query.forEach((value, name) =>
    {
        const isKept = !ignored.has(name) && name !== replay.setupParam
            && name !== protocol.watch.fight.seedParam;
        if (isKept)
        {
            params[name] = value;
        }
    });
    return {
        setup: query.get(replay.setupParam),
        params,
    };
}

/** The address that starts `record`'s fight again: its page, params, setup and exact seed. */
export function ReplayAddress(address, record, baselinesFlag = null)
{
    const query = new URLSearchParams(record.params ?? {});
    if (baselinesFlag)
    {
        query.set(baselinesFlag.name, baselinesFlag.value);
    }
    if (record.setup)
    {
        query.set(replay.setupParam, record.setup);
    }
    query.set(protocol.watch.fight.seedParam, record.seed);
    return `${pageOf(address)}${QUERY_MARK}${query.toString()}`;
}

/**
 * Leaves the replay's start changes for the game in the tab's session storage and returns the
 * address flag that names them, or null when there are none.
 */
export function StoreReplayBaselines(storage, changes)
{
    const { baselinesParam, baselinesKey, baselinesValue } = protocol.watch.replay;
    if (changes.length === START)
    {
        storage.removeItem(baselinesKey);
        return null;
    }
    storage.setItem(baselinesKey, JSON.stringify(changes));
    return {
        name: baselinesParam,
        value: baselinesValue,
    };
}
