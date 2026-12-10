// Presents v2 state under the host's v1 field names (createRuntime stateAliases and rootAliases),
// so ops and formulas written against v1 fields read and write module components instead.
import config from './stateConfig.json' with { type: 'json' };
import { ReadPath, WritePath } from './statePaths.js';

function withoutNotes(record)
{
    return Object.entries(record).filter(([key]) =>
    {
        return !key.startsWith(config.notePrefix);
    });
}

const ENTITY_FIELDS = withoutNotes(config.entityDefaults);

function aliasDefault(componentDefaults, path)
{
    const [
        ,
        name,
        ...fields
    ] = path.split(config.pathSeparator);

    return ReadPath(componentDefaults[name], fields);
}

function aliasList(aliasTable, componentDefaults)
{
    return withoutNotes(aliasTable).map(([field, path]) =>
    {
        return {
            field,
            path,
            fallback: aliasDefault(componentDefaults, path),
        };
    });
}

function isObjectValue(value)
{
    return value !== null && typeof value === config.typeName.object;
}

function isRecord(value)
{
    return isObjectValue(value) && !Array.isArray(value);
}

// A stored record fills the members it lacks from its default, as v1 fills a missing pile.
function readStored(alias, holder)
{
    const stored = ReadPath(holder.get(), alias.path);

    if (stored === undefined)
    {
        return alias.fallback;
    }

    return isRecord(stored) && isRecord(alias.fallback)
        ? {
            ...alias.fallback,
            ...stored,
        }
        : stored;
}

function writeStored(
    alias,
    holder,
    value,
)
{
    holder.set(WritePath(
        holder.get(),
        alias.path,
        value,
    ));
}

// An op may hold an object field (a pile) while it edits it again, so each view copies it once.
function ownedValue(
    alias,
    holder,
    owned,
)
{
    if (!Object.hasOwn(owned, alias.field))
    {
        owned[alias.field] = structuredClone(readStored(alias, holder));
        writeStored(
            alias,
            holder,
            owned[alias.field],
        );
    }

    return owned[alias.field];
}

function writableField(
    alias,
    holder,
)
{
    const owned = {};

    return {
        enumerable: true,
        get: () =>
        {
            const value = readStored(alias, holder);

            return isObjectValue(value)
                ? ownedValue(
                    alias,
                    holder,
                    owned,
                )
                : value;
        },
        set: (value) =>
        {
            delete owned[alias.field];
            writeStored(
                alias,
                holder,
                value,
            );
        },
    };
}

function readableField(alias, holder)
{
    return {
        enumerable: true,
        get: () =>
        {
            return readStored(alias, holder);
        },
    };
}

function buildView(
    aliases,
    holder,
    define,
)
{
    const view = {};

    aliases.forEach((alias) =>
    {
        Object.defineProperty(
            view,
            alias.field,
            define(alias, holder),
        );
    });

    return view;
}

function entityHolder(entity)
{
    return {
        get: () =>
        {
            return entity;
        },
        set: (next) =>
        {
            Object.assign(entity, next);
        },
    };
}

function entityViews(
    state,
    aliases,
    define,
)
{
    const views = Object.entries(state.entities).map(([key, entity]) =>
    {
        const view = buildView(
            aliases.entity,
            entityHolder(entity),
            define,
        );

        // A field the host maps nowhere fails loudly instead of landing on the view.
        return [key, Object.preventExtensions(view)];
    });

    return Object.fromEntries(views);
}

/**
 * Builds the alias lists the views read, from the host's tables and the module defaults.
 * @param {object} options createRuntime options: stateAliases, rootAliases, componentDefaults.
 * @returns {{entity: object[], root: object[]}} Entity and state-level aliases.
 */
export function FieldAliases(options)
{
    const componentDefaults = options.componentDefaults ?? {};
    const passThrough = ENTITY_FIELDS.map(([field, fallback]) =>
    {
        return {
            field,
            path: field,
            fallback,
        };
    });

    return {
        entity: passThrough.concat(aliasList(options.stateAliases ?? {}, componentDefaults)),
        root: aliasList(options.rootAliases ?? {}, componentDefaults),
    };
}

/**
 * Read-only v1-named views of every entity, for formulas and conditions; reads never write.
 * @param {object} state A v2 state.
 * @param {{entity: object[]}} aliases From FieldAliases.
 * @returns {object} Entity key to view.
 */
export function EntityViews(state, aliases)
{
    return entityViews(
        state,
        aliases,
        readableField,
    );
}

/**
 * A v1-shaped working state for one op: entity fields and root fields write into the run's state.
 * @param {{state: object}} run The running call; its state is replaced as root fields change.
 * @param {{entity: object[], root: object[]}} aliases From FieldAliases.
 * @returns {object} The view: entities plus each root alias.
 */
export function OpState(run, aliases)
{
    const rootHolder = {
        get: () =>
        {
            return run.state;
        },
        set: (next) =>
        {
            run.state = next;
        },
    };
    const view = buildView(
        aliases.root,
        rootHolder,
        writableField,
    );

    view.entities = entityViews(
        run.state,
        aliases,
        writableField,
    );

    return Object.preventExtensions(view);
}
