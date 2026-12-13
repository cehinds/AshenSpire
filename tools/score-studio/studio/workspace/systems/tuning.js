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
        throw new Error(words.outOfRange);
    }
    return value;
}

RegisterProviders(TuningProviders, {
    expression: {
        set: (base, value) => value,
        add: (base, value) => base + value,
        multiply: (base, value) => base * value,
    },
    arithmetic: { nearest: Math.round, down: Math.floor, up: Math.ceil },
    resources: { reject, clamp: (value, max) => Math.min(max, Math.max(0, value)) },
    validation: {
        warn: () => true,
        block: change => change >= 0,
    },
});

export function TuneCard(request, adapter, registry = TuningProviders)
{
    const { profile, key, operand, method } = request;
    const resource = config.resources.find(item => item.value === key);
    const field = inspector.basics.fields.find(spec => spec.id === resource?.field);
    const card = structuredClone(request.card);
    const shown = adapter.costs(card);
    const initial = shown[key];
    if (!field || !Number.isFinite(operand) || !Number.isFinite(initial))
    {
        throw new Error(words.precision);
    }
    const evaluate = registry.resolve(config.slots.expression, method);
    const round = registry.resolve(config.slots.arithmetic, profile.arithmetic);
    const limit = registry.resolve(config.slots.resources, profile.resources);
    const allow = registry.resolve(config.slots.validation, profile.validation);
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
    const allowed = next !== initial && allow(change);
    if (typeof allowed !== typeof true)
    {
        throw new Error(words.invalidCard);
    }
    return {
        card,
        shown,
        initial,
        next,
        before,
        after,
        change,
        clamped: next !== calculated,
        allowed,
    };
}
