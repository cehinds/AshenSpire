// Loads a command registry of any known format as ashen.commands@2; v1 entries are upgraded.
import config from './commandsConfig.json' with { type: 'json' };
import schemaV1 from '../contracts/commands.schema.json' with { type: 'json' };
import schemaV2 from '../contracts/commands.v2.schema.json' with { type: 'json' };
import { CommandMessage } from './schemaCheck.js';
import { validateGameSchema } from '../kernel/gameConfig.js';

const UPGRADE = config.upgrade;
const SCHEMAS = {
    [config.formats.v1]: schemaV1,
    [config.formats.v2]: schemaV2,
};

function upgradeEntry(entry)
{
    return {
        ...structuredClone(UPGRADE.defaults),
        scope: UPGRADE.scopeByKind[entry.kind],
        handler: entry.handler,
        description: entry.description,
    };
}

/**
 * Turns an ashen.commands@1 registry into ashen.commands@2 without changing the input.
 * @param {object} registry A v1 registry.
 * @returns {object} The same commands as a v2 registry.
 */
export function UpgradeV1(registry)
{
    const commands = Object.entries(registry.commands).map(([commandId, entry]) =>
    {
        return [
            commandId,
            upgradeEntry(entry),
        ];
    });

    return {
        format: config.formats.v2,
        commands: Object.fromEntries(commands),
    };
}

/**
 * Checks a registry against its format's schema and returns it as v2.
 * @param {object} registry An ashen.commands@1 or @2 registry.
 * @returns {object} A v2 registry; a v2 input comes back as a copy.
 */
export function LoadCommandRegistry(registry)
{
    const schema = SCHEMAS[registry?.format];

    if (!schema)
    {
        throw new Error(CommandMessage(
            config.messages.unknownFormat,
            { [config.tokens.format]: registry?.format },
        ));
    }

    validateGameSchema(
        registry,
        schema,
    );

    return registry.format === config.formats.v1
        ? UpgradeV1(registry)
        : structuredClone(registry);
}
