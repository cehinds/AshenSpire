// The inputs of the Deck rules block: a number row with its reset, and the allowed classes.
import rulesTable from './deckRules.json' with { type: 'json' };
import { StudioText } from './studioText.js';
import { MIN_LIMIT, RuleField } from './deckRulesModel.js';

const {
    classes,
    fields,
} = rulesTable;
const ElementTag = Object.freeze({
    div: 'div',
    label: 'label',
    input: 'input',
    span: 'span',
    button: 'button',
});
const NUMBER_TYPE = 'number';
const CHECKBOX_TYPE = 'checkbox';
const ARIA_INVALID = 'aria-invalid';
const RESET_FIELD = 'resetField';
const RULE_FIELD = 'ruleField';

export const FieldData = Object.freeze({
    resetField: RESET_FIELD,
    ruleField: RULE_FIELD,
    rarity: 'rarity',
    classId: 'classId',
});

/** An element with a class and text. */
export function RuleNode(documentRef, tag, className = '', text = '')
{
    const created = documentRef.createElement(tag);
    created.className = className;
    created.textContent = text;
    return created;
}

function resetButton(documentRef, field, rarity)
{
    const button = RuleNode(documentRef, ElementTag.button, classes.reset, rulesTable.resetMark);
    button.type = ElementTag.button;
    button.dataset[FieldData.resetField] = field;
    if (rarity)
    {
        button.dataset[FieldData.rarity] = rarity;
    }
    return button;
}

/** One number row: label, input and reset; the row's field (and rarity) ride on the data. */
export function CreateNumberRow(documentRef, spec)
{
    const {
        id,
        field,
        rarity,
        labelKey,
        labelTokens,
    } = spec;
    const label = RuleNode(
        documentRef,
        ElementTag.label,
        classes.field,
        StudioText(labelKey, labelTokens),
    );
    const input = documentRef.createElement(ElementTag.input);
    input.type = NUMBER_TYPE;
    input.min = String(MIN_LIMIT);
    input.id = id;
    input.dataset[FieldData.ruleField] = field;
    if (rarity)
    {
        input.dataset[FieldData.rarity] = rarity;
    }
    const reset = resetButton(documentRef, field, rarity);
    label.append(input, reset);
    return {
        label,
        input,
        reset,
        field,
        rarity,
    };
}

/**
 * Shows one row: value is the deck's own number (blank when it takes the default), placeholder
 * the default; the reset shows only while the deck overrides.
 */
export function PaintNumberRow(row, shown)
{
    const {
        value,
        placeholder,
        overridden,
        resetTip,
    } = shown;
    row.input.value = value === undefined
        ? rulesTable.noLimit
        : String(value);
    row.input.placeholder = placeholder ?? StudioText('gallery.deckRules.anyPlaceholder');
    row.reset.hidden = !overridden;
    row.reset.title = resetTip;
    row.label.classList.toggle(classes.overridden, overridden);
}

/** Marks a row's input as the one a problem message is about. */
export function MarkInvalid(row, invalid)
{
    row.input.classList.toggle(classes.invalid, invalid);
    if (invalid)
    {
        row.input.setAttribute(ARIA_INVALID, String(invalid));
        return;
    }
    row.input.removeAttribute(ARIA_INVALID);
}

/** The allowed classes box: a caption, one tick per class, and a reset. */
export function PaintClassBox(documentRef, box, shown)
{
    const {
        options,
        allowed,
        overridden,
        resetTip,
    } = shown;
    box.replaceChildren(
        RuleNode(documentRef, ElementTag.span, '', StudioText('gallery.deckRules.classes')),
    );
    for (const option of options)
    {
        const label = RuleNode(documentRef, ElementTag.label, '', option.name);
        const tick = documentRef.createElement(ElementTag.input);
        tick.type = CHECKBOX_TYPE;
        tick.id = `${fields.classPrefix}${option.id}`;
        tick.dataset[FieldData.classId] = option.id;
        tick.checked = allowed.includes(option.id);
        label.prepend(tick);
        box.append(label);
    }
    const reset = resetButton(documentRef, RuleField.allowedClasses);
    reset.hidden = !overridden;
    reset.title = resetTip;
    box.append(reset);
}

/** The ids of the ticked classes, in the box's order. */
export function TickedClassIds(box)
{
    return [...box.querySelectorAll(`input[type=${CHECKBOX_TYPE}]:checked`)]
        .map(tick => tick.dataset[FieldData.classId]);
}
