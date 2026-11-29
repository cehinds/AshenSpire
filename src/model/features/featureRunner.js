// The feature runner: each step of a feature's rules becomes the generic engine field its method
// names in methods.json (a status hook for the ops interpreter, or a field such as decay).
import { FillTokens } from './featureTokens.js';

const NOTE_KEY = '$note';
const HOOKS_FIELD = 'hooks';
const STEP_TOKENS = Object.freeze({
    whole: /^\{([\w.]+)\}$/,
    any: /\{([\w.]+)\}/g,
});

function runnerSettings(catalog)
{
    return catalog.parent?.runner ?? {};
}

function compilesOf(catalog, step)
{
    return catalog.methods?.methods?.[step.method]?.compiles ?? null;
}

function withoutNote(entries)
{
    return Object.entries(entries ?? {}).filter(([key]) => key !== NOTE_KEY);
}

// The scope a method template fills from: the feature's status id and the step's own settings.
function stepScope(feature, step)
{
    return {
        statusId: feature.statusId,
        ...step,
    };
}

function compileHook(
    feature,
    rule,
    catalog,
)
{
    const effects = (rule.do ?? [])
        .map(step => ({
            step,
            compiles: compilesOf(catalog, step),
        }))
        .filter(({ compiles }) => compiles?.hook)
        .map(({ step, compiles }) =>
            FillTokens(
                compiles.hook,
                stepScope(feature, step),
                STEP_TOKENS,
            )
        );
    if (!effects.length)
    {
        return null;
    }
    return {
        on: rule.on,
        do: effects,
    };
}

function compileFields(feature, catalog)
{
    const fields = Object.fromEntries(withoutNote(runnerSettings(catalog).fieldDefaults));
    for (const rule of feature.rules ?? [])
    {
        for (const step of rule.do ?? [])
        {
            const compiles = compilesOf(catalog, step);
            if (compiles?.field)
            {
                fields[compiles.field] = FillTokens(
                    compiles.value,
                    stepScope(feature, step),
                    STEP_TOKENS,
                );
            }
        }
    }
    return fields;
}

// Every field the runner writes, so a runner part keeps none of its hand-written copies.
function ownedFields(catalog)
{
    const methods = Object.values(catalog.methods?.methods ?? {});
    const fields = methods
        .map(method => method.compiles?.field)
        .filter(Boolean);
    const defaults = withoutNote(runnerSettings(catalog).fieldDefaults).map(([key]) => key);
    return new Set([
        HOOKS_FIELD,
        ...fields,
        ...defaults,
    ]);
}

// The fields a feature on the runner still writes by hand in its runner part: each one is a
// mistake, since its rules write it.
export function HandWrittenRunnerFields(feature, catalog)
{
    const part = feature.parts?.[runnerSettings(catalog).part];
    if (!part || !RunsOnRunner(feature, catalog))
    {
        return [];
    }
    const owned = ownedFields(catalog);
    return Object.keys(part).filter(key => owned.has(key));
}

// True when feature `feature`'s family runs on the runner (features.json runner.families).
export function RunsOnRunner(feature, catalog)
{
    return runnerSettings(catalog).families?.[feature.family] === true;
}

// The engine fields feature `feature`'s rules compile to: hooks plus each method's field.
export function CompileRuleFields(feature, catalog)
{
    const hooks = (feature.rules ?? [])
        .map(rule =>
            compileHook(
                feature,
                rule,
                catalog,
            )
        )
        .filter(Boolean);
    const fields = compileFields(feature, catalog);
    return hooks.length
        ? {
            ...fields,
            [HOOKS_FIELD]: hooks,
        }
        : fields;
}

// Part `partName` of `feature` with the runner's fields in place of its hand-written ones, or the
// part unchanged when its family is not on the runner.
export function RunnerPart(
    feature,
    partName,
    part,
    catalog,
)
{
    const runnerPartName = runnerSettings(catalog).part;
    if (partName !== runnerPartName || !RunsOnRunner(feature, catalog))
    {
        return part;
    }
    const owned = ownedFields(catalog);
    const kept = Object.entries(part).filter(([key]) => !owned.has(key));
    return {
        ...Object.fromEntries(kept),
        ...CompileRuleFields(feature, catalog),
    };
}
