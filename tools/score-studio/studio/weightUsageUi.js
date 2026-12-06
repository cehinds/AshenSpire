// The Weights view's remove button, "used by" hover and Add weight row. Edits stage through
// ApplyWeightEdit like every other weight edit, so Apply, Discard and undo behave the same.
import usageConfig from './weightUsage.json' with { type: 'json' };
import { state } from './studioState.js';
import { Clone } from './studioCore.js';
import {
    ApplyWeightEdit,
    ShownScoring,
} from './weightStaging.js';
import { RenderWeights } from './weightsPanel.js';
import { KeepTagShown } from './tagWeightRows.js';
import { WeightGroup } from './weightRows.js';
import {
    IsEngineRead,
    UnweightedCandidates,
} from './weightUsage.js';
import { ConfirmDeckChange } from '../deckConfirm.js';
import {
    Notify,
    TextGroup,
} from './kit/text.js';

const ui = usageConfig.ui;
const usageText = TextGroup('weightsTab.usage');
const groupTitleText = TextGroup('weightsTab.groups');
const Tag = Object.freeze({
    button: 'button',
    div: 'div',
    span: 'span',
    select: 'select',
    option: 'option',
    input: 'input',
    datalist: 'datalist',
});
const CLICK_EVENT = 'click';
const CHANGE_EVENT = 'change';
const BUTTON_TYPE = 'button';
const NAME_SEPARATOR = ', ';
const TITLE_SEPARATOR = '\n';

function usedByLine(usage)
{
    if (usage.engine)
    {
        return usageText.usedByScorer();
    }
    const shown = usage.names.slice(0, usageConfig.maxNames).join(NAME_SEPARATOR);
    const hidden = usage.names.length - usageConfig.maxNames;
    const names = hidden > 0
        ? usageText.andMore({
            names: shown,
            count: hidden,
        })
        : shown;
    return usageText.usedBy({ names });
}

function element(tag, className = '')
{
    const node = document.createElement(tag);
    node.className = className;
    return node;
}

/** Removes a weight from the staged scoring, as one staged edit. */
export function RemoveWeight(group, id)
{
    if (IsEngineRead(group, id, state.scoring))
    {
        Notify(usageText.refused, { key: id });
        return;
    }
    ApplyWeightEdit(() =>
    {
        delete state.scoring[group][id];
    });
    RenderWeights();
    Notify(usageText.removed, { key: id });
}

// A tag that exists but is hidden at 0 is shown again; any other existing weight is refused.
function revealExisting(group, key)
{
    if (group !== WeightGroup.tags)
    {
        Notify(usageText.exists, { key });
        return false;
    }
    KeepTagShown(key);
    RenderWeights();
    Notify(usageText.revealed, { key });
    return true;
}

/** Adds a weight with its starting entry; false when the key is blank or taken. */
export function AddWeight(group, id)
{
    const key = id.trim();
    if (!key)
    {
        Notify(usageText.noKey);
        return false;
    }
    if (Object.hasOwn(ShownScoring()[group] || {}, key))
    {
        return revealExisting(group, key);
    }
    ApplyWeightEdit(() =>
    {
        state.scoring[group] ||= {};
        state.scoring[group][key] = Clone(usageConfig.newEntries[group]);
    });
    if (group === WeightGroup.tags)
    {
        KeepTagShown(key);
    }
    RenderWeights();
    Notify(usageText.added, { key });
    return true;
}

async function confirmRemove(group, id)
{
    const confirmed = await ConfirmDeckChange(document, {
        heading: usageText.removeHeading({ key: id }),
        note: usageText.removeNote(),
        confirmText: usageText.removeConfirm(),
        cancelText: usageText.removeCancel(),
    });
    if (confirmed)
    {
        RemoveWeight(group, id);
    }
}

function removeButton(group, id)
{
    const button = element(Tag.button, ui.removeClass);
    button.type = BUTTON_TYPE;
    button.textContent = usageText.remove();
    button.title = usageText.removeTip({ key: id });
    button.setAttribute('aria-label', usageText.removeAria({ key: id }));
    button.addEventListener(CLICK_EVENT, () => confirmRemove(group, id));
    return button;
}

/** Unused rows get a remove x; used rows say where they are used on hover. */
export function DecorateUsage(row, group, entry)
{
    const usage = entry.usage;
    if (!usage)
    {
        return;
    }
    if (!usage.used)
    {
        row.querySelector(ui.sentenceSelector)?.append(removeButton(group.key, entry.id));
        return;
    }
    const label = row.firstElementChild;
    label.title = [
        label.title,
        usedByLine(usage),
    ].filter(Boolean).join(TITLE_SEPARATOR);
}

function entities()
{
    return [
        ...state.cards,
        ...(state.items || []),
    ];
}

function fillCandidates(list, group)
{
    const ids = UnweightedCandidates(
        entities(),
        group,
        ShownScoring(),
    );
    list.replaceChildren(...ids.map(id =>
    {
        const option = element(Tag.option);
        option.value = id;
        return option;
    }));
}

function groupSelect(list)
{
    const select = element(Tag.select);
    select.id = ui.groupSelectId;
    select.setAttribute('aria-label', usageText.addGroupAria());
    for (const group of usageConfig.removableGroups)
    {
        const option = element(Tag.option);
        option.value = group;
        option.textContent = groupTitleText(group);
        select.append(option);
    }
    select.addEventListener(CHANGE_EVENT, () => fillCandidates(list, select.value));
    return select;
}

/** The one dense row that adds a weight: a group, a key picker with free typing, and Add. */
export function RenderAddWeightRow(container)
{
    const row = element(Tag.div, ui.addRowClass);
    row.id = ui.addId;
    const label = element(Tag.span, ui.addLabelClass);
    label.textContent = usageText.addLabel();
    const list = element(Tag.datalist);
    list.id = ui.listId;
    const select = groupSelect(list);
    const input = element(Tag.input);
    input.id = ui.keyInputId;
    input.setAttribute('list', ui.listId);
    input.placeholder = usageText.addKeyPlaceholder();
    input.setAttribute('aria-label', usageText.addKeyAria());
    const add = element(Tag.button, ui.addButtonClass);
    add.type = BUTTON_TYPE;
    add.textContent = usageText.addButton();
    add.title = usageText.addTip();
    add.addEventListener(CLICK_EVENT, () => AddWeight(select.value, input.value));
    fillCandidates(list, select.value);
    row.append(label, select, input, add, list);
    container.append(row);
}
