// The sections of a record that is not a card or gear (a class, a deck, a loadout), drawn in the
// card sections' panes from the kind's own sections and fields. A pane the kind has no section
// for is hidden while the record is inspected.
import inspector from '../config/inspector.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';
import { Modal } from '../kit/modal.js';
import { KindOf } from '../kinds/kindRegistry.js';
import { EditRecordField } from '../kinds/kindActions.js';
import {
    FieldText,
    FieldTypes,
    FindRecord,
    HeldBy,
    IsRecordEditable,
    RecordName,
    RefChoices,
} from '../kinds/kindRecords.js';
import { ChoiceRowNode } from './choiceRows.js';
import { FavoriteRows } from './designerActions.js';
import { EmptyLine, MutedLine } from './inspectorUi.js';
import {
    IsRecordFieldChanged,
    RecordSectionTools,
    StageRecordField,
    StagedRecordView,
} from './recordSectionTools.js';
import { AppendToLabel } from './toolButton.js';

const { record: layout, classes, attributes, basics } = inspector;
const RECORD_TEXT = 'workspaceInspector.record';
const NO_TEXT = '';
const NAME_SEPARATOR = ', ';
const CANCELLED = null;

function idOf(kindId, record)
{
    return record[KindOf(kindId).source.idField];
}

function words(path, tokens)
{
    return StudioText(`${RECORD_TEXT}.${path}`, tokens);
}

/** The kind's section that fills a card section pane, or undefined when it has none. */
export function RecordSectionFor(kindId, sectionId)
{
    return KindOf(kindId).sections[layout.paneOrder.indexOf(sectionId)];
}

function stageOrEdit(kindId, record, sectionId, field, raw)
{
    if (KindOf(kindId).source.editableBuiltin)
    {
        return StageRecordField(kindId, idOf(kindId, record), sectionId, field, raw);
    }
    return EditRecordField(kindId, idOf(kindId, record), field, raw);
}

async function askValue(kindId, record, sectionId, field)
{
    const typed = await Modal({
        title: words('ask.title', {
            field: StudioText(field.labelKey),
            name: record.name,
        }),
        text: words('ask.text'),
        input: String(record[field.id] ?? NO_TEXT),
        confirm: words('ask.confirm'),
        cancelValue: CANCELLED,
    });
    if (typed === CANCELLED)
    {
        return;
    }
    const applied = stageOrEdit(kindId, record, sectionId, field, typed);
    if (!applied)
    {
        Modal({
            title: words('ask.title', {
                field: StudioText(field.labelKey),
                name: record.name,
            }),
            text: words('ask.invalid', {
                field: StudioText(field.labelKey),
                value: typed,
            }),
            confirm: words('ask.confirm'),
        });
    }
}

function refRow(kindId, record, sectionId, field)
{
    const choices = RefChoices(field, words('fields.none'));
    const current = record[field.id] ?? NO_TEXT;
    const picked = choices.find(choice => choice.value === current);
    return {
        choices,
        value: current,
        text: picked?.label ?? current,
        apply: (row, value) => stageOrEdit(kindId, record, sectionId, field, value),
    };
}

function flagRow(kindId, record, sectionId, field)
{
    const choices = [
        {
            value: true,
            label: StudioText(field.yesKey),
        },
        {
            value: false,
            label: StudioText(field.noKey),
        },
    ];
    const current = Boolean(record[field.id]);
    return {
        choices,
        value: current,
        text: FieldText(field, record, RecordName),
        apply: (row, value) => stageOrEdit(kindId, record, sectionId, field, value),
    };
}

function choiceRow(kindId, record, sectionId, field)
{
    const choices = field.choices.map(choice => ({
        value: choice.value,
        label: StudioText(choice.labelKey),
    }));
    const current = record[field.id] ?? NO_TEXT;
    return {
        choices,
        value: current,
        text: FieldText(field, record, RecordName),
        apply: (row, value) => stageOrEdit(kindId, record, sectionId, field, value),
    };
}

function valueRow(kindId, record, sectionId, field)
{
    if (field.type === FieldTypes.ref)
    {
        return refRow(kindId, record, sectionId, field);
    }
    if (field.type === FieldTypes.flag)
    {
        return flagRow(kindId, record, sectionId, field);
    }
    if (field.type === FieldTypes.choice && Array.isArray(field.choices))
    {
        return choiceRow(kindId, record, sectionId, field);
    }
    return {
        text: FieldText(field, record, RecordName),
        value: record[field.id],
        apply: (row, value) => stageOrEdit(kindId, record, sectionId, field, value),
        activate: () => askValue(kindId, record, sectionId, field),
    };
}

function fieldRow(kindId, record, sectionId, field)
{
    const editable = IsRecordEditable(kindId, record);
    return {
        ...valueRow(kindId, record, sectionId, field),
        id: field.id,
        schema: field,
        label: StudioText(field.labelKey),
        tip: StudioText(field.tipKey),
        locked: !editable,
        changed: editable && IsRecordFieldChanged(kindId, idOf(kindId, record), sectionId, field.id),
    };
}

function rowNode(row)
{
    const line = ChoiceRowNode(
        row,
        {
            columns: layout.columns,
            labelWidth: layout.labelWidth,
        },
        {
            apply: row.apply,
            activate: row.activate,
        },
    );
    if (row.changed)
    {
        const cell = line.querySelector(`.${classes.fieldCell}`);
        if (cell)
        {
            cell.dataset[attributes.source] = basics.dot.changedSlug;
            cell.append(El(DomTag.Span, classes.sourceDot));
        }
    }
    return line;
}

function holdsNodes(kindId, record)
{
    const lines = KindOf(kindId).tile.counts
        .map(rule => ({
            rule,
            held: HeldBy(rule, record, kindId),
        }))
        .filter(({ held }) => held.length)
        .map(({ rule, held }) => words('holdsLine', {
            kind: StudioText(`workspaceGallery.badge.${rule.kind}`),
            names: held.map(row => row.name).join(NAME_SEPARATOR),
        }));
    return lines.length
        ? lines.map(MutedLine)
        : [MutedLine(words('holdsNothing'))];
}

function sectionNodes(kindId, record, section)
{
    if (section.holds)
    {
        return holdsNodes(kindId, record);
    }
    const editable = IsRecordEditable(kindId, record);
    const shown = editable
        ? StagedRecordView(kindId, record, section.id)
        : record;
    const fields = section.fields.map(id => KindOf(kindId).fields.find(field => field.id === id));
    const isFirst = KindOf(kindId).sections[0] === section;
    const notice = !editable && isFirst
        ? [MutedLine(StudioText(KindOf(kindId).source.readOnlyKey ?? `${RECORD_TEXT}.builtIn`))]
        : [];
    const rows = fields.map(field => fieldRow(kindId, shown, section.id, field));
    return [...notice, ...FavoriteRows(section.id, rows).map(rowNode)];
}

function retitle(label, section, kindId, record)
{
    const title = label.querySelector(inspector.selectors.labelTitle);
    if (title)
    {
        title.textContent = StudioText(section.titleKey);
    }
    if (record && KindOf(kindId).source.editableBuiltin && !section.holds)
    {
        AppendToLabel(
            label,
            El(DomTag.Span, classes.grow),
            RecordSectionTools(kindId, record, section),
        );
    }
}

/**
 * Fills a card section pane with the kind's section for it: the label is renamed and the rows go
 * under it. True when the kind has a section for the pane; false means the pane is to be hidden.
 */
export function FillRecordSection(sectionId, rows, label, target)
{
    const record = target && FindRecord(target.kind, target.id);
    const section = target && RecordSectionFor(target.kind, sectionId);
    if (!section)
    {
        return false;
    }
    retitle(label, section, target.kind, record);
    if (!record)
    {
        rows.append(EmptyLine(words('noRecord')));
        return true;
    }
    rows.append(...sectionNodes(target.kind, record, section));
    return true;
}
