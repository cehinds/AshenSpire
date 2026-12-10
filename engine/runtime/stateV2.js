// Runtime state v2: entities with module-declared components (engine/runtime/SPEC.md section 1).
import config from './stateConfig.json' with { type: 'json' };
import schema from '../contracts/runtime-state.schema.json' with { type: 'json' };
import { validateGameSchema } from '../kernel/gameConfig.js';

const RNG = config.rng;
const [
    FIRST_SHIFT,
    SECOND_SHIFT,
    THIRD_SHIFT,
] = RNG.shifts;

function withoutNotes(record)
{
    return Object.fromEntries(
        Object.entries(record).filter(([key]) =>
        {
            return !key.startsWith(config.notePrefix);
        }),
    );
}

const STATE_DEFAULTS = withoutNotes(config.defaults);
const ENTITY_DEFAULTS = withoutNotes(config.entityDefaults);

function fillDefaults(partial, defaults)
{
    const filled = { ...partial };

    Object.entries(defaults).forEach(([key, value]) =>
    {
        filled[key] ??= structuredClone(value);
    });

    return filled;
}

function fillComponents(components, componentDefaults)
{
    const filled = { ...components };

    Object.keys(components).forEach((name) =>
    {
        filled[name] = {
            ...structuredClone(componentDefaults[name] ?? {}),
            ...components[name],
        };
    });

    return filled;
}

function fillEntity(entity, componentDefaults)
{
    const filled = fillDefaults(
        entity,
        ENTITY_DEFAULTS,
    );

    filled.components = fillComponents(
        filled.components,
        componentDefaults,
    );

    return filled;
}

/**
 * Builds a full v2 entity from a partial one: missing tags and components take their defaults.
 * @param {object} entity A partial entity (not mutated).
 * @param {object} componentDefaults Component name to default data, for components it has.
 * @returns {object} The filled entity.
 */
export function CreateEntityV2(entity, componentDefaults = {})
{
    return fillEntity(entity, componentDefaults);
}

/**
 * Builds a full v2 state from a partial one; missing fields take their defaults.
 * @param {object} partial A partial v2 state (not mutated).
 * @param {object} componentDefaults Component name to default data, for components an entity has.
 * @returns {object} The filled state.
 */
export function CreateStateV2(partial = {}, componentDefaults = {})
{
    const state = fillDefaults(
        partial,
        STATE_DEFAULTS,
    );
    const entities = Object.entries(state.entities).map(([id, entity]) =>
    {
        return [id, fillEntity(entity, componentDefaults)];
    });

    state.version = config.version;
    state.entities = Object.fromEntries(entities);

    return state;
}

/**
 * Throws when a state does not match engine/contracts/runtime-state.schema.json.
 * @param {object} state The v2 state.
 * @returns {object} The same state.
 */
export function ValidateStateV2(state)
{
    try
    {
        validateGameSchema(
            state,
            schema,
        );
    }
    catch (error)
    {
        throw new Error(StateMessage(
            config.message.invalidState,
            error.message,
        ));
    }

    return state;
}

/**
 * Says whether a runtime environment checks every v2 state against the schema.
 * @param {string|null|undefined} environment A switch environment; null or undefined when unnamed.
 * @returns {boolean} True when states are checked.
 */
export function ChecksState(environment)
{
    if (environment == null || config.validation.checked.includes(environment))
    {
        return true;
    }

    if (config.validation.skipped.includes(environment))
    {
        return false;
    }

    const known = [
        ...config.validation.checked,
        ...config.validation.skipped,
    ];

    throw new Error(StateMessage(
        config.message.unknownEnvironment,
        environment,
        known.join(config.listSeparator),
    ));
}

/**
 * Takes the next seeded draw in [0, 1); the seed stays and the cursor advances.
 * @param {object} state A v2 state (not mutated).
 * @returns {{value: number, state: object}} The draw and the state after it.
 */
export function DrawRandom(state)
{
    const cursor = state.rng.cursor + 1;
    let mixed = (state.rng.seed + Math.imul(cursor, RNG.increment)) >>> 0;

    mixed = Math.imul(mixed ^ (mixed >>> FIRST_SHIFT), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> SECOND_SHIFT), mixed | RNG.multiplier);

    const value = ((mixed ^ (mixed >>> THIRD_SHIFT)) >>> 0) / RNG.uint32Range;

    return {
        value,
        state: {
            ...state,
            rng: {
                ...state.rng,
                cursor,
            },
        },
    };
}

/**
 * Fills a template from stateConfig.json messages.
 * @param {string} template The message with {value} and {expected} tokens.
 * @param {*} value The value for {value}.
 * @param {string} expected The text for {expected}.
 * @returns {string} The message.
 */
export function StateMessage(
    template,
    value,
    expected = '',
)
{
    return template
        .replaceAll(
            config.messageTokens.value,
            String(value),
        )
        .replaceAll(
            config.messageTokens.expected,
            expected,
        );
}
