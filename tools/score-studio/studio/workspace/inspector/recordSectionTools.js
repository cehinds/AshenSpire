// Dynamic Undo and Apply tools for editable record sections (such as Character sheets): edits
// preview immediately in the Inspector and commit to Studio state + JSON when Apply is clicked.
import inspector from '../config/inspector.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { EditRecordFields } from '../kinds/kindActions.js';
import { KindOf } from '../kinds/kindRegistry.js';
import { FieldTypes, FieldValueFrom, FindRecord } from '../kinds/kindRecords.js';
import { RedrawInspector } from './inspectorRedraw.js';
import { FlashAction, FlashMark, FlashOf, StartFlash } from './sectionFlash.js';
import { AccentStyle, ToolButton } from './toolButton.js';

const { classes, glyphs } = inspector;
const { recordTools } = tools;
const { textKeys } = recordTools;
const staged = new Map();

function say(key, tokens)
{
    return StudioText(`${recordTools.textPrefix}${key}`, tokens);
}

function sectionKey(kindId, recordId, sectionId)
{
    return [kindId, recordId, sectionId].join(recordTools.keySeparator);
}

function flashTarget(kindId, recordId)
{
    return [kindId, recordId].join(recordTools.keySeparator);
}

function parseFieldValue(kindId, field, raw)
{
    const isRef = field.type === FieldTypes.ref;
    const value = isRef
        ? raw || null
        : FieldValueFrom(field, raw);
    const isName = field.id === KindOf(kindId).source.nameField;
    if ((value === null && !isRef) || (isName && !value))
    {
        return { valid: false };
    }
    return {
        valid: true,
        value,
    };
}

function sameValue(first, second)
{
    return JSON.stringify(first) === JSON.stringify(second);
}

/** Stages a field edit in a record section; returns false when the entered value is invalid. */
export function StageRecordField(kindId, recordId, sectionId, field, raw)
{
    const record = FindRecord(kindId, recordId);
    if (!record)
    {
        return false;
    }
    const parsed = parseFieldValue(kindId, field, raw);
    if (!parsed.valid)
    {
        return false;
    }
    const key = sectionKey(kindId, recordId, sectionId);
    const entry = staged.get(key) ?? {
        pending: new Map(),
        history: [],
    };
    const previous = entry.pending.has(field.id)
        ? entry.pending.get(field.id)
        : record[field.id];
    if (sameValue(previous, parsed.value))
    {
        return true;
    }
    entry.history.push({
        fieldId: field.id,
        hadPending: entry.pending.has(field.id),
        previous,
    });
    if (sameValue(parsed.value, record[field.id]))
    {
        entry.pending.delete(field.id);
    }
    else
    {
        entry.pending.set(field.id, parsed.value);
    }
    if (entry.pending.size)
    {
        staged.set(key, entry);
    }
    else
    {
        staged.delete(key);
    }
    RedrawInspector();
    return true;
}

/** The record merged with any unapplied staged edits for this section. */
export function StagedRecordView(kindId, record, sectionId)
{
    const idField = KindOf(kindId).source.idField;
    const entry = staged.get(sectionKey(kindId, record[idField], sectionId));
    if (!entry?.pending.size)
    {
        return record;
    }
    return {
        ...record,
        ...Object.fromEntries(entry.pending.entries()),
    };
}

/** True when this field has an unapplied edit in this record section. */
export function IsRecordFieldChanged(kindId, recordId, sectionId, fieldId)
{
    return Boolean(staged.get(sectionKey(kindId, recordId, sectionId))?.pending.has(fieldId));
}

/** True when this record section has any unapplied staged edits. */
export function HasPendingRecordEdits(kindId, recordId, sectionId)
{
    return Boolean(staged.get(sectionKey(kindId, recordId, sectionId))?.pending.size);
}

/** Clears staged edits for a record (all sections), e.g. after a direct JSON apply. */
export function ClearStagedRecordEdits(kindId, recordId)
{
    const prefix = `${flashTarget(kindId, recordId)}${recordTools.keySeparator}`;
    for (const key of [...staged.keys()])
    {
        if (key.startsWith(prefix))
        {
            staged.delete(key);
        }
    }
}

/** Steps back the last staged edit in this record section. */
export function UndoRecordSection(kindId, recordId, sectionId, sectionTitle)
{
    const key = sectionKey(kindId, recordId, sectionId);
    const entry = staged.get(key);
    if (!entry?.history.length)
    {
        return;
    }
    const step = entry.history.pop();
    if (step.hadPending)
    {
        entry.pending.set(step.fieldId, step.previous);
    }
    else
    {
        entry.pending.delete(step.fieldId);
    }
    if (!entry.pending.size)
    {
        staged.delete(key);
    }
    StartFlash(sectionId, flashTarget(kindId, recordId), FlashAction.Undo);
    WorkspaceToast(say(textKeys.undoneToast, { name: sectionTitle }), null);
}

/** Commits all staged edits for this section to the record and updates its JSON. */
export function ApplyRecordSection(kindId, recordId, sectionId, sectionTitle)
{
    const key = sectionKey(kindId, recordId, sectionId);
    const entry = staged.get(key);
    if (!entry?.pending.size)
    {
        return 0;
    }
    const kind = KindOf(kindId);
    const updates = [...entry.pending.entries()]
        .map(([fieldId, value]) => ({
            field: kind.fields.find(candidate => candidate.id === fieldId),
            value,
        }))
        .filter(({ field }) => Boolean(field));
    const count = EditRecordFields(kindId, recordId, updates);
    if (!count)
    {
        return 0;
    }
    staged.delete(key);
    const updated = FindRecord(kindId, recordId);
    StartFlash(sectionId, flashTarget(kindId, recordId), FlashAction.Apply);
    WorkspaceToast(
        say(textKeys.appliedToast, {
            name: sectionTitle,
            card: updated?.[kind.source.nameField] ?? recordId,
            count,
        }),
        null,
    );
    return count;
}

function buildToolButton(options)
{
    const button = ToolButton(options.icon, options.word, options.extraClass);
    button.title = options.tip;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        options.run();
    });
    if (options.flashing)
    {
        button.classList.add(tools.flash.pressedClass);
        button.setAttribute(tools.flash.dataAttribute, options.mark);
        AccentStyle(button, true);
    }
    return button;
}

/** Dynamic Undo and Apply buttons for an editable record section header. */
export function RecordSectionTools(kindId, record, section)
{
    const idField = KindOf(kindId).source.idField;
    const recordId = record[idField];
    const sectionId = section.id;
    const sectionTitle = StudioText(section.titleKey);
    const target = flashTarget(kindId, recordId);
    const entry = staged.get(sectionKey(kindId, recordId, sectionId));
    const changed = Boolean(entry?.pending.size);
    const flash = FlashOf(sectionId, target);
    const holder = El(DomTag.Span, classes.sectionTools);
    if (changed || flash === FlashAction.Undo)
    {
        holder.append(buildToolButton({
            icon: glyphs.undo,
            word: flash === FlashAction.Undo
                ? say(textKeys.undone)
                : say(textKeys.undo),
            tip: say(textKeys.undoTip, {
                name: sectionTitle,
                count: entry?.history.length ?? 0,
            }),
            extraClass: recordTools.noExtraClass,
            run: () => UndoRecordSection(kindId, recordId, sectionId, sectionTitle),
            flashing: flash === FlashAction.Undo,
            mark: FlashMark(sectionId, target),
        }));
    }
    if (changed || flash === FlashAction.Apply)
    {
        holder.append(buildToolButton({
            icon: glyphs.apply,
            word: flash === FlashAction.Apply
                ? say(textKeys.applied)
                : say(textKeys.apply),
            tip: say(textKeys.applyTip, { name: sectionTitle }),
            extraClass: classes.toolSave,
            run: () => ApplyRecordSection(kindId, recordId, sectionId, sectionTitle),
            flashing: flash === FlashAction.Apply,
            mark: FlashMark(sectionId, target),
        }));
    }
    return holder;
}
