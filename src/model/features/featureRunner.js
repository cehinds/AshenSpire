// Each rule step becomes the hook, condition or field its method compiles to in methods.json.
import { FillTokens } from './featureTokens.js';

const NOTE_KEY = '$note';
const HOOKS_FIELD = 'hooks';
const HOOK_KIND = 'hook';
const CONDITION_KIND = 'if';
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

// Each step of `rule` whose method compiles `kind` (hook or if), filled from the step.
function compiledParts(
    feature,
    rule,
    catalog,
    kind,
)
{
    return (rule.do ?? [])
        .map(step => ({
            step,
            template: compilesOf(catalog, step)?.[kind],
        }))
        .filter(({ template }) => template)
        .map(({ step, template }) =>
            FillTokens(
                template,
                stepScope(feature, step),
                STEP_TOKENS,
            )
        );
}

// One condition stays as it is; several join under the runner's conditionAll predicate.
function joinConditions(conditions, catalog)
{
    if (conditions.length < 2)
    {
        return conditions[0];
    }
    const join = runnerSettings(catalog).conditionAll;
    return {
        p: join.p,
        [join.list]: conditions,
    };
}

function compileHook(
    feature,
    rule,
    catalog,
)
{
    const effects = compiledParts(
        feature,
        rule,
        catalog,
        HOOK_KIND,
    );
    if (!effects.length)
    {
        return null;
    }
    const conditions = compiledParts(
        feature,
        rule,
        catalog,
        CONDITION_KIND,
    );
    const hook = {
        on: rule.on,
        do: effects,
    };
    return conditions.length
        ? {
            ...hook,
            if: joinConditions(conditions, catalog),
        }
        : hook;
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

// Runner fields a feature on the runner still hand-writes in its part; its rules own them.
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

// The part with compiled fields in place of hand-written ones; unchanged when its family is off.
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

// Every part of `feature` as play sees it, with the runner part compiled.
export function RunnerParts(feature, catalog)
{
    const entries = Object.entries(feature.parts ?? {});
    return Object.fromEntries(entries.map(([name, part]) =>
    {
        return [
            name,
            RunnerPart(
                feature,
                name,
                part,
                catalog,
            ),
        ];
    }));
}
