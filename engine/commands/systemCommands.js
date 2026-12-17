// The bus's built-in commands (systemCommands.json): list and describe commands, list module
// queries and read state, so a host, Studio or an agent can discover what it may call.
import config from './commandsConfig.json' with { type: 'json' };
import registry from './systemCommands.json' with { type: 'json' };
import schemaV2 from '../contracts/commands.v2.schema.json' with { type: 'json' };
import { ResolveRefs } from './schemaCheck.js';
import { ReadPath } from '../runtime/statePaths.js';

const SYSTEM = config.system;
const ENTRY_FIELDS = Object.keys(schemaV2.properties.commands.additionalProperties.properties);

// Host objects in state cannot be cloned; such a value is returned as it is.
function copyOf(value)
{
    try
    {
        return structuredClone(value);
    }
    catch
    {
        return value;
    }
}

function entryOf(definition)
{
    return Object.fromEntries(
        ENTRY_FIELDS
            .filter((field) =>
            {
                return Object.hasOwn(definition, field);
            })
            .map((field) =>
            {
                return [
                    field,
                    structuredClone(definition[field]),
                ];
            }),
    );
}

function summaryOf(definition)
{
    return {
        id: definition.id,
        scope: definition.scope,
        description: definition.description,
        agentSafe: definition.agentSafe,
    };
}

const IMPLEMENTATIONS = {
    listCommands: (bus) =>
    {
        return {
            result: [...bus.registry.values()].map(summaryOf),
        };
    },
    describe: (bus, params) =>
    {
        const definition = bus.registry.get(params.id);

        return {
            result: definition
                ? entryOf(definition)
                : SYSTEM.missingValue,
        };
    },
    listQueries: (bus) =>
    {
        return {
            result: structuredClone(bus.queries),
        };
    },
    getState: (
        bus,
        params,
        state,
    ) =>
    {
        return {
            result: copyOf(ReadPath(state, params.path) ?? SYSTEM.missingValue),
        };
    },
};

/**
 * The built-in commands as v2 entries, their shared schemas already resolved.
 * @returns {[string, object][]} Command id and entry pairs, in registry order.
 */
export function SystemCommandEntries()
{
    return Object.entries(registry.commands).map(([commandId, entry]) =>
    {
        return [
            commandId,
            {
                ...structuredClone(entry),
                params: ResolveRefs(entry.params, registry.defs),
                result: ResolveRefs(entry.result, registry.defs),
            },
        ];
    });
}

/**
 * The handlers the built-in commands name, each reading the bus it is made for.
 * @param {object} bus The bus whose registry, queries and state they read.
 * @returns {Record<string, Function>} Handler name to handler(params, state).
 */
export function SystemHandlers(bus)
{
    return Object.fromEntries(
        Object.entries(IMPLEMENTATIONS).map(([key, implementation]) =>
        {
            const handler = (params, state) =>
            {
                return implementation(
                    bus,
                    params,
                    state,
                );
            };

            return [
                SYSTEM.handlers[key],
                handler,
            ];
        }),
    );
}

/**
 * Lists the queries mechanic interfaces declare, for a bus's queries option.
 * @param {Record<string, object>} interfaces Mechanic id to its interface.json.
 * @returns {{ id: string, params: object, returns?: string }[]} One entry per query, in order.
 */
export function MechanicQueries(interfaces)
{
    return Object.entries(interfaces).flatMap(([mechanicId, mechanicInterface]) =>
    {
        return Object.entries(mechanicInterface.queries ?? {}).map(([name, query]) =>
        {
            const summary = {
                id: [mechanicId, name].join(SYSTEM.queryIdSeparator),
                params: structuredClone(query.params ?? {}),
            };

            return query.returns === undefined
                ? summary
                : {
                    ...summary,
                    returns: query.returns,
                };
        });
    });
}
