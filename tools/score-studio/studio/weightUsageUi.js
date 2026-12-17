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
import {
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
} from './kit/dom.js';

const ui = usageConfig.ui;
const uiCfg = usageConfig.uiConfig;
const usageText = TextGroup(uiCfg.usageTextGroup);
const groupTitleText = TextGroup(uiCfg.groupTitleTextGroup);
const NAME_SEPARATOR = uiCfg.nameSeparator;
const TITLE_SEPARATOR = uiCfg.titleSeparator;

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
    const button = element(DomTag.Button, ui.removeClass);
    button.type = InputType.button;
    button.textContent = usageText.remove();
    button.title = usageText.removeTip({ key: id });
    button.setAttribute(DomAttr.ariaLabel, usageText.removeAria({ key: id }));
    button.addEventListener(DomEvent.Click, () => confirmRemove(group, id));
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
        const option = element(DomTag.Option);
        option.value = id;
        return option;
    }));
}

function groupSelect(list)
{
    const select = element(DomTag.Select);
    select.id = ui.groupSelectId;
    select.setAttribute(DomAttr.ariaLabel, usageText.addGroupAria());
    for (const group of usageConfig.removableGroups)
    {
        const option = element(DomTag.Option);
        option.value = group;
        option.textContent = groupTitleText(group);
        select.append(option);
    }
    select.addEventListener(DomEvent.Change, () => fillCandidates(list, select.value));
    return select;
}

/** The one dense row that adds a weight: a group, a key picker with free typing, and Add. */
export function RenderAddWeightRow(container)
{
    const row = element(DomTag.Div, ui.addRowClass);
    row.id = ui.addId;
    const label = element(DomTag.Span, ui.addLabelClass);
    label.textContent = usageText.addLabel();
    const list = element(DomTag.DataList);
    list.id = ui.listId;
    const select = groupSelect(list);
    const input = element(DomTag.Input);
    input.id = ui.keyInputId;
    input.setAttribute('list', ui.listId);
    input.placeholder = usageText.addKeyPlaceholder();
    input.setAttribute(DomAttr.ariaLabel, usageText.addKeyAria());
    const add = element(DomTag.Button, ui.addButtonClass);
    add.type = InputType.button;
    add.textContent = usageText.addButton();
    add.title = usageText.addTip();
    add.addEventListener(DomEvent.Click, () => AddWeight(select.value, input.value));
    fillCandidates(list, select.value);
    row.append(label, select, input, add, list);
    container.append(row);
}
