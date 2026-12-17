// The Deploy & Lists pane's data, as plain functions: Studio's lists and local deploy become the
// rows the mockup draws, the Filter's model, the sorts, the mode choices and the summary line.
// No DOM and no Studio state: callers pass the lists, the deploy and the lookups.
import deployConfig from '../config/deploy.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { PluralStudioText } from '../../kit/plural.js';

const { kinds, textKeys, sortFields, filterDefaults } = deployConfig;
const NOT_FOUND = -1;
const FIRST = 0;
const NONE = 0;
const TAIL = 1;

function word(prefixKey, id)
{
    return StudioText([
        textKeys[prefixKey],
        id,
    ].join(deployConfig.keySeparator));
}

/** The words the shared filter popover needs for lists: kinds, classes and sorts. */
export function DeployFilterVocabulary(classNames)
{
    const ids = kinds.order;
    const sortIds = sortFields.ids;
    return {
        kindLabels: Object.fromEntries(ids.map(id => [id, word('kindLabelPrefix', id)])),
        kindTips: Object.fromEntries(ids.map(id => [id, word('kindTipPrefix', id)])),
        classes: [...classNames],
        classTips: { [classlessName()]: StudioText(textKeys.classlessTip) },
        sorts: sortIds.map(id => [id, word('sortPrefix', id)]),
        sortTips: Object.fromEntries(sortIds.map(id => [id, word('sortTipPrefix', id)])),
    };
}

function classlessName()
{
    return StudioText(textKeys.classless);
}

/** A new filter: every kind shown, every class on once SyncFilterClasses has seen it. */
export function MakeDeployFilter()
{
    return {
        order: [...kinds.order],
        shown: new Set(kinds.order),
        defaultShown: new Set(kinds.order),
        classes: new Set(),
        knownClasses: new Set(),
        sort: sortFields.default,
        descending: false,
        group: filterDefaults.group,
        onlyDeployed: filterDefaults.onlyDeployed,
    };
}

/** Turns a class on the first time it is seen, so a class added later shows its lists. */
export function SyncFilterClasses(filter, classNames)
{
    for (const className of classNames)
    {
        if (!filter.knownClasses.has(className))
        {
            filter.knownClasses.add(className);
            filter.classes.add(className);
        }
    }
}

/** The class names lists can carry: each class in the Studio's order, then Classless. */
export function DeployClassNames(classRows)
{
    return [
        ...classRows.map(row => row.name),
        classlessName(),
    ];
}

/** The deploy mode choices { value, label, tip }, each with the Studio's words. */
export function DeployModeChoices(modeIds)
{
    return modeIds.map(value => ({
        value,
        label: word('modePrefix', value),
        tip: word('modeTipPrefix', value),
    }));
}

/** The merge strategy choices { value, label }. */
export function DeployStrategyChoices(strategyIds)
{
    return strategyIds.map(value => ({
        value,
        label: word('strategyPrefix', value),
    }));
}

function entryCountText(list)
{
    const countKey = list.kind === kinds.deck
        ? textKeys.cards
        : textKeys.gear;
    return PluralStudioText(countKey, list.entries.length);
}

function rowMeta(className, list)
{
    return [
        className,
        entryCountText(list),
    ].join(StudioText(textKeys.metaSeparator));
}

// The name's tooltip: the name with the class and count the narrow pane hides.
function nameTip(list, meta)
{
    return [
        list.name,
        meta,
    ].join(StudioText(textKeys.metaSeparator));
}

function rowOf(list, context)
{
    const className = list.assignedClassId
        ? context.classNameOf(list.assignedClassId)
        : classlessName();
    const deployIndex = context.deployIds.indexOf(list.id);
    const isDeployed = deployIndex !== NOT_FOUND;
    const meta = rowMeta(className, list);
    return {
        key: list.id,
        id: list.id,
        kind: list.kind,
        name: list.name,
        className,
        meta,
        nameTip: nameTip(list, meta),
        entries: list.entries.map(entry => ({
            id: entry,
            name: context.entryNameOf(list.kind, entry),
        })),
        isDeployed,
        deployMode: context.modeById.get(list.id) ?? list.deployMode,
        canMoveUp: deployIndex > FIRST,
        canMoveDown: isDeployed && deployIndex < context.deployIds.length - TAIL,
    };
}

// Deployed lists first, in deploy order (last wins), then the rest by kind.
function studioOrder(lists, deployEntries)
{
    const byId = new Map(lists.map(list => [list.id, list]));
    const deployed = deployEntries
        .map(entry => byId.get(entry.id))
        .filter(Boolean);
    const deployedIds = new Set(deployed.map(list => list.id));
    const others = kinds.order.flatMap(kind => lists.filter(
        list => list.kind === kind && !deployedIds.has(list.id),
    ));
    return [
        ...deployed,
        ...others,
    ];
}

function passesFilter(row, filter, query)
{
    const needle = query.trim().toLowerCase();
    return filter.shown.has(row.kind)
        && filter.classes.has(row.className)
        && (!filter.onlyDeployed || row.isDeployed)
        && (!needle || row.name.toLowerCase().includes(needle));
}

const SORTERS = {
    custom: () => NONE,
    name: (first, second) => first.name.localeCompare(second.name),
    class: (first, second) => first.className.localeCompare(second.className),
    kind: (first, second, filter) => filter.order.indexOf(first.kind)
        - filter.order.indexOf(second.kind),
};

function sortedRows(rows, filter)
{
    const sorted = [...rows].sort((first, second) => SORTERS[filter.sort](first, second, filter));
    if (filter.descending)
    {
        sorted.reverse();
    }
    if (filter.group && filter.sort === sortFields.default)
    {
        sorted.sort((first, second) => SORTERS.kind(first, second, filter));
    }
    return sorted;
}

/**
 * The rows to draw. inputs: lists (as { id, kind, name, assignedClassId, entries, deployMode }),
 * deploy ({ lists: [{ id, kind, deployMode }] }), filter, query, classNameOf(classId),
 * entryNameOf(kind, entryId).
 */
export function BuildDeployRows(inputs)
{
    const { lists, deploy, filter, query } = inputs;
    const context = {
        classNameOf: inputs.classNameOf,
        entryNameOf: inputs.entryNameOf,
        deployIds: deploy.lists.map(entry => entry.id),
        modeById: new Map(deploy.lists.map(entry => [entry.id, entry.deployMode])),
    };
    const rows = studioOrder(lists, deploy.lists)
        .map(list => rowOf(list, context))
        .filter(row => passesFilter(row, filter, query));
    return sortedRows(rows, filter);
}

/** How many lists there are of each kind, for the Filter's counts. */
export function CountKinds(lists)
{
    const counts = Object.fromEntries(kinds.order.map(kind => [kind, NONE]));
    for (const list of lists)
    {
        counts[list.kind] = (counts[list.kind] ?? NONE) + TAIL;
    }
    return counts;
}

/** The words for the empty list: nothing deployed, a filter hiding all, or no lists at all. */
export function EmptyListText({ listCount, deployCount, filter })
{
    if (filter.onlyDeployed && deployCount === NONE)
    {
        return StudioText(textKeys.emptyOnlyDeployed);
    }
    return StudioText(listCount > NONE
        ? textKeys.emptyFiltered
        : textKeys.emptyNone);
}

/** The line under the list: "2 lists · Last wins · Local Overlay". */
export function DeploySummaryText({ count, strategy, targetLabel })
{
    const strategyKey = [
        textKeys.strategyPrefix,
        strategy,
    ].join(deployConfig.keySeparator);
    return PluralStudioText(
        textKeys.summary,
        count,
        {
            strategy: StudioText(strategyKey),
            target: targetLabel,
        },
    );
}

/** The deploy button's words, "▶ Deploy 2 & Play". */
export function DeployButtonText(count)
{
    return StudioText(textKeys.deployPlay, { count });
}

/** The button's tip: the full words ("Deploy 3 & Play") and what the button does. */
export function DeployButtonTip(count)
{
    return StudioText(textKeys.deployFullTip, {
        full: StudioText(textKeys.deployPlayFull, { count }),
        tip: StudioText(textKeys.deployTip),
    });
}

/**
 * Where a dragged row lands in the deploy order: { fromIndex, toIndex }, or null when the dragged
 * row is not deployed. `keys` are the visible rows' ids in their order before the move.
 */
export function DeployMoveOfDrag(deployIds, keys, from, to)
{
    const movedId = keys[from];
    const fromIndex = deployIds.indexOf(movedId);
    if (fromIndex === NOT_FOUND)
    {
        return null;
    }
    const targetIndex = deployIds.indexOf(keys[to]);
    const lastDeployed = deployIds.length - TAIL;
    return {
        fromIndex,
        toIndex: targetIndex === NOT_FOUND
            ? lastDeployed
            : targetIndex,
    };
}
