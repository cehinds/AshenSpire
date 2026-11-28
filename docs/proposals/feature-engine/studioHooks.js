// What Score Studio calls. Every form row and dropdown option comes from the registry's JSON.
const PARAM_INPUTS = Object.freeze({
    number: 'numberOrToken',
    modelField: 'select',
    featureId: 'select',
});

function paramOptions(paramType, definition, catalog)
{
    if (paramType === 'modelField')
    {
        return Object.keys(definition.model);
    }
    if (paramType === 'featureId')
    {
        return catalog.features;
    }
    return Object.keys(definition.values).map((key) => `{values.${key}}`);
}

function stepRow(step, definition, catalog)
{
    const method = catalog.methods[step.method];
    const params = Object.entries(method.params).map(([param, paramType]) => ({
        param,
        input: PARAM_INPUTS[paramType],
        value: step[param],
        options: paramOptions(paramType, definition, catalog),
    }));
    return {
        method: step.method,
        methodOptions: Object.keys(catalog.methods),
        params,
    };
}

/** The form for one feature: switch, text, values, then each rule as dropdowns. */
export function FeatureForm(registry, id)
{
    const definition = registry.definitions[id];
    const catalog = registry.StudioCatalog();
    return {
        id,
        enabled: registry.IsOn(id),
        requires: definition.requires,
        requiresOptions: catalog.features.filter((featureId) => featureId !== id),
        text: definition.text,
        tooltipPreview: registry.features[id].Describe(),
        values: definition.values,
        rules: definition.rules.map((rule) => ({
            on: rule.on,
            eventOptions: catalog.events,
            steps: rule.do.map((step) => stepRow(step, definition, catalog)),
        })),
    };
}

/** The JSON Studio writes for New: only the id and the template; everything else is inherited. */
export function NewFeatureJson(id, templateId)
{
    return {
        id,
        extends: templateId,
    };
}

/** Removal is refused while another feature requires this one; the reply names them. */
export function RemoveFeatureCheck(registry, id)
{
    const users = registry.UsersOf(id);
    return {
        allowed: users.length === 0,
        users,
    };
}
