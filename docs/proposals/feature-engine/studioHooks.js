// What Score Studio calls; every form row and dropdown option comes from the registry's JSON.
const PARAM_INPUTS = Object.freeze({
    number: 'numberOrToken',
    modelField: 'select',
    featureId: 'select',
});
const PARAM_TYPES = Object.freeze({
    modelField: 'modelField',
    featureId: 'featureId',
});

function paramOptions(paramType, form)
{
    if (paramType === PARAM_TYPES.modelField)
    {
        return Object.keys(form.definition.model);
    }
    if (paramType === PARAM_TYPES.featureId)
    {
        return form.catalog.features;
    }
    return Object.keys(form.definition.values).map((key) => `{values.${key}}`);
}

function paramRow(
    param,
    paramType,
    step,
    form,
)
{
    return {
        param,
        input: PARAM_INPUTS[paramType],
        value: step[param],
        options: paramOptions(paramType, form),
    };
}

function stepRow(step, form)
{
    const method = form.catalog.methods[step.method];
    const params = Object.entries(method.params).map(([param, paramType]) =>
    {
        return paramRow(
            param,
            paramType,
            step,
            form,
        );
    });
    return {
        method: step.method,
        methodOptions: Object.keys(form.catalog.methods),
        params,
    };
}

function ruleRow(rule, form)
{
    return {
        on: rule.on,
        eventOptions: form.catalog.events,
        steps: rule.do.map((step) => stepRow(step, form)),
    };
}

export function FeatureForm(registry, id)
{
    const form = {
        definition: registry.definitions[id],
        catalog: registry.StudioCatalog(),
    };
    const otherFeatures = form.catalog.features.filter((featureId) => featureId !== id);
    return {
        id,
        enabled: registry.IsOn(id),
        requires: form.definition.requires,
        requiresOptions: otherFeatures,
        text: form.definition.text,
        tooltipPreview: registry.features[id].Describe(),
        values: form.definition.values,
        rules: form.definition.rules.map((rule) => ruleRow(rule, form)),
    };
}

// New writes only the id and template, so every other field keeps following the template.
export function NewFeatureJson(id, templateId)
{
    return {
        id,
        extends: templateId,
    };
}

export function RemoveFeatureCheck(registry, id)
{
    const users = registry.UsersOf(id);
    return {
        allowed: users.length === 0,
        users,
    };
}
