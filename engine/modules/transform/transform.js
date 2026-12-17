// The transform module: ops and queries over the transform and body components (guide.md).
import config from './transformConfig.json' with { type: 'json' };
import manifest from './module.json' with { type: 'json' };
import { EntityBox, ReadComponent, WriteComponent } from './transformEntities.js';

function pickGiven(params, fields)
{
    return Object.fromEntries(
        fields
            .filter((field) =>
            {
                return params[field] !== undefined;
            })
            .map((field) =>
            {
                return [field, params[field]];
            }),
    );
}

function fieldsOp(opFields)
{
    return (state, params) =>
    {
        const current = ReadComponent(
            state,
            params.entity,
            opFields.component,
        );

        return WriteComponent(
            state,
            params.entity,
            opFields.component,
            {
                ...current,
                ...pickGiven(params, opFields.fields),
            },
        );
    };
}

const TRANSFORM_QUERIES = {
    box: (state, params) =>
    {
        return EntityBox(state, params.entity);
    },
};

function namedTable(names, implementationOf)
{
    return Object.freeze(Object.fromEntries(
        Object.entries(names).map(([key, name]) =>
        {
            return [name, implementationOf(key)];
        }),
    ));
}

/**
 * @interface TransformModuleInterface
 * Id: the module id from module.json. Requires: module ids it needs (none).
 * Install: (state) => state unchanged; the components need no global.
 * Commands: op name to (state, params) => new state, over one entity's components.
 * Queries: query name to (state, params) => value.
 */

/**
 * The transform module (engine/modules/transform/guide.md).
 * @type {TransformModuleInterface}
 */
export const TransformModule = {
    Id: manifest.id,
    Requires: [],
    Install: (state) =>
    {
        return state;
    },
    Commands: namedTable(config.opNames, (key) =>
    {
        return fieldsOp(config.opFields[key]);
    }),
    Queries: namedTable(config.queryNames, (key) =>
    {
        return TRANSFORM_QUERIES[key];
    }),
};
