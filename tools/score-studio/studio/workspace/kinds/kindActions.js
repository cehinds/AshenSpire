// What a change to a record of any kind does to Studio: one undo step, the draft, every view
// redrawn, and a toast that says what happened. The data itself is in kindRecords.js.
import { StudioText } from '../../../studioText.js';
import { PushHistory, UndoLast } from '../../history.js';
import { SaveDraft } from '../../draft.js';
import { SyncAllViews } from '../../views.js';
import { Toast } from '../../toast.js';
import { KindOf, Kinds } from './kindRegistry.js';
import {
    AddRecord,
    FieldTypes,
    FieldValueFrom,
    FindRecord,
    IsBuiltinRecord,
    NewRecord,
    RecordName,
    RecordsOf,
    RemoveRecord,
    SetRecordField,
} from './kindRecords.js';

const TOAST_TEXT = 'workspaceInspector.record.toasts';
const NO_REFERENCE = null;
const NONE_TEXT = 'workspaceInspector.record.fields.none';
const COPY_NAME_TEXT = 'gallery.tileActions.copyName';

function say(key, tokens)
{
    return StudioText(`${TOAST_TEXT}.${key}`, tokens);
}

function undoToast(message)
{
    Toast(
        message,
        {
            actionLabel: say('undo'),
            onAction: UndoLast,
        },
    );
}

function finishChange()
{
    SaveDraft({ autoName: false });
    SyncAllViews();
}

function idOf(kindId, record)
{
    return record[KindOf(kindId).source.idField];
}

function kindWord(kindId)
{
    return StudioText(`workspaceGallery.badge.${kindId}`);
}

/** Makes a new record of the kind, as one undo step; returns it. */
export function CreateRecord(kindId)
{
    const name = StudioText(KindOf(kindId).template.nameKey);
    const record = NewRecord(kindId, name);
    PushHistory();
    AddRecord(kindId, record);
    finishChange();
    undoToast(say('created', {
        kind: kindWord(kindId),
        name: RecordName(kindId, idOf(kindId, record)),
    }));
    return record;
}

/** Sets a field from what was typed or picked; false (and a word why) when it is refused. */
export function EditRecordField(kindId, id, field, raw)
{
    const record = FindRecord(kindId, id);
    if (record?.builtin)
    {
        Toast(say('builtInRefused', { name: record.name }));
        return false;
    }
    const isRef = field.type === FieldTypes.ref;
    const value = isRef
        ? raw || NO_REFERENCE
        : FieldValueFrom(field, raw);
    const isName = field.id === KindOf(kindId).source.nameField;
    if ((value === null && !isRef) || (isName && !value))
    {
        return false;
    }
    PushHistory();
    SetRecordField(kindId, id, field.id, value);
    finishChange();
    undoToast(say('changed', {
        name: RecordName(kindId, id),
        field: StudioText(field.labelKey),
        value: String(value ?? StudioText(NONE_TEXT)),
    }));
    return true;
}

// A record that pointed at a deleted one points at nothing now.
function clearPointersTo(kindId, id)
{
    for (const other of Kinds())
    {
        const pointing = (other.fields ?? [])
            .filter(field => field.type === FieldTypes.ref && field.kind === kindId);
        for (const field of pointing)
        {
            RecordsOf(other.id)
                .filter(record => record[field.id] === id && !record.builtin)
                .forEach(record => SetRecordField(
                    other.id,
                    idOf(other.id, record),
                    field.id,
                    NO_REFERENCE,
                ));
        }
    }
}

/** Renames a record of the kind; false when the name is empty or the record is built in. */
export function RenameRecord(kindId, id, name)
{
    const { nameField } = KindOf(kindId).source;
    const field = KindOf(kindId).fields.find(candidate => candidate.id === nameField);
    return EditRecordField(kindId, id, field, name);
}

/** Makes a copy of a record, as one undo step; returns it. */
export function DuplicateRecord(kindId, id)
{
    const original = FindRecord(kindId, id);
    const name = StudioText(COPY_NAME_TEXT, { name: original.name });
    const copy = NewRecord(kindId, name, original);
    PushHistory();
    AddRecord(kindId, copy);
    finishChange();
    undoToast(say('duplicated', { name }));
    return copy;
}

/**
 * Deletes a record of the kind and clears what pointed at it, as one undo step. The caller that
 * says so itself passes announce: false.
 */
export function DeleteRecord(kindId, id, { announce = true } = {})
{
    if (IsBuiltinRecord(kindId, id))
    {
        Toast(say('builtInRefused', { name: RecordName(kindId, id) }));
        return false;
    }
    const name = RecordName(kindId, id);
    PushHistory();
    RemoveRecord(kindId, id);
    clearPointersTo(kindId, id);
    finishChange();
    if (announce)
    {
        undoToast(say('deleted', { name }));
    }
    return true;
}

/** Makes the deck the active deck list, or clears it when it already is; false when none is. */
export function ToggleActiveRecord(kindId, id)
{
    const record = FindRecord(kindId, id);
    if (!record)
    {
        return false;
    }
    const activeField = KindOf(kindId).active.field;
    const becomesActive = !record[activeField];
    PushHistory();
    RecordsOf(kindId).forEach(other => SetRecordField(
        kindId,
        idOf(kindId, other),
        activeField,
        becomesActive && idOf(kindId, other) === id,
    ));
    finishChange();
    return becomesActive;
}
