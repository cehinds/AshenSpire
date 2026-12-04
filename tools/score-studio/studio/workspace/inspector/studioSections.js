// The sections only Studio has (Upgrades, Appearances, Art layers, Override, Score parts), drawn
// after Card text in the mockup's section chrome: one node under Properties that holds a label
// and rows per section. The panels' section binding makes each label fold and reorder.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { BindSections } from '../panels/panelsSections.js';
import { MutedLine, ToastWithUndo, ValueButton } from './inspectorUi.js';
import { StudioEdits } from './studioEdits.js';
import {
    AppearanceRows,
    ArtRows,
    OverrideRows,
    PartRows,
    UpgradeRows,
} from './studioViewModel.js';

const { classes, tags, attributes, studioSections } = inspector;
const STUDIO_TEXT = 'workspaceInspector.studio';
const PIXELS = 'px';
const RowBuilders = Object.freeze({
    upgrades: UpgradeRows,
    appearances: AppearanceRows,
    art: ArtRows,
    override: OverrideRows,
    scoreParts: PartRows,
});

function studioWords(path, tokens)
{
    return StudioText(`${STUDIO_TEXT}.${path}`, tokens);
}

function labelOfChoice(row, value)
{
    return row.choices.find((choice) => choice.value === value)?.label ?? String(value);
}

function applyChoice(card, row, value)
{
    StudioEdits[row.action](card.id, ...row.args, value);
    const words = studioWords(row.changed, { name: row.label, value: labelOfChoice(row, value) });
    if (row.undoable === false)
    {
        WorkspaceToast(words, null);
        return;
    }
    ToastWithUndo(words);
}

function pickValue(anchor, card, row)
{
    ValuePicker(
        anchor,
        row.choices,
        row.value,
        (value) => applyChoice(card, row, value),
        {
            allowNumber: Boolean(row.allowNumber),
            placeholder: studioWords('upgrade.typeNumber'),
        },
    );
}

function valueCell(card, row)
{
    const cell = El(tags.span, classes.fieldCell);
    if (!row.choices)
    {
        cell.append(El(tags.span, classes.lineValue, row.text));
        return cell;
    }
    const button = ValueButton(row.text, row.tip, (anchor) => pickValue(anchor, card, row));
    button.disabled = Boolean(row.locked);
    cell.append(button);
    return cell;
}

function rowNode(card, row)
{
    const line = El(tags.div, classes.row);
    line.style.setProperty(attributes.fieldCols, String(studioSections.columns));
    line.style.setProperty(attributes.fieldLabel, `${studioSections.labelWidth}${PIXELS}`);
    const key = El(tags.span, classes.key, row.label);
    key.title = row.tip;
    line.append(key, valueCell(card, row));
    return line;
}

function labelNode(sectionId)
{
    const label = El(tags.div, classes.sectionLabel);
    label.append(El(tags.span, '', studioWords(`sections.${sectionId}`)));
    return label;
}

function sectionNodes(card, sectionId)
{
    const rows = RowBuilders[sectionId](card);
    const content = rows.length
        ? rows.map((row) => rowNode(card, row))
        : [MutedLine(studioWords(`${sectionId}.none`))];
    return [labelNode(sectionId), ...content];
}

/** Adds the Studio-only sections to Properties' body for the card; nothing without a card. */
export function DrawStudioSections(body, card)
{
    if (!card)
    {
        return;
    }
    const node = El(tags.section, studioSections.classes.node);
    node.dataset[attributes.node] = studioSections.nodeId;
    const rows = El(tags.div, studioSections.classes.rows);
    studioSections.order.forEach((sectionId) => rows.append(...sectionNodes(card, sectionId)));
    node.append(rows);
    body.append(node);
    BindSections(rows, studioSections.hostId);
}
