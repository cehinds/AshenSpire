// Renders the command reference (docs/reference/COMMANDS.md): one table per scope listing every
// command in the registries, with a short summary of its params schema.
import config from './commandsDocConfig.json' with { type: 'json' };
import { ResolveRefs } from '../../engine/commands/schemaCheck.js';
import { LoadCommandRegistry } from '../../engine/commands/upgrade.js';

const PARAMS = config.params;
const TABLE = config.table;

function codeOf(text)
{
    return [
        config.code,
        text,
        config.code,
    ].join('');
}

function cellText(text)
{
    return String(text).replaceAll(config.pipe, config.escapedPipe);
}

function rowOf(cells)
{
    const inner = cells
        .map((cell) =>
        {
            return [
                TABLE.cellPad,
                cellText(cell),
                TABLE.cellPad,
            ].join('');
        })
        .join(TABLE.edge);

    return [
        TABLE.edge,
        inner,
        TABLE.edge,
    ].join('');
}

function paramName(name, required)
{
    return required.includes(name)
        ? codeOf(name)
        : codeOf(name) + PARAMS.optionalMark;
}

/**
 * Summarises a params schema in one table cell.
 * @param {object} schema A params schema without references.
 * @returns {string} The params, `none`, or `any` for an open or non-object schema.
 */
export function ParamsSummary(schema)
{
    const names = Object.keys(schema.properties ?? {});
    const closed = schema.additionalProperties === false;

    if (schema.type !== PARAMS.objectType || (names.length === 0 && !closed))
    {
        return PARAMS.any;
    }

    if (names.length === 0)
    {
        return PARAMS.none;
    }

    const required = schema.required ?? [];
    const listed = names.map((name) =>
    {
        return paramName(name, required);
    });

    return closed
        ? listed.join(PARAMS.separator)
        : [...listed, PARAMS.more].join(PARAMS.separator);
}

function commandRows(registry)
{
    const loaded = LoadCommandRegistry(registry);
    const defs = loaded.defs ?? {};

    return Object.entries(loaded.commands).map(([commandId, entry]) =>
    {
        return {
            id: commandId,
            scope: entry.scope,
            cells: [
                codeOf(commandId),
                entry.description,
                ParamsSummary(ResolveRefs(entry.params, defs)),
                entry.undo,
                config.agentSafe[String(entry.agentSafe)],
            ],
        };
    });
}

// Code-unit order, so the file is the same on every machine and locale.
function byId(first, second)
{
    if (first.id === second.id)
    {
        return 0;
    }

    return first.id < second.id
        ? -1
        : 1;
}

function scopeSection(scope, rows)
{
    const scoped = rows
        .filter((row) =>
        {
            return row.scope === scope.id;
        })
        .sort(byId);

    if (scoped.length === 0)
    {
        return [];
    }

    return [
        '',
        config.sectionPrefix + scope.title,
        '',
        rowOf(config.columns),
        rowOf(config.columns.map(() =>
        {
            return TABLE.rule;
        })),
        ...scoped.map((row) =>
        {
            return rowOf(row.cells);
        }),
    ];
}

/**
 * Renders the command reference from the registries.
 * @param {{ path: string, registry: object }[]} sources Each registry and the path it is read from.
 * @returns {string} The Markdown file, ending in a newline.
 */
export function RenderCommandsDoc(sources)
{
    const rows = sources.flatMap((source) =>
    {
        return commandRows(source.registry);
    });
    const sourceLines = sources.map((source) =>
    {
        return config.listBullet + codeOf(source.path);
    });
    const lines = [
        config.heading,
        '',
        ...config.intro,
        '',
        config.sourcesLabel,
        '',
        ...sourceLines,
        ...config.scopes.flatMap((scope) =>
        {
            return scopeSection(scope, rows);
        }),
    ];

    return lines.join(config.newline) + config.newline;
}
