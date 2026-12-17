// Records by kind: the list a kind's source names (a Studio list, or a store a host registers),
// one record by id, what a record holds, and the edit, add and removal of a record.
import { state } from '../../studioState.js';
import { KindOf } from './kindRegistry.js';
import { FieldTypes } from './fieldText.js';
import { IsRemovedInProject } from '../../removedRecords.js';

export { FieldText, FieldTypes } from './fieldText.js';

const stores = new Map();
const builtins = new Map();
const factories = new Map();
const NO_RECORDS = [];
const COLOR_PATTERN = /^#[0-9a-f]{3,8}$/i;
const EMPTY_VALUE = '';
const OVERRIDE_FIELD = '_override';
const TRUE_TEXT = 'true';
const FALSE_TEXT = 'false';

/** Registers a store of records outside Studio's state: { list(), upsert(record), remove(id) }. */
export function RegisterRecordStore(name, store)
{
    stores.set(name, store);
}

/** Registers the read-only records a kind starts with: a function returning rows. */
export function RegisterBuiltinRecords(name, provider)
{
    builtins.set(name, provider);
}

/** Registers what makes a new record of a kind: a function (name, takenIds) giving the record. */
export function RegisterRecordFactory(name, factory)
{
    factories.set(name, factory);
}

function sourceOf(kindId)
{
    return KindOf(kindId).source;
}

function ownList(kindId)
{
    const { list, store } = sourceOf(kindId);
    return store
        ? stores.get(store)?.list() ?? NO_RECORDS
        : state[list] ?? NO_RECORDS;
}

/** The records the kind's own list holds, without its built-in ones and the ones it hides. */
export function CustomRecordsOf(kindId)
{
    const { hiddenIdPrefix, idField } = sourceOf(kindId);
    return hiddenIdPrefix
        ? ownList(kindId).filter(record => !record[idField]?.startsWith(hiddenIdPrefix))
        : ownList(kindId);
}

/** Every built-in record the game gives the kind, including ones a project dropped. */
export function GameBuiltinRecordsOf(kindId)
{
    const provider = builtins.get(sourceOf(kindId).builtin);
    return (provider?.() ?? NO_RECORDS).map(row => (
        {
            ...row,
            builtin: true,
        }
    ));
}

/** The kind's built-in records, read-only: each carries builtin: true; a project's dropped ones go. */
export function BuiltinRecordsOf(kindId)
{
    const { idField } = sourceOf(kindId);
    return GameBuiltinRecordsOf(kindId)
        .filter(row => !IsRemovedInProject(kindId, row[idField]));
}

/** Every record of the kind: the built-in ones, then the kind's own. */
export function RecordsOf(kindId)
{
    const { idField } = sourceOf(kindId);
    const builtin = BuiltinRecordsOf(kindId);
    const overrides = new Map(
        CustomRecordsOf(kindId)
            .filter(record => record[OVERRIDE_FIELD])
            .map(record => [record[idField], record]),
    );
    const own = CustomRecordsOf(kindId).filter(record => !record[OVERRIDE_FIELD]);
    const inherited = builtin.map(row => (
        overrides.has(row[idField])
            ? {
                ...row,
                ...overrides.get(row[idField]),
                builtin: true,
            }
            : row
    ));
    return [
        ...inherited,
        ...own,
    ];
}

/** One record of the kind by id, or undefined. */
export function FindRecord(kindId, id)
{
    const { idField } = sourceOf(kindId);
    return RecordsOf(kindId).find(record => record[idField] === id);
}

/** The record's name, or its id when the record is gone. */
export function RecordName(kindId, id)
{
    return FindRecord(kindId, id)?.[sourceOf(kindId).nameField] ?? id;
}

/** True for a record the kind lists but does not own. */
export function IsBuiltinRecord(kindId, id)
{
    return Boolean(FindRecord(kindId, id)?.builtin);
}

/** True when the record's fields can be edited (either custom, or an editable built-in kind). */
export function IsRecordEditable(kindId, record)
{
    return Boolean(record && (!record.builtin || sourceOf(kindId).editableBuiltin));
}

/** The records of rule.kind whose rule.field names the record: what a count rule holds. */
export function HeldBy(rule, record, kindId)
{
    const ownId = record[sourceOf(kindId).idField];
    return RecordsOf(rule.kind).filter(held => held[rule.field] === ownId);
}

/** The choices of a ref field: the records of its kind, with a none choice when it allows one. */
export function RefChoices(field, noneLabel)
{
    const { idField, nameField } = sourceOf(field.kind);
    const choices = RecordsOf(field.kind).map(record => (
        {
            value: record[idField],
            label: record[nameField],
        }
    ));
    return field.empty
        ? [
            {
                value: EMPTY_VALUE,
                label: noneLabel,
            },
            ...choices,
        ]
        : choices;
}

function numberFrom(field, raw)
{
    const number = Number(raw);
    if (raw === EMPTY_VALUE || !Number.isFinite(number))
    {
        return null;
    }
    return Math.min(field.max, Math.max(field.min, Math.round(number)));
}

function flagFrom(raw)
{
    if (typeof raw === typeof true)
    {
        return raw;
    }
    const text = String(raw ?? EMPTY_VALUE).trim().toLowerCase();
    if (text === TRUE_TEXT)
    {
        return true;
    }
    if (text === FALSE_TEXT)
    {
        return false;
    }
    return null;
}

/** The value a field takes from what was entered, or null when it cannot take it. */
export function FieldValueFrom(field, raw)
{
    if (field.type === FieldTypes.flag)
    {
        return flagFrom(raw);
    }
    if (field.type === FieldTypes.number)
    {
        return numberFrom(field, raw);
    }
    const text = String(raw ?? EMPTY_VALUE).trim();
    if (field.type === FieldTypes.choice && Array.isArray(field.choices))
    {
        const allowed = field.choices.some(choice => choice.value === text);
        return allowed
            ? text
            : null;
    }
    if (field.type === FieldTypes.color)
    {
        return COLOR_PATTERN.test(text)
            ? text
            : null;
    }
    return text;
}

function replaceIn(kindId, id, change)
{
    const { list, idField } = sourceOf(kindId);
    state[list] = ownList(kindId).map(record => (
        record[idField] === id
            ? change(record)
            : record
    ));
}

function writeRecord(kindId, id, change)
{
    const { store, idField } = sourceOf(kindId);
    if (!store)
    {
        replaceIn(kindId, id, change);
        return;
    }
    const held = stores.get(store);
    const current = held.list().find(record => record[idField] === id);
    held.upsert(change(current));
}

/**
 * Replaces a record of the kind's own list by what change returns for it. A built-in record
 * keeps an override beside it, so what is changed on it (its art) is saved with the rest.
 */
export function UpdateRecord(kindId, id, change)
{
    const { idField } = sourceOf(kindId);
    if (BuiltinRecordsOf(kindId).some(row => row[idField] === id))
    {
        const held = ownList(kindId).find(record => record[idField] === id);
        const base = held ?? {
            [idField]: id,
            [OVERRIDE_FIELD]: true,
        };
        const next = change(base);
        state[sourceOf(kindId).list] = [
            ...ownList(kindId).filter(record => record[idField] !== id),
            next,
        ];
        return;
    }
    writeRecord(kindId, id, change);
}

/** Sets one field of a record; true when the record is editable and took the value. */
export function SetRecordField(kindId, id, field, value)
{
    const record = FindRecord(kindId, id);
    if (!IsRecordEditable(kindId, record))
    {
        return false;
    }
    if (record.builtin)
    {
        UpdateRecord(kindId, id, current => (
            {
                ...current,
                [field]: value,
            }
        ));
        return true;
    }
    writeRecord(kindId, id, current => (
        {
            ...current,
            [field]: value,
        }
    ));
    return true;
}

/** Puts a new record in the kind's own list. */
export function AddRecord(kindId, record)
{
    const { list, store } = sourceOf(kindId);
    if (store)
    {
        stores.get(store).upsert(record);
        return;
    }
    state[list] = [...ownList(kindId), record];
}

/** Takes a record out of the kind's own list. */
export function RemoveRecord(kindId, id)
{
    const { list, store, idField } = sourceOf(kindId);
    if (store)
    {
        stores.get(store).remove(id);
        return;
    }
    state[list] = ownList(kindId).filter(record => record[idField] !== id);
}

/**
 * A new record of the kind from its template, with a name and an id nothing holds yet. base is
 * a record to copy the other fields from.
 */
export function NewRecord(kindId, name, base = {})
{
    const { factory } = KindOf(kindId).template;
    const { idField, nameField } = sourceOf(kindId);
    const taken = new Set(RecordsOf(kindId).map(record => record[idField]));
    return factories.get(factory)(
        {
            ...base,
            [idField]: undefined,
            [nameField]: name,
        },
        taken,
    );
}
