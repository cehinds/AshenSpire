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
    IsRecordEditable,
    NewRecord,
    RecordName,
    RecordsOf,
    RemoveRecord,
    SetRecordField,
} from './kindRecords.js';

const effects = {
    pushHistory: PushHistory,
    saveDraft: SaveDraft,
    syncAllViews: SyncAllViews,
    toast: Toast,
};
const TOAST_TEXT = 'workspaceInspector.record.toasts';
const NO_REFERENCE = null;
const NONE_TEXT = 'workspaceInspector.record.fields.none';
const COPY_NAME_TEXT = 'gallery.tileActions.copyName';

/** Replaces what a change calls on the page (undo point, draft, redraw, toast); for a test. */
export function SetKindActionEffects(replacements)
{
    Object.assign(effects, replacements);
}

function say(key, tokens)
{
    return StudioText(`${TOAST_TEXT}.${key}`, tokens);
}

function undoToast(message)
{
    effects.toast(
        message,
        {
            actionLabel: say('undo'),
            onAction: UndoLast,
        },
    );
}

function finishChange()
{
    effects.saveDraft({ autoName: false });
    effects.syncAllViews();
}

function idOf(kindId, record)
{
    return record[KindOf(kindId).source.idField];
}

// A pointer shows the name of what it points at, and nothing shows as the none word.
function shownValue(field, value)
{
    if (value === NO_REFERENCE)
    {
        return StudioText(NONE_TEXT);
    }
    return field.type === FieldTypes.ref
        ? RecordName(field.kind, value)
        : String(value);
}

function kindWord(kindId)
{
    return StudioText(`workspaceGallery.badge.${kindId}`);
}

/** Makes a new record of the kind, as one undo step; returns it. */
export function CreateRecord(kindId, base = {})
{
    const name = StudioText(KindOf(kindId).template.nameKey);
    const record = NewRecord(kindId, name, base);
    effects.pushHistory();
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
    if (!IsRecordEditable(kindId, record))
    {
        if (record?.builtin)
        {
            effects.toast(say('builtInRefused', { name: record.name }));
        }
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
    effects.pushHistory();
    SetRecordField(kindId, id, field.id, value);
    finishChange();
    undoToast(say('changed', {
        name: RecordName(kindId, id),
        field: StudioText(field.labelKey),
        value: shownValue(field, value),
    }));
    return true;
}

/** Applies multiple field updates to an editable record in one undo step; returns applied count. */
export function EditRecordFields(kindId, id, entries)
{
    const record = FindRecord(kindId, id);
    if (!IsRecordEditable(kindId, record) || !entries.length)
    {
        return 0;
    }
    const { nameField } = KindOf(kindId).source;
    const parsed = [];
    for (const { field, value: raw } of entries)
    {
        const isRef = field.type === FieldTypes.ref;
        const value = isRef
            ? raw || NO_REFERENCE
            : FieldValueFrom(field, raw);
        const isName = field.id === nameField;
        if ((value === null && !isRef) || (isName && !value))
        {
            return 0;
        }
        parsed.push({ field, value });
    }
    effects.pushHistory();
    parsed.forEach(({ field, value }) => SetRecordField(kindId, id, field.id, value));
    finishChange();
    return parsed.length;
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
    effects.pushHistory();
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
        effects.toast(say('builtInRefused', { name: RecordName(kindId, id) }));
        return false;
    }
    const name = RecordName(kindId, id);
    effects.pushHistory();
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
    effects.pushHistory();
    RecordsOf(kindId).forEach(other => SetRecordField(
        kindId,
        idOf(kindId, other),
        activeField,
        becomesActive && idOf(kindId, other) === id,
    ));
    finishChange();
    return becomesActive;
}
