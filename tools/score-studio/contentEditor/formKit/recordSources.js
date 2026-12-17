// Option lists read from records Studio holds in memory, such as its decks. The host registers a
// reader per name at start; a `{ "records": "decks" }` source then lists that reader's records.
const readers = new Map();
const NO_RECORDS = [];

/** Registers `read()`, which returns the records (objects with an id) for the name. */
export function RegisterRecordSource(name, read)
{
    readers.set(name, read);
}

/** True for a `{ records: name }` option source. */
export function IsRecordSource(source)
{
    return source?.records !== undefined;
}

/** The records a `{ records: name }` source lists now; none for a name nobody registered. */
export function RecordSourceRows(source)
{
    const rows = readers.get(source.records)?.();
    return Array.isArray(rows)
        ? rows
        : NO_RECORDS;
}
