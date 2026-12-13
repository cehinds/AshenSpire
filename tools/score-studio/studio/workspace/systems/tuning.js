// Providers operate on an explicit snapshot. The caller supplies the game's
// price and scoring adapters. Neither preview nor a rejected edit mutates a card.
import config from './systems.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioProviders, RegisterProviders } from './registry.js';

const { words } = config;
export const TuningProviders = StudioProviders;

function reject(value, max)
{
    if (value < 0 || value > max)
    {
        throw new RangeError(words.outOfRange);
    }
    return value;
}

RegisterProviders(TuningProviders, {
    expression: {
        set: (base, value) => value,
        add: (base, value) => base + value,
        multiply: (base, value) => base * value,
        percent: (base, value) => base + base * value / config.operand.percentBase,
    },
    arithmetic: { nearest: Math.round, down: Math.floor, up: Math.ceil },
    resources: { reject, clamp: (value, max) => Math.min(max, Math.max(0, value)) },
    validation: {
        warn: () => true,
        block: change => change >= 0,
        tolerance: (change, allowance) => change >= -allowance,
    },
});

function cost({ profile, key, method, operand }, initial, registry)
{
    const resource = config.resources.find(item => item.value === key);
    const field = inspector.basics.fields.find(spec => spec.id === resource?.field);
    if (!field || !Number.isFinite(operand) || !Number.isFinite(initial))
    {
        throw new Error(words.precision);
    }
    const evaluate = registry.resolve(config.slots.expression, method);
    const round = registry.resolve(config.slots.arithmetic, profile.arithmetic);
    const limit = registry.resolve(config.slots.resources, profile.resources);
    const evaluated = evaluate(initial, operand);
    if (!Number.isFinite(evaluated))
    {
        throw new Error(words.precision);
    }
    const calculated = round(evaluated);
    if (!Number.isFinite(calculated))
    {
        throw new Error(words.precision);
    }
    const next = limit(calculated, field.max);
    if (!Number.isSafeInteger(next) || next < 0 || next > field.max)
    {
        throw new Error(words.outOfRange);
    }
    return { next, clamped: next !== calculated };
}

function approved(profile, change, registry)
{
    const allow = registry.resolve(config.slots.validation, profile.validation);
    const result = allow(change, profile.allowance);
    if (typeof result !== typeof true)
    {
        throw new Error(words.invalidApproval);
    }
    return result;
}

/** Run the same providers as Card tuning, independently of the current card and score. */
export function SampleTuning(profile)
{
    const request = {
        profile,
        key: profile.resource,
        method: profile.expression,
        operand: profile.adjustment,
    };
    const allowed = approved(profile, config.sample.change, TuningProviders);
    try
    {
        const { next } = cost(request, config.sample.cost, TuningProviders);
        return { next, allowed };
    }
    catch (error)
    {
        // The built-in reject policy can legitimately decline this particular example.
        if (error instanceof RangeError && error.message === words.outOfRange)
        {
            return { next: words.denied, allowed };
        }
        throw error;
    }
}

/** Evaluate before writing to a private card copy. Only the caller can commit it. */
export function TuneCard(request, adapter, registry = TuningProviders)
{
    const { profile, key } = request;
    const card = structuredClone(request.card);
    const shown = adapter.costs(card);
    const initial = shown[key];
    const { next, clamped } = cost(request, initial, registry);
    const before = adapter.score(card);
    if (next !== initial)
    {
        adapter.write(card, key, next, shown);
    }
    const after = adapter.score(card);
    const change = after.cp - before.cp;
    if (![before.cp, after.cp, before.raw, after.raw, change].every(Number.isFinite))
    {
        throw new Error(words.invalidCard);
    }
    const allowed = next !== initial && approved(profile, change, registry);
    return {
        card,
        shown,
        initial,
        next,
        before,
        after,
        change,
        clamped,
        allowed,
    };
}
