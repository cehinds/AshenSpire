// Acting on the fight, as pure functions: which entries a game object's menu has and why one is
// grey, how a form's answers become an action's arguments, and what a drop does. The tables are
// playActions.json; Studio's state comes in as arguments.
import config from './playActions.json' with { type: 'json' };

const HIT_PREFIX = 'hit.';
const NONE = 0;
const NO_ITEMS = [];

export const WhyNot = Object.freeze({
    notBuilt: 'notBuilt',
    noChoices: 'noChoices',
    notConnected: 'notConnected',
});

/** The actions a kind of object offers, in menu order; none for a kind not listed. */
export function MenuActionIds(kind)
{
    return config.menus[kind] ?? NO_ITEMS;
}

/**
 * The menu of a hit: [{ id, why }], why a WhyNot name when the entry is grey. `choices` says how
 * many options each named source has right now.
 */
export function ActionMenuModel(hit, { ready, choices })
{
    return MenuActionIds(hit.kind).map((id) =>
    {
        const spec = config.actions[id];
        if (spec.unavailable)
        {
            return {
                id,
                why: spec.unavailable,
            };
        }
        if (!ready)
        {
            return {
                id,
                why: WhyNot.notConnected,
            };
        }
        const empty = spec.needs && (choices[spec.needs] ?? NONE) === NONE;
        return {
            id,
            why: empty
                ? WhyNot.noChoices
                : null,
        };
    });
}

function fromHit(path, hit)
{
    return hit[path.slice(HIT_PREFIX.length)];
}

/** The arguments an action takes from the object it was started on. */
export function HitArgs(id, hit)
{
    return Object.fromEntries(Object.entries(config.actions[id].args ?? {})
        .map(([name, path]) => [name, fromHit(path, hit)]));
}

/**
 * The arguments for an action from a hit and the form's answers: whole-number answers become
 * numbers. Returns { args } or { problem: <form key> } when an answer is not a whole number.
 */
export function ActionArgs(id, hit, answers = {})
{
    const spec = config.actions[id];
    const typed = {};
    for (const [key, value] of Object.entries(answers))
    {
        const isWhole = spec.whole?.includes(key);
        const number = Number(value);
        if (isWhole && (String(value).trim() === '' || !Number.isInteger(number)))
        {
            return { problem: key };
        }
        typed[key] = isWhole
            ? number
            : value;
    }
    return {
        args: {
            ...HitArgs(id, hit),
            ...typed,
        },
    };
}

/** What dropping a source ({ kind, id }) on a zone does: { action, args }, or null for nothing. */
export function DropAction(source, zone)
{
    const rule = config.drop.kinds[source?.kind]?.[zone?.zone];
    if (!rule)
    {
        return null;
    }
    const args = {
        ...rule.args,
        [rule.fill]: source.id,
    };
    if (rule.pileArg)
    {
        args[rule.pileArg] = zone.pile;
    }
    if (rule.targetArg)
    {
        args[rule.targetArg] = zone.instance;
    }
    return {
        action: rule.action,
        args,
    };
}

/** The source a drag started on, from its payload attribute or a gallery tile's attributes. */
export function SourceOfNode(node)
{
    const marked = node?.closest?.(`[${config.drop.payloadAttribute}]`);
    if (marked)
    {
        try
        {
            return JSON.parse(marked.getAttribute(config.drop.payloadAttribute));
        }
        catch
        {
            return null;
        }
    }
    const tile = node?.closest?.(config.drop.tile.selector);
    return tile
        ? {
            kind: tile.dataset[config.drop.tile.kindAttribute],
            id: tile.dataset[config.drop.tile.idAttribute],
        }
        : null;
}
