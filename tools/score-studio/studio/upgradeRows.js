import upgradeTable from './upgradeRows.json' with { type: 'json' };
import {
    ApplyLiveCardEdit,
    CommitLiveCardEdit,
    CreateEditBurst,
    MutateSelectedCard,
} from './cardEdit.js';
import {
    IsTargetlessOp,
    TARGET_OPTIONS,
    TargetLabel,
} from './featureDefaults.js';
import { StudioText } from '../studioText.js';
import { FillSelect } from './kit/optionList.js';
import { UpgradeOf } from './upgradeBlock.js';
import { BindControls } from './kit/controlBinder.js';

// Upgrade section swaps these in so Auto text stays in sync.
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

export function UseUpgradeNumberWriter(writer)
{
    writeUpgradeNumber = writer;
}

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

function upgradeInput(
    effect,
    index,
    field,
)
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
    const current = effect.target || TARGET_OPTIONS[0];
    const choices = TARGET_OPTIONS.includes(current)
        ? TARGET_OPTIONS
        : [
            ...TARGET_OPTIONS,
            current,
        ];
    FillSelect(
        select,
        choices.map(choice => ({
            value: choice,
            label: TargetLabel(choice),
            selected: choice === current,
        })),
    );
    return select;
}

function upgradeValueRow(
    effect,
    index,
    field,
)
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
        controls.append(upgradeInput(
            effect,
            index,
            field,
        ));
    }
    controls.append(removeButton(index));
    row.append(upgradeLabel(effect), controls);
    return row;
}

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
        list.appendChild(upgradeValueRow(
            effect,
            index,
            field,
        ));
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
        writeUpgradeTarget(
            draftCard,
            index,
            target.value,
        );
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

function upgradeActions(burst)
{
    return {
        endBurst: () => burst.end(),
        live: event => applyUpgradeNumber(burst, event.target),
        commit: event =>
        {
            if (applyUpgradeTarget(event.target))
            {
                return;
            }
            if (applyUpgradeNumber(burst, event.target))
            {
                CommitLiveCardEdit();
            }
        },
    };
}

/** The upgrade list's live, commit and burst listeners, from upgradeRows.json's bindings. */
export function Wire()
{
    if (!document.getElementById(upgradeTable.listId))
    {
        return;
    }
    BindControls(
        upgradeTable.bindings,
        upgradeActions(CreateEditBurst()),
        { ids: upgradeTable },
    );
}
