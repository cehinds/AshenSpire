// Inspect, the game's half: finds the game object under an element and reads its live values
// from the fight. Which objects exist and which rows show is data in studioDebugTargets.json,
// so nothing here names a card, an enemy or a screen.
import { studioDebugTargets as config } from '../content/generated/studioDebugTargets.js';
import { WithStatusTotals } from './studioDebugStatusTotals.js';
import { FillList, FillPairs, FillValues, ValueAt } from './studioDebugPath.js';

const { targets, live } = config;
const mainTargets = targets.filter((rule) => !rule.fallback);
const fallbackTargets = targets.filter((rule) => rule.fallback);
const SEPARATOR = '.';
const NO_TEXT = '';

function readSource(element, source)
{
    if (!source)
    {
        return null;
    }
    if (source.value !== undefined)
    {
        return source.value;
    }
    const text = element.getAttribute(source.attribute);
    return text === NO_TEXT
        ? null
        : text;
}

function ownerOf(element, owner)
{
    if (!owner)
    {
        return null;
    }
    const holder = element.closest(owner.selector);
    return holder
        ? readSource(holder, owner)
        : null;
}

function targetOf(element, rule)
{
    return {
        kind: rule.kind,
        id: readSource(element, rule.id),
        instance: readSource(element, rule.instance),
        owner: ownerOf(element, rule.owner),
        element,
    };
}

function findAmong(element, rules)
{
    for (let current = element; current; current = current.parentElement)
    {
        const rule = rules.find((candidate) => current.matches(candidate.selector));
        if (rule)
        {
            return targetOf(current, rule);
        }
    }
    return null;
}

/**
 * The game object under `element` as { kind, id, instance, owner, element }: the innermost one,
 * and among targets on one element the first in the list. Fallback targets count last.
 */
export function FindTarget(element)
{
    return findAmong(element, mainTargets) ?? findAmong(element, fallbackTargets);
}

function listOf(combat, path)
{
    const found = ValueAt(combat, path);
    if (found === undefined || found === null)
    {
        return [];
    }
    return Array.isArray(found)
        ? found
        : [found];
}

function findRecord(combat, spec, scope)
{
    const wanted = scope[spec.match];
    for (const path of spec.lists)
    {
        const record = listOf(combat, path).find((candidate) => candidate?.[spec.key] === wanted);
        if (record)
        {
            return {
                record,
                zone: path.split(SEPARATOR).at(-1),
            };
        }
    }
    return {};
}

function definitionOf(combat, spec, scope)
{
    const key = ValueAt(scope, spec.key);
    try
    {
        return combat.registries?.[spec.registry]?.get(key);
    }
    catch
    {
        return undefined;
    }
}

function rowText(row, scope)
{
    if (row.pairs)
    {
        return FillPairs(ValueAt(scope, row.pairs), row.template);
    }
    if (row.list)
    {
        return FillList(ValueAt(scope, row.list), row.template);
    }
    return FillValues(row.template, scope);
}

function rowsOf(spec, scope)
{
    return (spec.rows ?? [])
        .map((row) => ({
            label: row.label,
            text: rowText(row, scope),
        }))
        .filter((row) => row.text !== null);
}

function scopeOf(combat, target, spec)
{
    const scope = {
        id: target.id,
        instance: target.instance,
        owner: target.owner,
    };
    if (!combat)
    {
        return scope;
    }
    if (spec.record)
    {
        const found = findRecord(combat, spec.record, scope);
        Object.assign(scope, found, { record: WithStatusTotals(found.record) });
    }
    if (scope.id === null && spec.idOf)
    {
        scope.id = ValueAt(scope, spec.idOf) ?? null;
    }
    if (spec.definition)
    {
        scope.def = definitionOf(combat, spec.definition, scope);
    }
    return scope;
}

/** { hit, rows } for a target: its kind, id and name, and one row per live value that exists. */
export function DescribeTarget(combat, target)
{
    const spec = live[target.kind] ?? {};
    const scope = scopeOf(combat, target, spec);
    const name = spec.name
        ? ValueAt(scope, spec.name)
        : null;
    return {
        hit: {
            kind: target.kind,
            id: scope.id,
            instance: target.instance,
            owner: target.owner,
            name: name ?? scope.id,
        },
        rows: rowsOf(spec, scope),
    };
}

/** The Watch row path of a target (its live row in the Watch pane), or null when it has none. */
export function WatchPathOf(combat, target)
{
    const spec = live[target.kind] ?? {};
    if (!spec.watchPath)
    {
        return null;
    }
    return FillValues(spec.watchPath, scopeOf(combat, target, spec));
}

/** Every target of this kind below `root`, in the order the targets list gives its rules. */
export function TargetsOfKind(root, kind)
{
    return targets
        .filter((rule) => rule.kind === kind)
        .flatMap((rule) =>
            [...root.querySelectorAll(rule.selector)]
                .map((element) => targetOf(element, rule))
        );
}
