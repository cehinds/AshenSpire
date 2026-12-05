// Triggers (E6): the card's own triggers, one dense row each: when · effect · amount · target,
// with Once and Per turn switches and × to remove. + Add picks an event, then an effect from the
// Effects list. Every change goes to Studio as one undoable edit, like the Effects section.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { StatusChoices, TargetChoices } from './effectsViewModel.js';
import { FeatureChoices } from './featureChoices.js';
import { AddLink, EmptyLine, MutedLine, ToastWithUndo, ValueButton } from './inspectorUi.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { ClampTriggerCount, TriggerEdits } from './triggersEdits.js';
import { TriggerEventChoices, TriggerRows } from './triggersModel.js';

const { classes, tags, glyphs, attributes, effects, triggersSection } = inspector;
const { wordIds, tokens, pathSeparator } = triggersSection;

function triggerWords(wordId, wordTokens)
{
    return StudioText([triggersSection.textPath, wordId].join(pathSeparator), wordTokens);
}

function labelOf(choices, value)
{
    return choices.find((choice) => choice.value === value)?.label ?? String(value);
}

// Runs the edit and says what changed with an Undo; picking the value already set does nothing.
function change(name, current, picked, run)
{
    if (picked.value === current)
    {
        return;
    }
    run();
    ToastWithUndo(triggerWords(wordIds.changed, {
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

function addTrigger(card, eventId, featureValue)
{
    const eventLabel = labelOf(TriggerEventChoices(), eventId);
    TriggerEdits.add(card.id, eventId, featureValue);
    ToastWithUndo(triggerWords(wordIds.added, { [tokens.name]: eventLabel }));
}

// Step two of + Add: the effect, picked from the same list the Effects section offers.
function pickEffect(anchor, card, eventId)
{
    const choices = FeatureChoices(triggersSection.addPrefixes);
    ValuePicker(
        anchor,
        choices,
        null,
        (featureValue) => addTrigger(card, eventId, featureValue),
        {
            placeholder: triggerWords(wordIds.searchEffect),
            rank: RankFeatureChoices,
        },
    );
}

function addPicker(anchor, card)
{
    pick(
        anchor,
        TriggerEventChoices(),
        null,
        (eventId) => pickEffect(anchor, card, eventId),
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

function eventButton(card, row)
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
                row.eventText,
                row.eventId,
                {
                    value: eventId,
                    shown: labelOf(choices, eventId),
                },
                () => TriggerEdits.setEvent(card.id, row.index, eventId),
            ),
            wordIds.searchEvent,
        ),
        true,
    );
}

function countButton(card, row, part)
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
                    part.name,
                    count.value,
                    {
                        value,
                        shown: value,
                    },
                    () => TriggerEdits.setCount(card.id, row.index, part.doIndex, count.field, value),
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

function statusButton(card, row, part)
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
                part.name,
                part.id,
                {
                    value: status,
                    shown: labelOf(choices, status),
                },
                () => TriggerEdits.setStatus(card.id, row.index, part.doIndex, status),
            ),
            wordIds.searchStatus,
        ),
        true,
    );
}

function nameNode(card, row, part)
{
    return part.isStatus
        ? statusButton(card, row, part)
        : El(tags.span, classes.lineValue, part.name);
}

function targetButton(card, row, part)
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
                part.name,
                part.target,
                {
                    value: target,
                    shown: labelOf(choices, target),
                },
                () => TriggerEdits.setTarget(card.id, row.index, part.doIndex, target),
            ),
            wordIds.searchTarget,
        ),
        true,
    );
}

function effectNodes(card, row, part)
{
    const nodes = [
        El(tags.span, classes.caret, effects.separator),
        nameNode(card, row, part),
    ];
    if (part.count)
    {
        nodes.push(countButton(card, row, part));
    }
    if (part.target !== null)
    {
        nodes.push(
            El(tags.span, classes.caret, effects.separator),
            targetButton(card, row, part),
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

function removeButton(row, run)
{
    const remove = El(tags.button, classes.remove, glyphs.remove);
    remove.title = triggerWords(wordIds.removeTip);
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        run();
        ToastWithUndo(triggerWords(wordIds.removed, { [tokens.name]: row.eventText }));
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
function headLine(card, row)
{
    const [first] = row.effects;
    const line = lineNode(row);
    line.append(
        eventButton(card, row),
        ...(first
            ? effectNodes(card, row, first)
            : []),
        El(tags.span, classes.grow),
        switchButton(
            wordIds.onceLabel,
            wordIds.onceTip,
            row.once,
            () => TriggerEdits.toggleOnce(card.id, row.index),
        ),
        switchButton(
            wordIds.perTurnLabel,
            wordIds.perTurnTip,
            row.perTurn,
            () => TriggerEdits.togglePerTurn(card.id, row.index),
        ),
        removeButton(row, () => TriggerEdits.remove(card.id, row.index)),
    );
    return line;
}

// One more line per further effect of the trigger, with its own remove.
function extraLine(card, row, part)
{
    const line = lineNode(row);
    line.append(
        ...effectNodes(card, row, part),
        El(tags.span, classes.grow),
        removeButton(row, () => TriggerEdits.removeEffect(card.id, row.index, part.doIndex)),
    );
    return line;
}

function rowNodes(card, row)
{
    const [, ...rest] = row.effects;
    return [
        headLine(card, row),
        ...rest.map((part) => extraLine(card, row, part)),
    ];
}

/** Fills the Triggers section: the + Add link and chrome on the label, a row per trigger. */
export function FillTriggersSection(rows, label, card)
{
    if (!card)
    {
        rows.append(EmptyLine(StudioText(triggersSection.noCardText)));
        return;
    }
    const add = AddLink(
        triggerWords(wordIds.add),
        triggerWords(wordIds.addTip),
        (anchor) => addPicker(anchor, card),
    );
    DecorateSectionLabel(label, inspector.ids.triggers, card, [add]);
    const list = TriggerRows(card);
    list.forEach((row) => rows.append(...rowNodes(card, row)));
    if (!list.length)
    {
        rows.append(MutedLine(triggerWords(wordIds.none)));
    }
}
