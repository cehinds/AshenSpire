// One inspector row per numeric upgrade value: the number the upgraded card stores and plays.
// The ids, classes, fields and words come from upgradeRows.json.
import upgradeTable from './upgradeRows.json' with { type: 'json' };
import { ApplyLiveCardEdit, CommitLiveCardEdit, CreateEditBurst } from './cardEdit.js';
import { StudioText } from '../studioText.js';
import { UpgradeOf } from './upgradeBlock.js';

// The Card upgrade section swaps in a writer that also keeps the upgraded text Auto.
let writeUpgradeNumber = (
    definition,
    index,
    field,
    value,
) =>
{
    UpgradeOf(definition).effects[index][field] = value;
};

/** Sets how a typed upgrade number is written to the card. */
export function UseUpgradeNumberWriter(writer)
{
    writeUpgradeNumber = writer;
}

function upgradeValueField(effect)
{
    const isNumber = (field) =>
        typeof effect?.[field] === 'number' && Number.isFinite(effect[field]);
    return upgradeTable.valueFields.find(isNumber);
}

function createElementOf(tagName, className)
{
    const element = document.createElement(tagName);
    if (className)
    {
        element.className = className;
    }
    return element;
}

function setAttributes(element, values)
{
    for (const [attributeKey, value] of Object.entries(values))
    {
        element.setAttribute(upgradeTable.attributes[attributeKey], String(value));
    }
}

function effectName(effect)
{
    return effect.op === upgradeTable.statusOp
        ? effect.status
        : effect.op;
}

function upgradeLabel(effect)
{
    const label = createElementOf(upgradeTable.tags.label, upgradeTable.classes.label);
    const name = createElementOf(upgradeTable.tags.name);
    name.textContent = effectName(effect);
    label.append(StudioText(upgradeTable.text.label), name);
    return label;
}

function upgradeInput(effect, index, field)
{
    const input = createElementOf(upgradeTable.tags.input);
    setAttributes(input, {
        type: upgradeTable.inputType,
        min: upgradeTable.valueMin,
        max: upgradeTable.valueMax,
        value: effect[field],
        title: StudioText(upgradeTable.text.valueTip),
    });
    input.dataset[upgradeTable.dataset.index] = String(index);
    input.dataset[upgradeTable.dataset.field] = field;
    return input;
}

function removeButton(index)
{
    const button = createElementOf(upgradeTable.tags.remove, upgradeTable.classes.remove);
    button.setAttribute(upgradeTable.attributes.buttonType, upgradeTable.buttonType);
    button.dataset[upgradeTable.dataset.remove] = String(index);
    button.textContent = upgradeTable.removeGlyph;
    button.title = StudioText(upgradeTable.text.remove);
    button.setAttribute(upgradeTable.attributes.label, StudioText(upgradeTable.text.remove));
    return button;
}

function upgradeValueRow(effect, index, field)
{
    const row = createElementOf(upgradeTable.tags.row, upgradeTable.classes.row);
    const controls = createElementOf(
        upgradeTable.tags.controls,
        upgradeTable.classes.controls,
    );
    controls.append(upgradeInput(effect, index, field), removeButton(index));
    row.append(upgradeLabel(effect), controls);
    return row;
}

/** Lists the selected card's numeric upgrade values, one editable row each. */
export function RenderUpgradeRows(definition)
{
    const list = document.getElementById(upgradeTable.listId);
    if (!list)
    {
        return;
    }
    list.replaceChildren();
    const effects = definition.upgrade?.effects || [];
    effects.forEach((effect, index) =>
    {
        const field = upgradeValueField(effect);
        if (field)
        {
            list.appendChild(upgradeValueRow(effect, index, field));
        }
    });
}

function applyUpgradeNumber(burst, target)
{
    const index = Number(target.dataset[upgradeTable.dataset.index]);
    const field = target.dataset[upgradeTable.dataset.field];
    if (!Number.isInteger(index) || !upgradeTable.valueFields.includes(field))
    {
        return false;
    }
    const wanted = Math.max(upgradeTable.valueMin, Number(target.value) || 0);
    ApplyLiveCardEdit(burst, (draftCard) =>
    {
        writeUpgradeNumber(
            draftCard,
            index,
            field,
            wanted,
        );
    });
    return true;
}

export function Wire()
{
    const list = document.getElementById(upgradeTable.listId);
    if (!list)
    {
        return;
    }
    const burst = CreateEditBurst();
    list.addEventListener(upgradeTable.events.burstEnd, () => burst.end());
    list.addEventListener(
        upgradeTable.events.live,
        (event) => applyUpgradeNumber(burst, event.target),
    );
    list.addEventListener(upgradeTable.events.commit, (event) =>
    {
        if (applyUpgradeNumber(burst, event.target))
        {
            CommitLiveCardEdit();
        }
    });
}
