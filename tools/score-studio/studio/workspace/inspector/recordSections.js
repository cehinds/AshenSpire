// The sections of a record that is not a card or gear (a class, a deck, a loadout), drawn in the
// card sections' panes from the kind's own sections and fields. A pane the kind has no section
// for is hidden while the record is inspected.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { Modal } from '../kit/modal.js';
import { KindOf } from '../kinds/kindRegistry.js';
import { EditRecordField } from '../kinds/kindActions.js';
import {
    FieldText,
    FieldTypes,
    FindRecord,
    HeldBy,
    RecordName,
    RefChoices,
} from '../kinds/kindRecords.js';
import { ChoiceRowNode } from './choiceRows.js';
import { EmptyLine, MutedLine } from './inspectorUi.js';

const { record: layout } = inspector;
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

async function askValue(kindId, record, field)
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
    const applied = EditRecordField(kindId, idOf(kindId, record), field, typed);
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

function refRow(kindId, record, field)
{
    const choices = RefChoices(field, words('fields.none'));
    const current = record[field.id] ?? NO_TEXT;
    const picked = choices.find(choice => choice.value === current);
    return {
        choices,
        value: current,
        text: picked?.label ?? current,
        apply: (row, value) => EditRecordField(kindId, idOf(kindId, record), field, value),
    };
}

function valueRow(kindId, record, field)
{
    if (field.type === FieldTypes.ref)
    {
        return refRow(kindId, record, field);
    }
    return {
        text: FieldText(field, record, RecordName),
        activate: () => askValue(kindId, record, field),
    };
}

function fieldRow(kindId, record, field)
{
    return {
        ...valueRow(kindId, record, field),
        label: StudioText(field.labelKey),
        tip: StudioText(field.tipKey),
        locked: Boolean(record.builtin),
    };
}

function rowNode(row)
{
    return ChoiceRowNode(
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
    const fields = section.fields.map(id => KindOf(kindId).fields.find(field => field.id === id));
    const isFirst = KindOf(kindId).sections[0] === section;
    const notice = record.builtin && isFirst
        ? [MutedLine(StudioText(KindOf(kindId).source.readOnlyKey ?? `${RECORD_TEXT}.builtIn`))]
        : [];
    return [
        ...notice,
        ...fields.map(field => rowNode(fieldRow(kindId, record, field))),
    ];
}

function retitle(label, section)
{
    const title = label.querySelector(inspector.selectors.labelTitle);
    if (title)
    {
        title.textContent = StudioText(section.titleKey);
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
    retitle(label, section);
    if (!record)
    {
        rows.append(EmptyLine(words('noRecord')));
        return true;
    }
    rows.append(...sectionNodes(target.kind, record, section));
    return true;
}
