// One effect, as the mockup's effectRow draws it: name, count, target, then the multiplier and
// points at the right, and × to remove. Clicking the row (not a button) unfolds every option.
// Name, count and target edit the card through Studio; the multiplier and points are Studio's
// own score and show disabled, with the reason as their tip.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { MakeActivatable } from '../kit/activatable.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { WarningChip } from './warningChip.js';
import { LockedButton as lockedButton, ToastWithUndo, ValueButton } from './inspectorUi.js';
import { MultiplierText, StatusChoices, TargetChoices } from './effectsViewModel.js';
import { ClampCount, FeatureEdits } from './featureEdits.js';
import { OpenEffectKey, ShownParts, ToggleOpenEffect } from './inspectorState.js';

const { classes, tags, glyphs, attributes, effects } = inspector;
const EFFECTS_TEXT = 'workspaceInspector.effects';
const BUTTON_SELECTOR = 'button';
const PART = Object.freeze({
    target: 'target',
    multiplier: 'multiplier',
    points: 'points',
});

// The dropdown button of an editable value, with its caret.
function valueButton(text, title, open)
{
    return ValueButton(text, title, open, true);
}

function effectsWords(key, tokens)
{
    return StudioText(`${EFFECTS_TEXT}.${key}`, tokens);
}

function countChoices(row)
{
    const { min } = effects.ranges[row.count.field];
    const choices = Array.from(
        { length: effects.countMax - min + 1 },
        (unused, step) => (
            {
                value: min + step,
                label: String(min + step),
            }
        ),
    );
    return row.count.value > effects.countMax
        ? [...choices, { value: row.count.value, label: row.count.text }]
        : choices;
}

function labelOf(choices, value)
{
    return choices.find((choice) => choice.value === value)?.label ?? value;
}

// Runs the edit, then says what changed with an Undo. Picking the value already set does nothing.
function edit(row, words, change)
{
    if (change.value === change.current)
    {
        return;
    }
    change.run();
    ToastWithUndo(effectsWords(words, { name: row.name, value: change.shown }));
}

function statusPicker(card, row)
{
    const choices = StatusChoices().map((choice) => (
        {
            ...choice,
            drag: {
                kind: effects.kinds.status,
                id: choice.value,
            },
        }
    ));
    return (anchor) => ValuePicker(
        anchor,
        choices,
        row.id,
        (status) => edit(row, 'status', {
            current: row.id,
            value: status,
            shown: labelOf(choices, status),
            run: () => FeatureEdits.setStatus(card.id, row.index, status),
        }),
        { placeholder: effectsWords('searchStatus') },
    );
}

function countPicker(card, row)
{
    const { field } = row.count;
    return (anchor) => ValuePicker(
        anchor,
        countChoices(row),
        row.count.value,
        (typed) =>
        {
            const value = ClampCount(field, typed);
            edit(row, field, {
                current: row.count.value,
                value,
                shown: value,
                run: () => FeatureEdits.setCount(card.id, row.index, field, value),
            });
        },
        {
            allowNumber: true,
            range: effects.ranges[field],
            placeholder: effectsWords('typeNumber'),
        },
    );
}

function targetPicker(card, row)
{
    const choices = TargetChoices();
    return (anchor) => ValuePicker(
        anchor,
        choices,
        row.target,
        (target) => edit(row, 'target', {
            current: row.target,
            value: target,
            shown: labelOf(choices, target),
            run: () => FeatureEdits.setTarget(card.id, row.index, target),
        }),
        { placeholder: effectsWords('searchTarget') },
    );
}

function pickerOf(card, row)
{
    return {
        name: statusPicker(card, row),
        count: row.count
            ? countPicker(card, row)
            : null,
        target: targetPicker(card, row),
    };
}

function whyLocked(nameKey, reason)
{
    return {
        name: effectsWords(`details.${nameKey}`),
        reason,
    };
}

function nameButton(row, picker)
{
    if (row.kind !== effects.kinds.status)
    {
        return lockedButton(
            row.name,
            effectsWords('nameLockedTip', { name: row.name }),
            {
                name: row.name,
                reason: effectsWords('nameLockedReason'),
            },
        );
    }
    return valueButton(row.name, effectsWords('nameTip', { name: row.name }), picker.name);
}

function countButton(row, picker)
{
    if (!row.count.editable)
    {
        const tip = effectsWords('formulaTip');
        return lockedButton(row.count.text, tip, whyLocked(row.count.field, tip));
    }
    const tipKey = row.count.field === effects.stacksField
        ? 'stacksTip'
        : 'amountTip';
    return valueButton(row.count.text, effectsWords(tipKey), picker.count);
}

function multiplierButton(row)
{
    const tip = effectsWords('multiplierTip');
    return lockedButton(MultiplierText(row.multiplier), tip, whyLocked(PART.multiplier, tip));
}

function pointsButton(row)
{
    const tip = effectsWords('pointsTip', { why: row.points.tip });
    const button = lockedButton(row.points.text, tip, whyLocked(PART.points, tip));
    button.classList.add(classes.pts);
    return button;
}

function removeButton(card, row)
{
    const remove = El(tags.button, classes.remove, glyphs.remove);
    remove.title = effectsWords('removeTip');
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        FeatureEdits.removeEffect(card.id, row.index);
        ToastWithUndo(effectsWords('removed', { name: row.name }));
    });
    return remove;
}

function summaryLine(card, row, picker)
{
    const line = El(tags.div, classes.effectRow);
    line.dataset[attributes.effect] = String(row.index);
    line.title = row.tip;
    line.append(nameButton(row, picker));
    if (row.count)
    {
        line.append(countButton(row, picker));
    }
    const shown = ShownParts(inspector.ids.effects);
    if (row.target !== null && shown.includes(PART.target))
    {
        line.append(
            El(tags.span, classes.caret, effects.separator),
            valueButton(row.targetText, effectsWords('targetTip'), picker.target),
        );
    }
    if (row.warning)
    {
        line.append(WarningChip(row.warning));
    }
    line.append(El(tags.span, classes.grow));
    if (shown.includes(PART.multiplier))
    {
        line.append(multiplierButton(row));
    }
    if (shown.includes(PART.points))
    {
        line.append(pointsButton(row));
    }
    line.append(removeButton(card, row));
    return line;
}

function detailField(label, button)
{
    const field = El(tags.div, classes.effectField);
    field.append(El(tags.span, classes.key, label), button);
    return field;
}

// Duration, Trigger and Condition: an effect holds none of them, so each shows what applies
// and why it cannot be changed here.
function fixedFields(row)
{
    const kindKey = row.kind === effects.kinds.status
        ? 'Status'
        : 'Effect';
    return effects.fixedDetails.map((id) =>
    {
        const tip = effectsWords(`fixed.${id}Tip`);
        const value = effectsWords(`fixed.${id}${kindKey}`);
        return detailField(
            effectsWords(`details.${id}`),
            lockedButton(value, tip, whyLocked(id, tip)),
        );
    });
}

function detailsOf(row, picker)
{
    const box = El(tags.div, classes.effectDetails);
    const label = (key) => effectsWords(`details.${key}`);
    const kindKey = row.kind === effects.kinds.status
        ? 'status'
        : 'effect';
    box.append(detailField(label(kindKey), nameButton(row, picker)));
    if (row.count)
    {
        box.append(detailField(label(row.count.field), countButton(row, picker)));
    }
    if (row.target !== null)
    {
        box.append(detailField(
            label('target'),
            valueButton(row.targetText, effectsWords('targetTip'), picker.target),
        ));
    }
    box.append(
        detailField(label('multiplier'), multiplierButton(row)),
        detailField(label('points'), pointsButton(row)),
        ...fixedFields(row),
        El(tags.div, classes.effectMath, row.points.tip),
    );
    return box;
}

function openKeyOf(card, row)
{
    return `${card.id}${effects.keySeparator}${row.index}`;
}

/** The row for one effect; it is wrapped with its details while it is the unfolded one. */
export function EffectRowNode(card, row)
{
    const picker = pickerOf(card, row);
    const line = MakeActivatable(summaryLine(card, row, picker));
    const key = openKeyOf(card, row);
    const isOpen = OpenEffectKey() === key;
    line.classList.toggle(classes.open, isOpen);
    line.addEventListener(DomEvent.Click, (event) =>
    {
        if (event.target.closest(BUTTON_SELECTOR))
        {
            return;
        }
        ToggleOpenEffect(key);
    });
    if (!isOpen)
    {
        return line;
    }
    const wrap = El(tags.div, classes.effectWrap);
    wrap.append(line, detailsOf(row, picker));
    return wrap;
}
