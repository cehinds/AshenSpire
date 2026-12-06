// The values the game has shown so far (card ids, tags, statuses, event types, trigger sources),
// kept so a breakpoint's text box can suggest them. Which paths feed which list is data
// (breakpointKinds.json, suggest).
import config from './breakpointKinds.json' with { type: 'json' };
import { ValueAtPath } from './breakpointRules.js';

const { suggest } = config;
const LIST_NAMES = Object.keys(suggest).filter((name) => typeof suggest[name] === 'object');
const NO_ITEMS = [];
const lists = new Map(LIST_NAMES.map((name) => [name, new Set()]));

function remember(name, value)
{
    const known = lists.get(name);
    if (value !== undefined && value !== null && known.size < suggest.maxPerList)
    {
        known.add(String(value));
    }
}

function learnEvent(event, name)
{
    const source = suggest[name];
    (source.fields ?? NO_ITEMS).forEach((path) => remember(name, ValueAtPath(event, path)));
    (source.listFields ?? NO_ITEMS).forEach((path) =>
    {
        (ValueAtPath(event, path) ?? NO_ITEMS).forEach((value) => remember(name, value));
    });
}

/** Learns the values of these events. */
export function LearnEvents(events)
{
    events.forEach((event) => LIST_NAMES.forEach((name) => learnEvent(event, name)));
}

/** Learns the cards in the piles and the statuses on the fighters of a snapshot. */
export function LearnSnapshot(snapshot)
{
    (suggest.cards.piles ?? NO_ITEMS).forEach((pile) =>
    {
        (snapshot.piles?.[pile] ?? NO_ITEMS).forEach((card) => remember('cards', card));
    });
    if (suggest.statuses.snapshotStatuses)
    {
        (snapshot.sides ?? NO_ITEMS).forEach((fighter) =>
        {
            Object.keys(fighter.statuses ?? {}).forEach((status) => remember('statuses', status));
        });
    }
}

/** The values known for this list, sorted. */
export function Suggestions(listName)
{
    return [...(lists.get(listName) ?? NO_ITEMS)].sort();
}

/** Forgets everything, for a new game. */
export function ResetSuggestions()
{
    lists.forEach((known) => known.clear());
}
