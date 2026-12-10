// Builds the op catalog a runtime runs from the legacy ops.json and the ops its modules declare.
// Pure: the host reads the files; the runtime.ops.<module> switches pick each module's source.
import config from './opCatalog.json' with { type: 'json' };

function fillMessage(template, values)
{
    return Object.entries(values).reduce(
        (text, [token, value]) =>
        {
            return text.replaceAll(
                token,
                value,
            );
        },
        template,
    );
}

function fail(template, values)
{
    throw new Error(fillMessage(
        template,
        {
            [config.tokens.op]: values.op,
            [config.tokens.module]: values.module,
            [config.tokens.owner]: values.owner,
        },
    ));
}

// A module is declared when the profile lists it and does not switch it off.
function isDeclared(modules, moduleId)
{
    if (modules === undefined)
    {
        return true;
    }

    return Object.hasOwn(modules, moduleId)
        && modules[moduleId] !== config.offValue;
}

function readsModule(switches, moduleId)
{
    return switches[config.switchPrefix + moduleId] === config.paths.module;
}

function ownerOf(owners, op)
{
    if (!Object.hasOwn(owners, op))
    {
        fail(
            config.message.noOwner,
            { op },
        );
    }

    return owners[op];
}

function moduleDefinition(
    moduleOps,
    module,
    op,
)
{
    const declared = moduleOps[module]?.ops;
    if (declared === undefined)
    {
        fail(
            config.message.noOpsFile,
            { module },
        );
    }
    if (!Object.hasOwn(declared, op))
    {
        fail(
            config.message.missingOp,
            {
                op,
                module,
            },
        );
    }

    return declared[op];
}

// Ops a module declares that opOwners.json gives to another module are refused.
function checkForeignOps(owners, moduleOps)
{
    for (const [module, file] of Object.entries(moduleOps))
    {
        for (const op of Object.keys(file.ops ?? {}))
        {
            const owner = owners[op];
            if (owner !== undefined && owner !== module)
            {
                fail(
                    config.message.foreignOp,
                    {
                        op,
                        module,
                        owner,
                    },
                );
            }
        }
    }
}

function legacyEntries(context)
{
    const {
        legacy,
        owners,
        moduleOps,
        switches,
        modules,
    } = context;

    return Object.entries(legacy.ops).flatMap(([op, definition]) =>
    {
        const module = ownerOf(
            owners,
            op,
        );
        if (!readsModule(switches, module))
        {
            return [[op, definition]];
        }
        if (!isDeclared(modules, module))
        {
            return [];
        }

        const declared = moduleDefinition(
            moduleOps,
            module,
            op,
        );

        return [[op, declared]];
    });
}

// Records one module's ops that ops.json does not list; a second module naming one is refused.
function addModuleOps(
    added,
    known,
    module,
    file,
)
{
    for (const [op, definition] of Object.entries(file.ops ?? {}))
    {
        if (known.has(op))
        {
            continue;
        }
        if (added.has(op))
        {
            fail(
                config.message.duplicateOp,
                {
                    op,
                    module,
                    owner: added.get(op).module,
                },
            );
        }
        added.set(op, { module, definition });
    }
}

// Ops a module adds beyond ops.json, in module order, when that module reads its own file.
function newEntries(context, known)
{
    const {
        moduleOps,
        switches,
        modules,
    } = context;
    const added = new Map();

    for (const [module, file] of Object.entries(moduleOps))
    {
        if (readsModule(switches, module) && isDeclared(modules, module))
        {
            addModuleOps(
                added,
                known,
                module,
                file,
            );
        }
    }

    return [...added].map(([op, entry]) =>
    {
        return [op, entry.definition];
    });
}

/**
 * Builds the op catalog from ops.json and the module ops files under the runtime.ops switches.
 * @param {object} context legacy (ops.json), owners (op to module), moduleOps (module id to its
 *     ops file), switches (game switch values) and modules (the profile's modules; undefined
 *     declares every module).
 * @returns {object} The catalog in the ops.json shape; ops.json itself when no module reads
 *     its own.
 */
export function BuildOpCatalog(context)
{
    const {
        legacy,
        owners,
        moduleOps,
    } = context;
    checkForeignOps(
        owners,
        moduleOps,
    );

    const fromLegacy = legacyEntries(context);
    const modulesWithOps = new Set([
        ...Object.values(owners),
        ...Object.keys(moduleOps),
    ]);
    const usesModules = [...modulesWithOps].some((module) =>
    {
        return readsModule(context.switches, module);
    });
    if (!usesModules)
    {
        return legacy;
    }

    const known = new Set(Object.keys(legacy.ops));
    const ops = Object.fromEntries([
        ...fromLegacy,
        ...newEntries(context, known),
    ]);

    return {
        ...legacy,
        ops,
    };
}

/**
 * Names the module that owns each op and the switch that picks its source.
 * @param {object} owners Op name to owning module id (opOwners.json owners).
 * @returns {object[]} Entries of op, module and switch key, in owners order.
 */
export function OpSwitches(owners)
{
    return Object.entries(owners).map(([op, module]) =>
    {
        return {
            op,
            module,
            key: config.switchPrefix + module,
        };
    });
}

/** The files a host reads: the runtime's catalog and owners, and each module's manifest key. */
export const OpFiles = Object.freeze({
    legacy: config.files.legacy,
    owners: config.files.owners,
    manifest: config.manifestFile,
    key: config.manifestKey,
});
