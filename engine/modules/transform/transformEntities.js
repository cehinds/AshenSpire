// Entity component reads and writes shared by the transform and physics-lite modules.
import config from './transformConfig.json' with { type: 'json' };
import { ReadPath, WritePath } from '../../runtime/statePaths.js';

const PATH = config.componentsPath;
const NAMES = config.componentNames;
const MESSAGES = config.messages;

function componentKeys(entityId, componentName)
{
    return [
        PATH.root,
        entityId,
        PATH.components,
        componentName,
    ];
}

/**
 * The error text of a transformConfig.json message with its tokens filled.
 * @param {string} template A transformConfig.json messages entry.
 * @param {object} values Token key (transformConfig.json tokens) to value.
 * @returns {Error} The error to throw.
 */
export function TransformError(template, values)
{
    const text = Object.entries(values).reduce((filled, [tokenKey, value]) =>
    {
        return filled.replaceAll(config.tokens[tokenKey], String(value));
    }, template);

    return new Error(text);
}

/**
 * One component of one entity; an unknown entity or a missing component is an error.
 * @param {object} state Runtime state v2.
 * @param {string} entityId Entity id.
 * @param {string} componentName Component name.
 * @returns {object} The component data.
 */
export function ReadComponent(
    state,
    entityId,
    componentName,
)
{
    const entity = ReadPath(state, [PATH.root, entityId]);

    if (entity === undefined)
    {
        throw TransformError(MESSAGES.unknownEntity, {
            entity: entityId,
        });
    }

    const component = entity[PATH.components]?.[componentName];

    if (component === undefined)
    {
        throw TransformError(MESSAGES.missingComponent, {
            entity: entityId,
            component: componentName,
        });
    }

    return component;
}

/**
 * A copy of state with one entity component replaced.
 * @param {object} state Runtime state v2 (not mutated).
 * @param {string} entityId Entity id.
 * @param {string} componentName Component name.
 * @param {object} value New component data.
 * @returns {object} New state.
 */
export function WriteComponent(
    state,
    entityId,
    componentName,
    value,
)
{
    return WritePath(
        state,
        componentKeys(entityId, componentName),
        value,
    );
}

/**
 * The ids of the entities that hold every named component, in state order.
 * @param {object} state Runtime state v2.
 * @param {string[]} componentNames Component names.
 * @returns {string[]} Entity ids.
 */
export function EntitiesWith(state, componentNames)
{
    const entities = ReadPath(state, [PATH.root]) ?? {};

    return Object.keys(entities).filter((entityId) =>
    {
        const components = entities[entityId][PATH.components] ?? {};

        return componentNames.every((name) =>
        {
            return components[name] !== undefined;
        });
    });
}

/**
 * The axis-aligned box an entity takes: its transform corner and its body size.
 * @param {object} state Runtime state v2.
 * @param {string} entityId Entity id.
 * @returns {{ x: number, y: number, width: number, height: number }} The box in world units.
 */
export function EntityBox(state, entityId)
{
    const transform = ReadComponent(
        state,
        entityId,
        NAMES.transform,
    );
    const body = ReadComponent(
        state,
        entityId,
        NAMES.body,
    );

    return {
        x: transform.x,
        y: transform.y,
        width: body.width,
        height: body.height,
    };
}
