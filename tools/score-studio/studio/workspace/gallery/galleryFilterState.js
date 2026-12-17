// The gallery's shared filter state: what row B's search, filter, sort and group set, and what
// the grid reads back. No page access, so tests and the grid share it as it is.
//
// API
//   GalleryFilterState()          the state { filter, query, grouped, combinedByType, ... }
//   SubscribeGalleryFilter(fn)    fn() runs after any change; returns the function that stops it
//   NotifyGalleryFilter()         call after changing the state's fields directly
//   SetFilterQuery(query)         the search text; notifies
//   SetEntriesSource(fn)          fn() returns the rows to filter (the grid's entries)
//   HasEntriesSource()            true once a source is named
//   EntriesSourceRows()           the source's rows before any filter
//   FilteredEntries()             the source's rows after the filter, search and sort
//   ApplyFilter(filter, rows, query, nameOf)   the same, for any filter and rows
//   KindCounts(rows)              { kind: number } for the popover and the count
//   SetClassVocabulary(names)     the class names the popover lists (keeps unticked ones)
//   ClassVocabulary()             those names
//   DisplayOf(key) / SetDisplay(key, mode)   how a view (ViewKey()) draws its tiles; an old id
//                                 maps to the mode that replaces it
//   ChooseDisplay(key, choiceId)  a menu choice: Cards comes back at the size it last had
//   SetGrouped(grouped)           separate sections (true) or one combined set (false)
//   ViewKey()                     the display key of the current grouping
//   ResetGalleryFilterState()     back to the starting state (tests)
//
// A row is { kind, name, cls, cp } with kind one of the filter's kinds, cls the class name as
// ClassVocabulary lists it, and cp a number. A row may add rank (a string), shifted (a boolean)
// and deckIds (an array): the filter's More group narrows by them when it is set.
import rowB from '../config/rowBConfig.js';
import { CardSizeOf, ModeForChoice, NormalizeDisplay } from './galleryViews.js';

const { filter: filterConfig, views, studioFilters } = rowB;
const NO_SORT = 0;
const listeners = new Set();
let entriesSource = null;
let state = null;

const COST_FILTERS = studioFilters.costFilters || [];

function defaultCostFilters()
{
    return Object.fromEntries(
        COST_FILTERS.map(entry => [entry.id, studioFilters.allValue]),
    );
}

function MakeStudioFilters()
{
    return {
        rank: studioFilters.allValue,
        shifted: false,
        ...defaultCostFilters(),
        deck: studioFilters.allValue,
    };
}

/** A filter: types with their order and which show, classes, sort and direction. */
export function MakeFilter(kinds, shown, classNames)
{
    return {
        order: [...kinds],
        shown: new Set(shown),
        defaultShown: new Set(shown),
        classes: new Set(classNames),
        sort: filterConfig.defaultSort,
        descending: false,
        group: true,
        onlyDeployed: false,
        studio: MakeStudioFilters(),
    };
}

function MakeState()
{
    return {
        filter: MakeFilter(filterConfig.kinds, filterConfig.shown, [filterConfig.classlessName]),
        classNames: [filterConfig.classlessName],
        query: '',
        grouped: true,
        combinedByType: true,
        sectionViews: {},
        cardSizes: {},
        display: null,
        cardSize: undefined,
    };
}

function Current()
{
    if (!state)
    {
        state = MakeState();
    }
    return state;
}

/** The shared state: filter, query, grouped, combinedByType and sectionViews. */
export function GalleryFilterState()
{
    return Current();
}

/** Calls the listener after every change; returns the function that stops it. */
export function SubscribeGalleryFilter(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Tells every listener the state changed; one that throws does not stop the others. */
export function NotifyGalleryFilter()
{
    for (const listener of [...listeners])
    {
        try
        {
            listener();
        }
        catch
        {
            // A broken listener must not stop the filter or the listeners after it.
        }
    }
}

/** Sets the search text and tells the listeners. */
export function SetFilterQuery(query)
{
    Current().query = String(query ?? '');
    NotifyGalleryFilter();
}

/** Names where the rows to filter come from: fn() returns an array of rows. */
export function SetEntriesSource(source)
{
    entriesSource = source;
}

/** True once a source is named. */
export function HasEntriesSource()
{
    return entriesSource !== null;
}

/** The source's rows before any filter. */
export function EntriesSourceRows()
{
    return entriesSource
        ? entriesSource()
        : [];
}

function rowCostValue(row, spec)
{
    const costs = typeof row.costOf === 'function'
        ? row.costOf()
        : null;
    const raw = costs && costs[spec.costField] !== undefined && costs[spec.costField] !== null
        ? costs[spec.costField]
        : (row[spec.id] ?? row[spec.costField]);
    if (raw === undefined || raw === null || raw === '')
    {
        return null;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed)
        ? parsed
        : null;
}

function matchesCost(selected, value)
{
    if (!selected || selected === studioFilters.allValue || value === null)
    {
        return true;
    }
    const suffix = studioFilters.costPlusSuffix;
    if (selected.endsWith(suffix))
    {
        const floor = Number(selected.slice(0, -suffix.length));
        return Number.isFinite(floor) && value >= floor;
    }
    return value === Number(selected);
}

function matchesStudio(filter, row)
{
    const studio = filter.studio ?? MakeStudioFilters();
    const { rank, shifted, deck } = studio;
    if (rank !== studioFilters.allValue && row.rank !== undefined && row.rank !== rank)
    {
        return false;
    }
    if (shifted && row.shifted !== undefined && !row.shifted)
    {
        return false;
    }
    for (const spec of COST_FILTERS)
    {
        if (!matchesCost(studio[spec.id], rowCostValue(row, spec)))
        {
            return false;
        }
    }
    return deck === studioFilters.allValue
        || !row.deckIds
        || row.deckIds.includes(deck);
}

function matchesRow(filter, row, needle, nameOf)
{
    return filter.shown.has(row.kind)
        && filter.classes.has(row.cls)
        && matchesStudio(filter, row)
        && (!needle || nameOf(row).toLowerCase().includes(needle));
}

function ByName(first, second)
{
    return first.name.localeCompare(second.name);
}

function compareByCost(spec)
{
    return (first, second) =>
    {
        const left = rowCostValue(first, spec);
        const right = rowCostValue(second, spec);
        if (left === null && right === null)
        {
            return ByName(first, second);
        }
        if (left === null)
        {
            return 1;
        }
        if (right === null)
        {
            return -1;
        }
        return (left - right) || ByName(first, second);
    };
}

const COST_COMPARATORS = Object.fromEntries(
    COST_FILTERS.map(spec => [spec.id, compareByCost(spec)]),
);

function SortComparator(filter)
{
    const comparators = {
        custom: () => NO_SORT,
        name: ByName,
        class: (first, second) => first.cls.localeCompare(second.cls),
        cp: (first, second) => first.cp - second.cp,
        ...COST_COMPARATORS,
        kind: (first, second) => filter.order.indexOf(first.kind) - filter.order.indexOf(second.kind),
    };
    return comparators[filter.sort] ?? comparators.custom;
}

/** The rows that pass the filter and the search, sorted; the input array is not changed. */
export function ApplyFilter(filter, rows, query, nameOf = row => row.name)
{
    const needle = String(query ?? '').trim().toLowerCase();
    const passing = rows.filter(row => matchesRow(filter, row, needle, nameOf));
    const sorted = [...passing].sort(SortComparator(filter));
    if (filter.descending)
    {
        sorted.reverse();
    }
    return sorted;
}

/** The entries source's rows after the shared filter and search. */
export function FilteredEntries()
{
    const { filter, query } = Current();
    return ApplyFilter(filter, EntriesSourceRows(), query);
}

/** How many rows each kind has. */
export function KindCounts(rows)
{
    const counts = {};
    for (const row of rows)
    {
        counts[row.kind] = (counts[row.kind] ?? 0) + 1;
    }
    return counts;
}

/** The class names the popover lists; a name already known keeps its ticked state. */
export function SetClassVocabulary(names)
{
    const current = Current();
    if (names.join() === current.classNames.join())
    {
        return;
    }
    const known = new Set(current.classNames);
    const unticked = new Set(current.classNames.filter(name => !current.filter.classes.has(name)));
    current.classNames = [...names];
    current.filter.classes = new Set(
        names.filter(name => !known.has(name) || !unticked.has(name)),
    );
    NotifyGalleryFilter();
}

/** The class names the popover lists, in order. */
export function ClassVocabulary()
{
    return [...Current().classNames];
}

/** The key the display choice is remembered under for the current grouping. */
export function ViewKey()
{
    return Current().grouped
        ? views.sections
        : views.combined;
}

/** How the gallery draws its tiles: a mode id from galleryViews.json, preserved across grouping. */
export function DisplayOf(key)
{
    const current = Current();
    return NormalizeDisplay(current.display || current.sectionViews[key] || views.defaultDisplay);
}

/** Sets how the gallery draws its tiles (shared across groupings) and tells the listeners. */
export function SetDisplay(key, mode)
{
    const current = Current();
    const normal = NormalizeDisplay(mode);
    const size = CardSizeOf(normal);
    current.display = normal;
    current.sectionViews[key] = normal;
    if (size)
    {
        current.cardSize = size;
        current.cardSizes[key] = size;
    }
    NotifyGalleryFilter();
}

/** Sets the display a menu choice means; Cards keeps its remembered size across groupings. */
export function ChooseDisplay(key, choiceId)
{
    const current = Current();
    SetDisplay(key, ModeForChoice(choiceId, current.cardSize || current.cardSizes[key]));
}

/** Separate sections per type (true) or one combined set ordered by type (false). */
export function SetGrouped(grouped)
{
    const current = Current();
    current.grouped = grouped;
    current.combinedByType = true;
    NotifyGalleryFilter();
}

/** Back to the starting state, with no listeners and no source. */
export function ResetGalleryFilterState()
{
    state = null;
    listeners.clear();
    entriesSource = null;
}
