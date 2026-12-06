// The fight's snapshot as a tree of values a pin or an expression can name (like e1.hp or
// piles.hand.count) and as the rows the Watch pane lists. It draws nothing, so the pane and the
// tests share it.
import config from './playWatch.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';

const { watch } = config;
const TEXT_ROOT = 'workspaceWatch.watch';
const NO_ITEMS = [];
const NO_TEXT = '';
const NONE = 0;
const maxKeys = new Set(Object.values(watch.pairs));
const knownLabels = new Set(watch.knownLabels);

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function labelOf(key)
{
    return knownLabels.has(key)
        ? words(key)
        : key;
}

function fighterNode(fighter)
{
    const { resources, ...rest } = fighter;
    return {
        ...rest,
        ...resources,
    };
}

function pilesNode(piles)
{
    return Object.fromEntries(Object.entries(piles ?? {}).map(([name, cards]) => [
        name,
        {
            [watch.countKey]: cards.length,
            [watch.namesKey]: cards,
        },
    ]));
}

/** The values of a snapshot by path: turn, phase, result, one node per fighter id, and piles. */
export function WatchTree(snapshot)
{
    const tree = {};
    watch.fightPaths.forEach((key) =>
    {
        tree[key] = snapshot?.[key];
    });
    (snapshot?.sides ?? NO_ITEMS).forEach((fighter) =>
    {
        tree[fighter.id] = fighterNode(fighter);
    });
    tree[watch.pilesKey] = pilesNode(snapshot?.piles);
    return tree;
}

function valueText(fighter, key)
{
    const value = fighterNode(fighter)[key];
    const maxKey = watch.pairs[key];
    const max = maxKey
        ? fighterNode(fighter)[maxKey]
        : undefined;
    return max === undefined
        ? String(value)
        : words('pair', {
            value,
            max,
        });
}

function fighterKeys(fighter)
{
    const resourceKeys = Object.keys(fighter.resources ?? {})
        .filter((key) => !maxKeys.has(key));
    return [...watch.fighterRows, ...resourceKeys]
        .filter((key) => fighterNode(fighter)[key] !== undefined);
}

function statusRows(fighter)
{
    const statuses = Object.entries(fighter[watch.statusesKey] ?? {});
    if (statuses.length === NONE)
    {
        return [
            {
                path: `${fighter.id}.${watch.statusesKey}`,
                label: words(watch.statusesKey),
                text: words('noStatuses'),
                muted: true,
            },
        ];
    }
    return statuses.map(([name, stacks]) => (
        {
            path: `${fighter.id}.${watch.statusesKey}.${name}`,
            label: name,
            text: String(stacks),
        }
    ));
}

function intentRows(fighter)
{
    const intent = fighter[watch.intentKey];
    if (!intent)
    {
        return NO_ITEMS;
    }
    return [
        {
            path: `${fighter.id}.${watch.intentKey}`,
            label: words(watch.intentKey),
            text: Object.values(intent).join(watch.intentJoin),
        },
    ];
}

function fighterGroup(fighter)
{
    const title = words(`side.${fighter.role}`, {
        name: fighter.name,
        id: fighter.id,
    });
    const valueRows = fighterKeys(fighter).map((key) => (
        {
            path: `${fighter.id}.${key}`,
            label: labelOf(key),
            text: valueText(fighter, key),
        }
    ));
    return {
        id: fighter.id,
        title,
        role: fighter.role,
        name: fighter.name,
        rows: [...valueRows, ...statusRows(fighter), ...intentRows(fighter)],
    };
}

function fightGroup(snapshot)
{
    const rows = watch.fightPaths
        .filter((key) => snapshot[key] !== undefined && snapshot[key] !== NO_TEXT)
        .map((key) => (
            {
                path: key,
                label: words(key),
                text: String(snapshot[key]),
            }
        ));
    return {
        id: 'fight',
        title: words('fight'),
        rows,
    };
}

function pilesGroup(snapshot)
{
    const rows = Object.entries(snapshot.piles ?? {}).map(([name, cards]) => (
        {
            path: `${watch.pilesKey}.${name}.${watch.countKey}`,
            label: words(name),
            text: words('pileValue', {
                count: cards.length,
                names: cards.slice(NONE, watch.maxNames).join(watch.namesJoin),
            }),
            valuePath: `${watch.pilesKey}.${name}`,
        }
    ));
    return {
        id: watch.pilesKey,
        title: words('piles'),
        rows,
    };
}

/** The groups of rows the pane lists: the fight, each fighter, then the piles. */
export function WatchGroups(snapshot)
{
    if (!snapshot)
    {
        return NO_ITEMS;
    }
    return [
        fightGroup(snapshot),
        ...snapshot.sides.map(fighterGroup),
        pilesGroup(snapshot),
    ];
}
