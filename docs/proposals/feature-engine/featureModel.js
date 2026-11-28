// Builds a feature's state from the "model" block of its JSON; there is no model class per feature.

const INTEGER_TYPE = 'integer';

function clampToSchema(value, fieldSchema)
{
    const rounded = fieldSchema.type === INTEGER_TYPE
        ? Math.round(value)
        : value;
    const minimum = fieldSchema.min ?? -Infinity;
    return Math.max(minimum, rounded);
}

export function CreateModel(schema, overrides = {})
{
    const model = {};
    for (const [field, fieldSchema] of Object.entries(schema))
    {
        const start = overrides[field] ?? fieldSchema.default;
        model[field] = clampToSchema(start, fieldSchema);
    }
    return model;
}

export function NormaliseModel(model, schema)
{
    for (const [field, fieldSchema] of Object.entries(schema))
    {
        model[field] = clampToSchema(model[field], fieldSchema);
    }
    return model;
}
