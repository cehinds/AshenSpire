// Studio's "Try it" panel: plays a scenario from tryItScenarios.json and lists what changed.
import { Entity } from './entity.js';
import { FillText } from './textFill.js';

function flatten(entity)
{
    const values = {};
    for (const [featureId, model] of Object.entries(entity.models))
    {
        for (const [field, value] of Object.entries(model))
        {
            values[`${featureId}.${field}`] = value;
        }
    }
    return values;
}

function changeLine(key, diff)
{
    const words = {
        key,
        before: diff.before[key],
        after: diff.after[key],
    };
    return FillText(diff.text.tryItChange, words);
}

function changes(diff)
{
    const lines = Object.keys(diff.after)
        .filter((key) => diff.before[key] !== diff.after[key])
        .map((key) => changeLine(key, diff));
    return lines.length
        ? lines.join(diff.text.tryItJoiner)
        : diff.text.noChange;
}

function playStep(entity, step)
{
    if (step.damage !== undefined)
    {
        entity.TakeDamage(step.damage);
        return;
    }
    entity.Emit(step.event);
}

export function TryIt(registry, scenario)
{
    const text = registry.text;
    const entity = new Entity(registry, structuredClone(scenario.start));
    return scenario.steps.map((step) =>
    {
        const before = flatten(entity);
        playStep(entity, step);
        const diff = {
            before,
            after: flatten(entity),
            text,
        };
        const words = {
            step: step.label,
            changes: changes(diff),
        };
        return FillText(text.tryItLine, words);
    });
}
