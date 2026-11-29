// A status whose feature has a `parts.pool` part keeps a pool of points on its holder (Ward HP):
// new stacks add points, and the stacks count the pool in whole stacks. No feature id in code.
import { featureCatalog } from '../../content/generated/featureCatalog.js';
import { LookUpPath } from '../valuePath.js';

const POOL_PART = 'pool';
const NO_POINTS = 0;

function poolFeatures(catalog)
{
    return Object.values(catalog.features)
        .filter(feature => feature.statusId && feature.parts?.[POOL_PART]);
}

// The pool part of the feature that is status `statusId`, or null when it keeps no pool.
export function StackPoolPart(statusId, catalog = featureCatalog)
{
    const feature = poolFeatures(catalog).find(entry => entry.statusId === statusId);
    return feature?.parts[POOL_PART] ?? null;
}

// True when the fight rules turn this pool on (its rulesSwitch path holds the `equals` value).
export function StackPoolSwitchedOn(pool, rules)
{
    const switchRule = pool.rulesSwitch;
    return LookUpPath(rules ?? {}, switchRule.path).value === switchRule.equals;
}

// Points one stack adds, read from the fight rules; anything but a positive whole number is 0.
export function StackPoolRulesPerStack(pool, rules)
{
    const perStack = LookUpPath(rules ?? {}, pool.rulesPerStack).value;
    return Number.isInteger(perStack) && perStack > 0
        ? perStack
        : NO_POINTS;
}

// The pool's points on `entity`: its saved field, else its stacks times `perStack`.
export function StackPoolPoints(entity, statusId, pool, perStack)
{
    const stacks = entity.statuses?.[statusId]?.stacks;
    if (!(stacks > 0))
    {
        return NO_POINTS;
    }
    const saved = entity[pool.field];
    if (Number.isFinite(saved))
    {
        return Math.max(NO_POINTS, Math.floor(saved));
    }
    return Math.max(NO_POINTS, Math.floor(stacks * perStack));
}
