// A project opened without the tagging rows its records should have written at creation gets
// them now, through the same writers the create hooks use. Only a record with no row at all under
// its family and id is filled, so shipped records are never touched.
import { LoadEntries } from './contentEntries.js';
import { RowsOf, WriteTagRows } from './tagRowsHook.js';
import { WriteListRows } from './listRowsHook.js';

function tokensOf(entry, section)
{
    const view = entry.View() ?? {};
    const primary = section.join
        ? view[section.join.primary]
        : view;
    const fields = section.join
        ? Object.assign({}, ...Object.values(view))
        : view;
    return {
        ...fields,
        ...primary,
        id: primary?.id ?? entry.key,
    };
}

async function entriesOf(section, fieldSets, store)
{
    return LoadEntries(
        section,
        fieldSets,
        store,
    );
}

/** The sections' records that carry no tagging row yet, as { section, entry, tokens }. */
export async function RecordsMissingRows({
    sections,
    fieldSets,
    store,
})
{
    const missing = [];
    for (const section of sections.filter((candidate) => candidate.tagRows))
    {
        for (const entry of await entriesOf(section, fieldSets, store))
        {
            const tokens = tokensOf(entry, section);
            if (!(await RowsOf({ section, store, tokens })).held)
            {
                missing.push({
                    section,
                    entry,
                    tokens,
                });
            }
        }
    }
    return missing;
}

/** Writes the missing rows (and list entries) for every such record; returns how many. */
export async function BackfillRows(context)
{
    const missing = await RecordsMissingRows(context);
    for (const { section, tokens } of missing)
    {
        await WriteTagRows({
            section,
            store: context.store,
            tokens,
        });
        await WriteListRows({
            section,
            store: context.store,
            tokens,
        });
    }
    return missing.length;
}
