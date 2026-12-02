// The Weights view's remove button, "used by" hover and Add weight row. Edits stage through
// ApplyWeightEdit like every other weight edit, so Apply, Discard and undo behave the same.
import usageConfig from './weightUsage.json' with { type: 'json' };
import { state } from './studioState.js';
import { Clone } from './studioCore.js';
import { Toast } from './toast.js';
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
import { StudioText } from '../studioText.js';

const ui = usageConfig.ui;
const Text = Object.freeze({
    usedBy: 'weightsTab.usage.usedBy',
    usedByScorer: 'weightsTab.usage.usedByScorer',
    refused: 'weightsTab.usage.refused',
    andMore: 'weightsTab.usage.andMore',
    remove: 'weightsTab.usage.remove',
    removeTip: 'weightsTab.usage.removeTip',
    removeAria: 'weightsTab.usage.removeAria',
    removeHeading: 'weightsTab.usage.removeHeading',
    removeNote: 'weightsTab.usage.removeNote',
    removeConfirm: 'weightsTab.usage.removeConfirm',
    removeCancel: 'weightsTab.usage.removeCancel',
    removed: 'weightsTab.usage.removed',
    addLabel: 'weightsTab.usage.addLabel',
    addGroupAria: 'weightsTab.usage.addGroupAria',
    addKeyAria: 'weightsTab.usage.addKeyAria',
    addKeyPlaceholder: 'weightsTab.usage.addKeyPlaceholder',
    addButton: 'weightsTab.usage.addButton',
    addTip: 'weightsTab.usage.addTip',
    added: 'weightsTab.usage.added',
    exists: 'weightsTab.usage.exists',
    revealed: 'weightsTab.usage.revealed',
    noKey: 'weightsTab.usage.noKey',
});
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
const GROUP_TITLE_PREFIX = 'weightsTab.groups';
const NAME_SEPARATOR = ', ';
const TITLE_SEPARATOR = '\n';

function usedByLine(usage)
{
    if (usage.engine)
    {
        return StudioText(Text.usedByScorer);
    }
    const shown = usage.names.slice(0, usageConfig.maxNames).join(NAME_SEPARATOR);
    const hidden = usage.names.length - usageConfig.maxNames;
    const names = hidden > 0
        ? StudioText(Text.andMore, {
            names: shown,
            count: hidden,
        })
        : shown;
    return StudioText(Text.usedBy, { names });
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
        Toast(StudioText(Text.refused, { key: id }));
        return;
    }
    ApplyWeightEdit(() =>
    {
        delete state.scoring[group][id];
    });
    RenderWeights();
    Toast(StudioText(Text.removed, { key: id }));
}

// A tag that exists but is hidden at 0 is shown again; any other existing weight is refused.
function revealExisting(group, key)
{
    if (group !== WeightGroup.tags)
    {
        Toast(StudioText(Text.exists, { key }));
        return false;
    }
    KeepTagShown(key);
    RenderWeights();
    Toast(StudioText(Text.revealed, { key }));
    return true;
}

/** Adds a weight with its starting entry; false when the key is blank or taken. */
export function AddWeight(group, id)
{
    const key = id.trim();
    if (!key)
    {
        Toast(StudioText(Text.noKey));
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
    Toast(StudioText(Text.added, { key }));
    return true;
}

async function confirmRemove(group, id)
{
    const confirmed = await ConfirmDeckChange(document, {
        heading: StudioText(Text.removeHeading, { key: id }),
        note: StudioText(Text.removeNote),
        confirmText: StudioText(Text.removeConfirm),
        cancelText: StudioText(Text.removeCancel),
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
    button.textContent = StudioText(Text.remove);
    button.title = StudioText(Text.removeTip, { key: id });
    button.setAttribute('aria-label', StudioText(Text.removeAria, { key: id }));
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
    select.setAttribute('aria-label', StudioText(Text.addGroupAria));
    for (const group of usageConfig.removableGroups)
    {
        const option = element(Tag.option);
        option.value = group;
        option.textContent = StudioText(`${GROUP_TITLE_PREFIX}.${group}`);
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
    label.textContent = StudioText(Text.addLabel);
    const list = element(Tag.datalist);
    list.id = ui.listId;
    const select = groupSelect(list);
    const input = element(Tag.input);
    input.id = ui.keyInputId;
    input.setAttribute('list', ui.listId);
    input.placeholder = StudioText(Text.addKeyPlaceholder);
    input.setAttribute('aria-label', StudioText(Text.addKeyAria));
    const add = element(Tag.button, ui.addButtonClass);
    add.type = BUTTON_TYPE;
    add.textContent = StudioText(Text.addButton);
    add.title = StudioText(Text.addTip);
    add.addEventListener(CLICK_EVENT, () => AddWeight(select.value, input.value));
    fillCandidates(list, select.value);
    row.append(label, select, input, add, list);
    container.append(row);
}
