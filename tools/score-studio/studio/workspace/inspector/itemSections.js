// The equipment inspector's sections, drawn in the card sections' panes while an item is the one
// inspected: Item basics (E2), Traits (E3), Score override (E4) and Score breakdown (E5), in the
// mockup's section chrome. Every change goes to Studio's item edits as one undoable step.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../kit/dom.js';
import { AddItemTrait, AutoNameSelectedItem, RemoveItemTrait } from '../../itemEdits.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { ChoiceRowNode, PickRowValue } from './choiceRows.js';
import { FavoriteRows } from './designerActions.js';
import { ItemEdits } from './itemFieldEdits.js';
import {
    ItemBaseTraits,
    ItemBasicsRows,
    ItemOverrideRows,
    ItemPartRows,
    ItemTraitChoices,
    ItemTraitRowFor,
    ItemTraitRows,
    PART_ID_PREFIX,
} from './itemViewModel.js';
import {
    AddLink,
    EmptyLine,
    LockedButton,
    MutedLine,
    ToastWithUndo,
    ValueButton,
} from './inspectorUi.js';
import { InspectedItem } from './inspectorState.js';
import { DecorateItemLabel } from './sectionChrome.js';
import { ItemSectionTitle } from './itemTitles.js';
import { ToolButton } from './toolButton.js';

const { item, ids, classes, glyphs, selectors } = inspector;
const ITEM_TEXT = 'workspaceInspector.item';
const LAYOUT = {
    columns: item.columns,
    labelWidth: item.labelWidth,
};

function itemWords(path, tokens)
{
    return StudioText(`${ITEM_TEXT}.${path}`, tokens);
}

function labelOfPick(row, value)
{
    return row.choices.find((choice) => choice.value === value)?.label ?? String(value);
}

// Runs the row's edit, then says what changed with an Undo; picking what it already is does
// nothing, so it leaves no empty undo step or false toast.
function applyRow(row, value)
{
    if (String(value) === String(row.value))
    {
        return;
    }
    ItemEdits[row.action](...row.args, value);
    const name = row.label ?? row.name;
    ToastWithUndo(itemWords(row.changed, {
        field: name,
        name,
        value: labelOfPick(row, value),
    }));
}

function rowNode(row)
{
    return ChoiceRowNode(
        row,
        LAYOUT,
        {
            apply: applyRow,
            placeholder: row.typeNumber,
        },
    );
}

function retitle(label, sectionId)
{
    const title = label.querySelector(selectors.labelTitle);
    if (title)
    {
        title.textContent = ItemSectionTitle(sectionId);
    }
}

function nameAutomatically(entry)
{
    AutoNameSelectedItem();
    WorkspaceToast(itemWords('autoName.done', { name: entry.name }), null);
}

function autoNameButton(entry)
{
    const button = ToolButton(glyphs.autoName, itemWords('autoName.label'), '');
    button.title = itemWords('autoName.tip');
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        nameAutomatically(entry);
    });
    return button;
}

function fillBasics(rows, label, entry)
{
    DecorateItemLabel(label, ids.basics, [autoNameButton(entry)]);
    FavoriteRows(ids.basics, ItemBasicsRows(entry)).forEach(row => rows.append(rowNode(row)));
}

function baseChip(trait)
{
    const chip = El(DomTag.Span, classes.chip);
    chip.title = trait.tip;
    chip.append(trait.text);
    if (trait.pointsText)
    {
        chip.append(El(DomTag.Span, classes.weight, trait.pointsText));
    }
    return chip;
}

function removeTrait(row)
{
    RemoveItemTrait(row.index);
    ToastWithUndo(itemWords('traits.removed', { name: row.name }));
}

function removeButton(row)
{
    const remove = El(DomTag.Button, classes.remove, glyphs.remove);
    remove.title = itemWords('traits.removeTip');
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        removeTrait(row);
    });
    return remove;
}

// The name cannot change here; its tip says how, and the not-available toast names the trait.
function traitName(row)
{
    const name = LockedButton(row.name, row.nameTip);
    name.setAttribute(DomAttr.ariaLabel, row.name);
    return name;
}

function traitLine(row)
{
    const line = El(DomTag.Div, classes.effectRow);
    const amount = ValueButton(
        row.text,
        row.tip,
        (anchor) => PickRowValue(anchor, row, {
            apply: applyRow,
            placeholder: row.typeNumber,
        }),
    );
    const points = LockedButton(row.pointsText, row.pointsTip);
    points.classList.add(classes.pts);
    line.title = row.tip;
    line.append(
        traitName(row),
        amount,
        El(DomTag.Span, classes.grow),
        points,
        removeButton(row),
    );
    return line;
}

// A trait the item already has is raised, not added a second time; the toast says which.
function addTrait(value)
{
    const entry = InspectedItem();
    const existed = Boolean(ItemTraitRowFor(entry, value));
    AddItemTrait(value);
    const row = ItemTraitRowFor(InspectedItem(), value);
    ToastWithUndo(existed
        ? itemWords('traits.raised', { name: row.name, value: row.text })
        : itemWords('traits.added', { name: row.name }));
}

function addTraitLink()
{
    return AddLink(
        itemWords('traits.add'),
        itemWords('traits.addTip'),
        (anchor) =>
        {
            ValuePicker(
                anchor,
                ItemTraitChoices(),
                null,
                addTrait,
                { placeholder: itemWords('traits.searchAdd') },
            );
        },
    );
}

function baseLine(entry, rows)
{
    const base = ItemBaseTraits(entry);
    if (!base.length)
    {
        const noneKey = entry.kind === item.kinds.relic
            ? 'traits.passiveRelic'
            : 'traits.noBase';
        rows.append(MutedLine(itemWords(noneKey)));
        return;
    }
    const holder = El(DomTag.Div, classes.chips);
    base.forEach((trait) => holder.append(baseChip(trait)));
    rows.append(holder);
}

function fillTraits(rows, label, entry)
{
    const isRelic = entry.kind === item.kinds.relic;
    DecorateItemLabel(
        label,
        ids.effects,
        isRelic
            ? []
            : [addTraitLink()],
    );
    baseLine(entry, rows);
    if (isRelic)
    {
        return;
    }
    const traits = ItemTraitRows(entry);
    traits.forEach((row) => rows.append(traitLine(row)));
    if (!traits.length)
    {
        rows.append(MutedLine(itemWords('traits.none')));
    }
}

function fillOverride(rows, label, entry)
{
    DecorateItemLabel(label, ids.tags);
    FavoriteRows(ids.tags, ItemOverrideRows(entry)).forEach(row => rows.append(rowNode(row)));
}

function fillParts(rows, label, entry)
{
    DecorateItemLabel(label, ids.text);
    const parts = FavoriteRows(ids.text, ItemPartRows(entry));
    parts.forEach((row) => rows.append(rowNode(row)));
    if (!parts.some((row) => row.id.startsWith(PART_ID_PREFIX)))
    {
        rows.append(MutedLine(itemWords('parts.none')));
    }
}

const Fillers = Object.freeze({
    [ids.basics]: fillBasics,
    [ids.effects]: fillTraits,
    [ids.tags]: fillOverride,
    [ids.text]: fillParts,
});

/**
 * Fills the card section pane with the item's section: the label is renamed and given the item's
 * chrome, the rows go under it. Without an item the pane says to pick one.
 */
export function FillItemSection(sectionId, rows, label, entry)
{
    const filler = Fillers[sectionId];
    if (!filler)
    {
        return;
    }
    retitle(label, sectionId);
    if (!entry)
    {
        rows.append(EmptyLine(itemWords('noItem')));
        return;
    }
    filler(rows, label, entry);
}
