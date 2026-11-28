// Builds a feature's state from the "model" block of its JSON, code-first style: no model class per feature.

const INTEGER_TYPE = 'integer';

function clampToSchema(value, fieldSchema)
{
    const rounded = fieldSchema.type === INTEGER_TYPE
        ? Math.round(value)
        : value;
    const minimum = fieldSchema.min ?? -Infinity;
    return Math.max(minimum, rounded);
}

/** A fresh state object holding every field's default. */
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

/** Re-applies type and min after a change, so no method can leave a field out of range. */
export function NormaliseModel(model, schema)
{
    for (const [field, fieldSchema] of Object.entries(schema))
    {
        model[field] = clampToSchema(model[field], fieldSchema);
    }
    return model;
}
