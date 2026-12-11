// A new record carries the tagging rows the game's content check demands of every object (its
// kind, its item type). Each section lists them in `tagRows`; the rows are written with the record.
import config from './tagRows.json' with { type: 'json' };
import { FillTemplate } from '../../../engine/foundation/textTemplate.js';
import { RegisterCreateHook } from './createHooks.js';
import { InsertCsvRow } from './csvRecords.js';

const COLUMNS = config.columns;

function rowsHold(table, row)
{
    return table.rows.some((cells) => Object.entries(row).every(([column, value]) =>
    {
        return cells[table.columns.indexOf(column)] === value;
    }));
}

function tagRowsOf(spec, tokens)
{
    const scope = FillTemplate(
        spec.scope ?? config.scopeEmpty,
        tokens,
    );
    const objectId = FillTemplate(
        spec.objectId,
        tokens,
    );
    return spec.tags.map((tagId) => (
        {
            [COLUMNS.family]: spec.family,
            [COLUMNS.scope]: scope,
            [COLUMNS.objectId]: objectId,
            [COLUMNS.tagId]: tagId,
        }
    ));
}

/** Whether the tagging file already holds a row under each spec's family, scope and object id. */
export async function RowsOf({
    section,
    store,
    tokens,
})
{
    const held = [];
    for (const spec of section.tagRows ?? [])
    {
        const table = await store.Load(spec.file);
        const [row] = tagRowsOf(spec, tokens);
        held.push(rowsHold(
            table,
            {
                [COLUMNS.family]: row[COLUMNS.family],
                [COLUMNS.scope]: row[COLUMNS.scope],
                [COLUMNS.objectId]: row[COLUMNS.objectId],
            },
        ));
    }
    return {
        held: held.some(Boolean),
    };
}

/** Writes the section's `tagRows` for the new record into each tagging file; Save keeps them. */
export async function WriteTagRows({
    section,
    store,
    tokens,
})
{
    for (const spec of section.tagRows ?? [])
    {
        const table = await store.Load(spec.file);
        for (const row of tagRowsOf(spec, tokens))
        {
            if (!rowsHold(table, row))
            {
                InsertCsvRow(
                    table,
                    row,
                    undefined,
                );
            }
        }
        store.MarkChanged(spec.file);
    }
}

RegisterCreateHook(
    config.hookName,
    ({
        section,
        store,
        id,
        fields,
        values,
    }) => WriteTagRows({
        section,
        store,
        tokens: {
            ...values,
            ...fields,
            id: fields?.id ?? id,
        },
    }),
);
