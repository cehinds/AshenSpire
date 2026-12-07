// The fight's snapshot as a tree of values a pin or an expression can name (like e1.hp or
// piles.hand.count) and as the rows the Watch pane lists. It draws nothing, so the pane and the
// tests share it.
import config from './playWatch.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';

const { watch } = config;
const TEXT_ROOT = 'workspaceWatch.watch';
const NO_ITEMS = [];
const ONE = 1;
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

// The posted card list is cut when long, so the game's own count is the true size of a pile.
function pileCount(snapshot, name, cards)
{
    return snapshot?.[config.pileCountsKey]?.[name] ?? cards.length;
}

function pilesNode(snapshot)
{
    return Object.fromEntries(Object.entries(snapshot?.piles ?? {}).map(([name, cards]) => [
        name,
        {
            [watch.countKey]: pileCount(snapshot, name, cards),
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
    tree[watch.pilesKey] = pilesNode(snapshot);
    if (Array.isArray(snapshot?.triggers) && snapshot.triggers.length > NONE)
    {
        tree.triggers = snapshot.triggers;
    }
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

function phaseRows(fighter)
{
    return (fighter.phases ?? NO_ITEMS).flatMap((phase, index) =>
    {
        const n = index + ONE;
        const base = `${fighter.id}.phases.${index}`;
        const def = {
            registry: watch.phases.registry,
            id: fighter.name,
        };
        return [
            {
                path: `${base}.scrub`,
                label: words('bossPhase.state', { n }),
                text: phase.fired
                    ? words('bossPhase.firedUnknown')
                    : words('bossPhase.notYet'),
                scrub: {
                    enemy: fighter.id,
                    index,
                    fired: phase.fired,
                },
            },
            {
                path: `${base}.pct`,
                label: words('bossPhase.threshold', { n }),
                text: words('bossPhase.thresholdText', { pct: phase.pct }),
                def: {
                    ...def,
                    path: `phases.${index}.pct`,
                    kind: 'number',
                    value: phase.pct,
                },
            },
            {
                path: `${base}.unlockMoves`,
                label: words('bossPhase.cards', { n }),
                text: (phase.unlockMoves ?? NO_ITEMS).length > NONE
                    ? phase.unlockMoves.join(words('bossPhase.listJoin'))
                    : words('bossPhase.noCards'),
                def: {
                    ...def,
                    path: `phases.${index}.unlockMoves`,
                    kind: 'list',
                    value: phase.unlockMoves ?? NO_ITEMS,
                },
            },
        ];
    });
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
        rows: [
            ...valueRows,
            ...statusRows(fighter),
            ...intentRows(fighter),
            ...phaseRows(fighter),
        ],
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
                count: pileCount(snapshot, name, cards),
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

function triggerCounterText(entry)
{
    const { triggerWords } = watch;
    const parts = [];
    if (entry.limitPerCombat !== null)
    {
        parts.push(words(triggerWords.combatCounter, {
            fires: entry.fires,
            limit: entry.limitPerCombat,
            remaining: entry.remainingCombat,
        }));
    }
    if (entry.limitPerTurn !== null)
    {
        parts.push(words(triggerWords.turnCounter, {
            fires: entry.turnFires,
            limit: entry.limitPerTurn,
            remaining: entry.remainingTurn,
        }));
    }
    return parts.length
        ? parts.join(watch.triggerCounterSeparator)
        : words(triggerWords.unlimitedCounter, { fires: entry.fires });
}

function triggersGroup(snapshot)
{
    const list = snapshot[watch.triggersKey] ?? NO_ITEMS;
    if (list.length === NONE)
    {
        return null;
    }
    const { triggerWords, pathSeparator } = watch;
    return {
        id: watch.triggersKey,
        title: words(watch.triggersKey),
        rows: list.map((entry, index) => (
            {
                path: [
                    watch.triggersKey,
                    index,
                    watch.triggerFiresKey,
                ].join(pathSeparator),
                label: words(triggerWords.rowLabel, {
                    card: entry.cardName || entry.cardId,
                    event: entry.event,
                }),
                text: triggerCounterText(entry),
            }
        )),
    };
}

/** The groups of rows the pane lists: the fight, each fighter, the piles, and active card triggers. */
export function WatchGroups(snapshot)
{
    if (!snapshot)
    {
        return NO_ITEMS;
    }
    const groups = [
        fightGroup(snapshot),
        ...snapshot.sides.map(fighterGroup),
        pilesGroup(snapshot),
    ];
    const triggers = triggersGroup(snapshot);
    if (triggers)
    {
        groups.push(triggers);
    }
    return groups;
}
