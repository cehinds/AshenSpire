// One inspector row per numeric upgrade value: the number the upgraded card stores and plays.
// The ids, classes, fields and words come from upgradeRows.json.
import upgradeTable from './upgradeRows.json' with { type: 'json' };
import editConfig from './upgradeEdit.json' with { type: 'json' };
import {
    ApplyLiveCardEdit,
    CommitLiveCardEdit,
    CreateEditBurst,
    MutateSelectedCard,
} from './cardEdit.js';
import { IsTargetlessOp } from './featureDefaults.js';
import { StudioText } from '../studioText.js';
import { UpgradeOf } from './upgradeBlock.js';

// The Card upgrade section swaps in writers that also keep the upgraded text Auto.
let writeUpgradeNumber = (
    definition,
    index,
    field,
    value,
) =>
{
    UpgradeOf(definition).effects[index][field] = value;
};

let writeUpgradeTarget = (
    definition,
    index,
    target,
) =>
{
    UpgradeOf(definition).effects[index].target = target;
};

/** Sets how a typed upgrade number is written to the card. */
export function UseUpgradeNumberWriter(writer)
{
    writeUpgradeNumber = writer;
}

/** Sets how a picked upgrade effect target is written to the card. */
export function UseUpgradeTargetWriter(writer)
{
    writeUpgradeTarget = writer;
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

function upgradeTargetSelect(effect, index)
{
    const select = createElementOf(
        upgradeTable.tags.select,
        upgradeTable.classes.targetSelect,
    );
    select.title = StudioText(upgradeTable.text.targetTip);
    select.setAttribute(upgradeTable.attributes.label, select.title);
    select.dataset[upgradeTable.dataset.target] = String(index);
    const current = effect.target || editConfig.targets[0];
    const choices = editConfig.targets.includes(current)
        ? editConfig.targets
        : [...editConfig.targets, current];
    for (const choice of choices)
    {
        select.add(new Option(choice, choice, false, choice === current));
    }
    return select;
}

function upgradeValueRow(effect, index, field)
{
    const row = createElementOf(upgradeTable.tags.row, upgradeTable.classes.row);
    const controls = createElementOf(
        upgradeTable.tags.controls,
        upgradeTable.classes.controls,
    );
    if (!IsTargetlessOp(effect.op))
    {
        controls.append(upgradeTargetSelect(effect, index));
    }
    if (field)
    {
        controls.append(upgradeInput(effect, index, field));
    }
    controls.append(removeButton(index));
    row.append(upgradeLabel(effect), controls);
    return row;
}

/** Lists the selected card's upgrade effects, one editable row each. */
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
        list.appendChild(upgradeValueRow(effect, index, field));
    });
}

function applyUpgradeTarget(target)
{
    const raw = target.dataset?.[upgradeTable.dataset.target];
    if (raw === undefined)
    {
        return false;
    }
    const index = Number(raw);
    if (!Number.isInteger(index))
    {
        return false;
    }
    MutateSelectedCard((draftCard) =>
    {
        writeUpgradeTarget(draftCard, index, target.value);
    }, {
        autoName: false,
        autoText: false,
    });
    return true;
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
        if (applyUpgradeTarget(event.target))
        {
            return;
        }
        if (applyUpgradeNumber(burst, event.target))
        {
            CommitLiveCardEdit();
        }
    });
}
