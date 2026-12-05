// The Triggers editor, bound to whichever record it edits (a card, a custom tag): one dense row
// per trigger, when · effect · amount · target, with Once and Per turn switches, tag filters and
// × to remove. + Add picks an event, then an effect from the Effects list. The binding says how
// a change reaches the record: { record, edit(change), announce(text), tagChoices() }.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { StatusChoices, TargetChoices } from './effectsViewModel.js';
import { FeatureChoices } from './featureChoices.js';
import { AddLink, MutedLine, ValueButton } from './inspectorUi.js';
import {
    AddTagFilter,
    AddTriggerTo,
    ClampTriggerCount,
    RemoveIfPredicate,
    RemoveTriggerEffect,
    RemoveTriggerFrom,
    SetTriggerCount,
    SetTriggerEvent,
    SetTriggerStatus,
    SetTriggerTarget,
    ToggleTriggerOnce,
    ToggleTriggerPerTurn,
} from './triggersEdits.js';
import { TriggerEventChoices, TriggerRows } from './triggersModel.js';

const { classes, tags, glyphs, attributes, effects, triggersSection } = inspector;
const { wordIds, tokens, pathSeparator, filterKindWordIds, filterLabelJoin } = triggersSection;

function triggerWords(wordId, wordTokens)
{
    return StudioText([triggersSection.textPath, wordId].join(pathSeparator), wordTokens);
}

function labelOf(choices, value)
{
    return choices.find((choice) => choice.value === value)?.label ?? String(value);
}

// Runs the edit and says what changed with an Undo; picking the value already set does nothing.
function change(binding, name, current, picked, run)
{
    if (picked.value === current)
    {
        return;
    }
    run();
    binding.announce(triggerWords(wordIds.changed, {
        [tokens.name]: name,
        [tokens.value]: picked.shown,
    }));
}

function pick(anchor, choices, current, onPick, placeholderId)
{
    ValuePicker(
        anchor,
        choices,
        current,
        onPick,
        { placeholder: triggerWords(placeholderId) },
    );
}

function addTrigger(binding, eventId, featureValue)
{
    const eventLabel = labelOf(TriggerEventChoices(), eventId);
    binding.edit((def) => AddTriggerTo(def, eventId, featureValue));
    binding.announce(triggerWords(wordIds.added, { [tokens.name]: eventLabel }));
}

// Step two of + Add: the effect, picked from the same list the Effects section offers.
function pickEffect(anchor, binding, eventId)
{
    const choices = FeatureChoices(triggersSection.addPrefixes);
    ValuePicker(
        anchor,
        choices,
        null,
        (featureValue) => addTrigger(binding, eventId, featureValue),
        {
            placeholder: triggerWords(wordIds.searchEffect),
            rank: RankFeatureChoices,
        },
    );
}

function addPicker(anchor, binding)
{
    pick(
        anchor,
        TriggerEventChoices(),
        null,
        (eventId) => pickEffect(anchor, binding, eventId),
        wordIds.searchEvent,
    );
}

function countChoices(count)
{
    const { min } = triggersSection.ranges[count.field];
    const choices = triggersSection.countValues
        .filter((value) => value >= min)
        .map((value) => (
            {
                value,
                label: String(value),
            }
        ));
    const listed = choices.some((choice) => choice.value === count.value);
    return listed
        ? choices
        : [...choices, { value: count.value, label: count.text }];
}

function eventButton(binding, row)
{
    const choices = TriggerEventChoices();
    return ValueButton(
        row.eventText,
        triggerWords(wordIds.eventTip),
        (anchor) => pick(
            anchor,
            choices,
            row.eventId,
            (eventId) => change(
                binding,
                row.eventText,
                row.eventId,
                {
                    value: eventId,
                    shown: labelOf(choices, eventId),
                },
                () => binding.edit((def) => SetTriggerEvent(def, row.index, eventId)),
            ),
            wordIds.searchEvent,
        ),
        true,
    );
}

function countButton(binding, row, part)
{
    const { count } = part;
    const tipId = count.field === effects.stacksField
        ? wordIds.stacksTip
        : wordIds.amountTip;
    const button = ValueButton(
        count.text,
        triggerWords(tipId),
        (anchor) => ValuePicker(
            anchor,
            countChoices(count),
            count.value,
            (typed) =>
            {
                const value = ClampTriggerCount(count.field, typed);
                change(
                    binding,
                    part.name,
                    count.value,
                    {
                        value,
                        shown: value,
                    },
                    () => binding.edit((def) => SetTriggerCount(def, row.index, part.doIndex, count.field, value)),
                );
            },
            {
                allowNumber: true,
                range: triggersSection.ranges[count.field],
                placeholder: triggerWords(wordIds.typeNumber),
            },
        ),
        true,
    );
    button.disabled = !count.editable;
    return button;
}

function statusButton(binding, row, part)
{
    const choices = StatusChoices();
    return ValueButton(
        part.name,
        triggerWords(wordIds.searchStatus),
        (anchor) => pick(
            anchor,
            choices,
            part.id,
            (status) => change(
                binding,
                part.name,
                part.id,
                {
                    value: status,
                    shown: labelOf(choices, status),
                },
                () => binding.edit((def) => SetTriggerStatus(def, row.index, part.doIndex, status)),
            ),
            wordIds.searchStatus,
        ),
        true,
    );
}

function nameNode(binding, row, part)
{
    return part.isStatus
        ? statusButton(binding, row, part)
        : El(tags.span, classes.lineValue, part.name);
}

function targetButton(binding, row, part)
{
    const choices = TargetChoices();
    return ValueButton(
        part.targetText,
        triggerWords(wordIds.targetTip),
        (anchor) => pick(
            anchor,
            choices,
            part.target,
            (target) => change(
                binding,
                part.name,
                part.target,
                {
                    value: target,
                    shown: labelOf(choices, target),
                },
                () => binding.edit((def) => SetTriggerTarget(def, row.index, part.doIndex, target)),
            ),
            wordIds.searchTarget,
        ),
        true,
    );
}

function effectNodes(binding, row, part)
{
    const nodes = [
        El(tags.span, classes.caret, effects.separator),
        nameNode(binding, row, part),
    ];
    if (part.count)
    {
        nodes.push(countButton(binding, row, part));
    }
    if (part.target !== null)
    {
        nodes.push(
            El(tags.span, classes.caret, effects.separator),
            targetButton(binding, row, part),
        );
    }
    return nodes;
}

function switchButton(labelId, tipId, isOn, toggle)
{
    const button = ValueButton(triggerWords(labelId), triggerWords(tipId), toggle);
    button.classList.toggle(triggersSection.onClass, isOn);
    button.setAttribute(attributes.ariaPressed, String(isOn));
    return button;
}

function removeButton(binding, row, run)
{
    const remove = El(tags.button, classes.remove, glyphs.remove);
    remove.title = triggerWords(wordIds.removeTip);
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        run();
        binding.announce(triggerWords(wordIds.removed, { [tokens.name]: row.eventText }));
    });
    return remove;
}

function lineNode(row)
{
    const line = El(tags.div, classes.effectRow);
    line.dataset[attributes.trigger] = String(row.index);
    return line;
}

// The first line: the event, its first effect and the trigger's own switches and remove.
function headLine(binding, row)
{
    const [first] = row.effects;
    const line = lineNode(row);
    line.append(
        eventButton(binding, row),
        ...(first
            ? effectNodes(binding, row, first)
            : []),
        El(tags.span, classes.grow),
        switchButton(
            wordIds.onceLabel,
            wordIds.onceTip,
            row.once,
            () => binding.edit((def) => ToggleTriggerOnce(def, row.index)),
        ),
        switchButton(
            wordIds.perTurnLabel,
            wordIds.perTurnTip,
            row.perTurn,
            () => binding.edit((def) => ToggleTriggerPerTurn(def, row.index)),
        ),
        removeButton(binding, row, () => binding.edit((def) => RemoveTriggerFrom(def, row.index))),
    );
    return line;
}

// One more line per further effect of the trigger, with its own remove.
function extraLine(binding, row, part)
{
    const line = lineNode(row);
    line.append(
        ...effectNodes(binding, row, part),
        El(tags.span, classes.grow),
        removeButton(binding, row, () => binding.edit((def) => RemoveTriggerEffect(def, row.index, part.doIndex))),
    );
    return line;
}

function filterKindChoices()
{
    return Object.keys(filterKindWordIds).map((kind) => (
        {
            value: kind,
            label: triggerWords(filterKindWordIds[kind]),
        }
    ));
}

// Step two of + Tag filter: the tag, from the binding's tag list.
function pickFilterTag(anchor, binding, row, kind)
{
    pick(
        anchor,
        binding.tagChoices(),
        null,
        (tag) => binding.edit((def) => AddTagFilter(def, row.index, kind, tag)),
        wordIds.searchTag,
    );
}

function filterChip(binding, row, filter)
{
    const label = [
        triggerWords(filterKindWordIds[filter.kind]),
        filter.tag,
    ].join(filterLabelJoin);
    const chip = ValueButton(
        label,
        triggerWords(wordIds.removeFilterTip),
        () => binding.edit((def) => RemoveIfPredicate(def, row.index, filter.position)),
    );
    return chip;
}

function addFilterButton(binding, row)
{
    return ValueButton(
        triggerWords(wordIds.addFilter),
        triggerWords(wordIds.addFilterTip),
        (anchor) => pick(
            anchor,
            filterKindChoices(),
            null,
            (kind) => pickFilterTag(anchor, binding, row, kind),
            wordIds.searchFilterKind,
        ),
    );
}

// The tag filters of one trigger, with the button that adds another.
function filterLine(binding, row)
{
    const line = lineNode(row);
    line.append(
        ...row.filters.map((filter) => filterChip(binding, row, filter)),
        addFilterButton(binding, row),
    );
    return line;
}

function rowNodes(binding, row)
{
    const [, ...rest] = row.effects;
    return [
        headLine(binding, row),
        filterLine(binding, row),
        ...rest.map((part) => extraLine(binding, row, part)),
    ];
}

/** The + Add link of a Triggers section for the binding. */
export function TriggersAddLink(binding)
{
    return AddLink(
        triggerWords(wordIds.add),
        triggerWords(wordIds.addTip),
        (anchor) => addPicker(anchor, binding),
    );
}

/** One line per trigger of the bound record (the extra effects and the tag filters included). */
export function TriggerRowNodes(binding)
{
    const list = TriggerRows(binding.record);
    if (!list.length)
    {
        return [MutedLine(triggerWords(wordIds.none))];
    }
    return list.flatMap((row) => rowNodes(binding, row));
}
