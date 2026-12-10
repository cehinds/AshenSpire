// A status whose feature has a `parts.pool` part gains and loses pool points with no feature id
// in code: here Bonus Poise is given a pool in a catalog variant and runs the same rule as Ward.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';
import { BuildFeatureCatalog } from '../src/model/features/featureCatalog.js';
import { StackPoolPart } from '../src/model/features/stackPool.js';
import {
    GainStackPool,
    LoseStackPool,
    StackPoolActive,
    StackPoolPointsOf,
} from '../src/engine/stackPool.js';
import { getStacks } from '../src/engine/statuses.js';

const SOURCE_DIR = fileURLToPath(new URL('../games/ashenspire/content/', import.meta.url));
const POOLED_FEATURE_ID = 'barrier';
const POOLED_STATUS_ID = 'barrier';
const POOL_FIELD = 'testPool';
const POOL_EVENT = 'testPoolChanged';
const PER_STACK = 5;
const GAINED_STACKS = 3;
const LOST_STACKS = 1;
const CONSUMED_REASON = 'consumed';
const loaded = LoadFeatureCatalog(SOURCE_DIR);

function readSourceJson(relativePath)
{
    return JSON.parse(readFileSync(join(SOURCE_DIR, relativePath), 'utf8'));
}

function withPool(feature)
{
    if (feature.id !== POOLED_FEATURE_ID)
    {
        return feature;
    }
    feature.parts.pool = {
        field: POOL_FIELD,
        changedEvent: POOL_EVENT,
        rulesSwitch: {
            path: 'ward.routing',
            equals: 'hpBuffer',
        },
        rulesPerStack: 'ward.hpPerStack',
    };
    return feature;
}

function variantCatalog()
{
    const input = {
        parent: readSourceJson('features/features.json'),
        templates: readSourceJson('features/templates.json'),
        methods: readSourceJson('features/methods.json'),
        features: loaded.files.map(path => withPool(structuredClone(readSourceJson(path)))),
    };
    return BuildFeatureCatalog(input).catalog;
}

function coreFight()
{
    const events = [];
    return {
        events,
        ctx: {
            combatExpansionVersion: 2,
            gameProfile: {
                modules: {
                    effects: {
                        fixCoreVersion: 1,
                    },
                },
            },
            emit: (type, payload) => events.push({
                type,
                payload,
            }),
        },
    };
}

function holderWith(stacks)
{
    return {
        id: 'holder',
        statuses: {
            [POOLED_STATUS_ID]: {
                stacks,
            },
        },
    };
}

function removeStacks(ctx, target, statusId, opts)
{
    const instance = target.statuses[statusId];
    const remaining = opts.amount === undefined
        ? 0
        : instance.stacks - opts.amount;
    if (remaining > 0)
    {
        instance.stacks = remaining;
        return;
    }
    delete target.statuses[statusId];
}

const ACCESS = Object.freeze({
    stacksOf: getStacks,
    removeRaw: removeStacks,
});

test('only the shipped Ward keeps a pool, and the variant adds one by data alone', () =>
{
    const catalog = variantCatalog();
    const { ctx } = coreFight();
    assert.equal(StackPoolPart(POOLED_STATUS_ID), null);
    assert.equal(StackPoolPart(POOLED_STATUS_ID, catalog).field, POOL_FIELD);
    assert.equal(StackPoolActive(ctx, POOLED_STATUS_ID), false);
    assert.equal(StackPoolActive(ctx, POOLED_STATUS_ID, catalog), true);
});

test('a pooled status gains pool points for each new stack', () =>
{
    const catalog = variantCatalog();
    const { ctx, events } = coreFight();
    const holder = holderWith(GAINED_STACKS);
    GainStackPool(ctx, holder, POOLED_STATUS_ID, {
        stacksBefore: 0,
        stacksAfter: GAINED_STACKS,
        pointsBefore: 0,
    }, catalog);
    assert.equal(holder[POOL_FIELD], GAINED_STACKS * PER_STACK);
    const points = StackPoolPointsOf(ctx, holder, POOLED_STATUS_ID, catalog);
    assert.equal(points, GAINED_STACKS * PER_STACK);
    assert.deepEqual(events, [
        {
            type: POOL_EVENT,
            payload: {
                targetId: 'holder',
                value: GAINED_STACKS * PER_STACK,
                delta: GAINED_STACKS * PER_STACK,
                stacks: GAINED_STACKS,
                source: 'status',
            },
        },
    ]);
});

test('a pooled status loses pool points by stacks and then all of them', () =>
{
    const catalog = variantCatalog();
    const { ctx, events } = coreFight();
    const holder = holderWith(GAINED_STACKS);
    holder[POOL_FIELD] = GAINED_STACKS * PER_STACK;
    const lossOpts = {
        amount: LOST_STACKS,
        reason: CONSUMED_REASON,
    };
    LoseStackPool(ctx, holder, POOLED_STATUS_ID, lossOpts, ACCESS, catalog);
    const left = (GAINED_STACKS - LOST_STACKS) * PER_STACK;
    assert.equal(holder[POOL_FIELD], left);
    assert.equal(getStacks(holder, POOLED_STATUS_ID), GAINED_STACKS - LOST_STACKS);
    LoseStackPool(ctx, holder, POOLED_STATUS_ID, {}, ACCESS, catalog);
    assert.equal(POOL_FIELD in holder, false);
    assert.equal(getStacks(holder, POOLED_STATUS_ID), 0);
    assert.deepEqual(events.map(entry => entry.payload.delta), [
        -LOST_STACKS * PER_STACK,
        -left,
    ]);
    assert.deepEqual(events.map(entry => entry.payload.source), [
        CONSUMED_REASON,
        'removed',
    ]);
});
