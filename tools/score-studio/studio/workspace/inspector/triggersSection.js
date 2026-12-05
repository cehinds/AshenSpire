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
const TRIGGERS_TEXT = 'workspaceInspector.triggers';
const NO_CARD_TEXT = 'workspaceInspector.basics.noCard';

function triggerWords(key, tokens)
{
    return StudioText(`${TRIGGERS_TEXT}.${key}`, tokens);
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
    ToastWithUndo(triggerWords('changed', {
        name,
        value: picked.shown,
    }));
}

function pick(anchor, choices, current, onPick, placeholderKey)
{
    ValuePicker(
        anchor,
        choices,
        current,
        onPick,
        { placeholder: triggerWords(placeholderKey) },
    );
}

function addTrigger(card, eventId, featureValue)
{
    const eventLabel = labelOf(TriggerEventChoices(), eventId);
    TriggerEdits.add(card.id, eventId, featureValue);
    ToastWithUndo(triggerWords('added', { name: eventLabel }));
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
            placeholder: triggerWords('searchEffect'),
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
        'searchEvent',
    );
}

function countChoices(count)
{
    const { min } = triggersSection.ranges[count.field];
    const choices = Array.from(
        { length: triggersSection.countMax - min + 1 },
        (unused, step) => (
            {
                value: min + step,
                label: String(min + step),
            }
        ),
    );
    return count.value > triggersSection.countMax
        ? [...choices, { value: count.value, label: count.text }]
        : choices;
}

function eventButton(card, row)
{
    const choices = TriggerEventChoices();
    return ValueButton(
        row.eventText,
        triggerWords('eventTip'),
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
            'searchEvent',
        ),
        true,
    );
}

function countButton(card, row)
{
    const { count } = row.effect;
    const tipKey = count.field === effects.stacksField
        ? 'stacksTip'
        : 'amountTip';
    const button = ValueButton(
        count.text,
        triggerWords(tipKey),
        (anchor) => ValuePicker(
            anchor,
            countChoices(count),
            count.value,
            (typed) =>
            {
                const value = ClampTriggerCount(count.field, typed);
                change(
                    row.effect.name,
                    count.value,
                    {
                        value,
                        shown: value,
                    },
                    () => TriggerEdits.setCount(card.id, row.index, count.field, value),
                );
            },
            {
                allowNumber: true,
                range: triggersSection.ranges[count.field],
                placeholder: triggerWords('typeNumber'),
            },
        ),
        true,
    );
    button.disabled = !count.editable;
    return button;
}

function statusButton(card, row)
{
    const choices = StatusChoices();
    return ValueButton(
        row.effect.name,
        triggerWords('searchStatus'),
        (anchor) => pick(
            anchor,
            choices,
            row.effect.id,
            (status) => change(
                row.effect.name,
                row.effect.id,
                {
                    value: status,
                    shown: labelOf(choices, status),
                },
                () => TriggerEdits.setStatus(card.id, row.index, status),
            ),
            'searchStatus',
        ),
        true,
    );
}

function nameNode(card, row)
{
    return row.effect.isStatus
        ? statusButton(card, row)
        : El(tags.span, classes.lineValue, row.effect.name);
}

function targetButton(card, row)
{
    const choices = TargetChoices();
    return ValueButton(
        row.effect.targetText,
        triggerWords('targetTip'),
        (anchor) => pick(
            anchor,
            choices,
            row.effect.target,
            (target) => change(
                row.effect.name,
                row.effect.target,
                {
                    value: target,
                    shown: labelOf(choices, target),
                },
                () => TriggerEdits.setTarget(card.id, row.index, target),
            ),
            'searchTarget',
        ),
        true,
    );
}

function effectNodes(card, row)
{
    if (!row.effect)
    {
        return [];
    }
    const nodes = [
        El(tags.span, classes.caret, effects.separator),
        nameNode(card, row),
    ];
    if (row.effect.count)
    {
        nodes.push(countButton(card, row));
    }
    if (row.effect.target !== null)
    {
        nodes.push(
            El(tags.span, classes.caret, effects.separator),
            targetButton(card, row),
        );
    }
    if (row.extra)
    {
        const more = El(tags.span, classes.muted, triggerWords('moreLabel', { count: row.extra }));
        more.title = triggerWords('moreTip', { count: row.extra });
        nodes.push(more);
    }
    return nodes;
}

function switchButton(labelKey, tipKey, isOn, toggle)
{
    const button = ValueButton(triggerWords(labelKey), triggerWords(tipKey), toggle);
    button.classList.toggle(triggersSection.onClass, isOn);
    button.setAttribute(attributes.ariaPressed, String(isOn));
    return button;
}

function removeButton(card, row)
{
    const remove = El(tags.button, classes.remove, glyphs.remove);
    remove.title = triggerWords('removeTip');
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        TriggerEdits.remove(card.id, row.index);
        ToastWithUndo(triggerWords('removed', { name: row.eventText }));
    });
    return remove;
}

function rowNode(card, row)
{
    const line = El(tags.div, classes.effectRow);
    line.dataset[attributes.trigger] = String(row.index);
    line.append(
        eventButton(card, row),
        ...effectNodes(card, row),
        El(tags.span, classes.grow),
        switchButton(
            'onceLabel',
            'onceTip',
            row.once,
            () => TriggerEdits.toggleOnce(card.id, row.index),
        ),
        switchButton(
            'perTurnLabel',
            'perTurnTip',
            row.perTurn,
            () => TriggerEdits.togglePerTurn(card.id, row.index),
        ),
        removeButton(card, row),
    );
    return line;
}

/** Fills the Triggers section: the + Add link and chrome on the label, a row per trigger. */
export function FillTriggersSection(rows, label, card)
{
    if (!card)
    {
        rows.append(EmptyLine(StudioText(NO_CARD_TEXT)));
        return;
    }
    const add = AddLink(
        triggerWords('add'),
        triggerWords('addTip'),
        (anchor) => addPicker(anchor, card),
    );
    DecorateSectionLabel(label, inspector.ids.triggers, card, [add]);
    const list = TriggerRows(card);
    list.forEach((row) => rows.append(rowNode(card, row)));
    if (!list.length)
    {
        rows.append(MutedLine(triggerWords('none')));
    }
}
