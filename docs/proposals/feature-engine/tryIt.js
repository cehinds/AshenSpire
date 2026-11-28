// Studio's "Try it" panel: plays a scenario from tryItScenarios.json and lists what changed each step.
import { Entity } from './entity.js';
import { FillText } from './textFill.js';

const CHANGE_JOINER = ', ';
const ARROW = ' -> ';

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

function changes(before, after, text)
{
    const lines = Object.keys(after)
        .filter((key) => before[key] !== after[key])
        .map((key) => `${key} ${before[key]}${ARROW}${after[key]}`);
    return lines.length
        ? lines.join(CHANGE_JOINER)
        : text.noChange;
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

/** One line per scenario step, e.g. "Hit for 18: ward.stacks 2 -> 0, health.current 40 -> 35". */
export function TryIt(registry, scenario, text)
{
    const entity = new Entity(registry, structuredClone(scenario.start));
    return scenario.steps.map((step) =>
    {
        const before = flatten(entity);
        playStep(entity, step);
        return FillText(text.tryItLine, {
            step: step.label,
            changes: changes(before, flatten(entity), text),
        });
    });
}
