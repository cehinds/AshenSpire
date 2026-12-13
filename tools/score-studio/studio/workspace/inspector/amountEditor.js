import { FormulaField } from '../quickControls/formula.js';
import { FORMULA_OF } from '../../../engineAdapter.js';
import { AttributeChoices } from '../../dynamicChoices.js';
import { DomEvent, DomTag, InputType, KeyName } from '../../kit/dom.js';
import { Button, Feedback, Field, Input, Report, Select } from '../authorControls.js';
import { El } from '../kit/el.js';
import { StatusChoices } from './effectsViewModel.js';
import config from './inspectorDesigner.json' with { type: 'json' };
import {
    AmountInputs,
    AmountOperations,
    AmountTemplate,
    AsFormula,
    CheckedAmount,
} from './amountModel.js';

const { words, classes, types } = config;
const describe = expression => JSON.stringify(expression, null, config.jsonSpaces);
const note = message => El(DomTag.Div, classes.note, message);

function dependencies(node, expression)
{
    const { text, reads } = AmountInputs(expression);
    node.replaceChildren(
        El(DomTag.Div, classes.tag, text),
        El(DomTag.Div, classes.title, words.inputs),
        ...(reads.length ? reads.map(note) : [note(words.noInputs)]),
    );
}

function inputFor(key, value)
{
    if (key === config.entityKey)
    {
        const choices = FORMULA_OF.map(id => ({
            value: id,
            label: config.entityNames[id] ?? id,
        }));
        return Select(choices, value);
    }
    const options = key === config.attributeKey
        ? AttributeChoices()
        : key === config.statusKey ? StatusChoices() : [];
    if (options.length)
    {
        if (!options.some(choice => choice.value === value))
        {
            options.push({ label: value, value });
        }
        return Select(options, value);
    }
    return Input(value, config.numericKeys.includes(key) ? InputType.number : InputType.text);
}

function accept(view, parsed)
{
    view.apply.disabled = true;
    view.inputs.replaceChildren();
    try
    {
        const value = CheckedAmount(view.source, parsed);
        view.parsed = value;
        view.apply.disabled = JSON.stringify(value) === JSON.stringify(view.original);
        Report(view.feedback, view.apply.disabled ? words.unchanged : '');
        dependencies(view.inputs, value);
    }
    catch (error)
    {
        Report(view.feedback, error.message, true);
    }
}

function typedField(view, target, key, label)
{
    const numeric = typeof target[key] === typeof 0;
    const input = numeric ? Input(target[key], InputType.number) : inputFor(key, target[key]);
    input.addEventListener(DomEvent.Input, () =>
    {
        target[key] = numeric && input.value !== '' ? Number(input.value) : input.value;
        view.raw.value = describe(view.current);
        accept(view, view.current);
    });
    return Field(label, input);
}

function buildFields(view)
{
    const { current } = view;
    if (Number.isFinite(current))
    {
        return [typedField(view, view, config.currentKey, words.input)];
    }
    const fields = config.fieldsOrder.filter(key => Object.hasOwn(current, key))
        .map(key => typedField(view, current, key, config.inputLabels[key]));
    current.args?.forEach((value, index) =>
    {
        if (Number.isFinite(value))
        {
            const label = [words.input, index + 1].join(config.space);
            fields.push(typedField(view, current.args, index, label));
        }
    });
    return fields;
}

function choose(view, value)
{
    view.current = value;
    view.raw.value = describe(value);
    view.guided.replaceChildren(...buildFields(view));
    accept(view, value);
}

function palette(view, binding)
{
    const choices = AmountOperations(binding);
    const initial = binding ? config.defaultInput : '';
    if (!binding)
    {
        choices.unshift({ value: '', label: words.active });
    }
    const picker = Select(choices, initial);
    const help = note('');
    function refresh()
    {
        const id = picker.value;
        help.textContent = choices.find(row => row.value === id)?.hint ?? '';
        choose(view, id ? AmountTemplate(id, view.original) : AsFormula(view.original));
    }
    picker.addEventListener(DomEvent.Change, refresh);
    refresh();
    return [Field(binding ? words.property : words.calculation, picker), help];
}

function readSource(view)
{
    view.apply.disabled = true;
    view.guided.replaceChildren();
    view.inputs.replaceChildren();
    try
    {
        accept(view, JSON.parse(view.raw.value));
    }
    catch (error)
    {
        Report(view.feedback, error.message, true);
    }
}

function apply(view)
{
    if (view.apply.disabled)
    {
        return;
    }
    try
    {
        if (JSON.stringify(view.source.read()) !== view.version)
        {
            throw new Error(words.stale);
        }
        const next = CheckedAmount(view.source, view.parsed);
        view.source.write(next);
        view.close();
    }
    catch (error)
    {
        Report(view.feedback, error.message, true);
    }
}

/** A local, cancellable draft. The same grammar checks guided edits and advanced JSON. */
export function AmountEditor(source, mode, close)
{
    const panel = El(DomTag.Div, classes.amountEdit);
    const inputs = El(DomTag.Div, classes.amountInfo);
    const cancel = Button(words.cancel, close, classes.button);
    const original = source.effect.amount;
    panel.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.key === KeyName.Escape)
        {
            event.stopPropagation();
            event.preventDefault();
            close();
        }
    });
    panel.append(El(DomTag.Div, classes.title, source.title));
    if (mode === types.inspect)
    {
        dependencies(inputs, original);
        panel.append(inputs, El(DomTag.Pre, classes.amountValue, describe(original)), cancel);
        return panel;
    }
    const view = {
        source,
        version: JSON.stringify(source.effect),
        close,
        original,
        inputs,
        raw: El(DomTag.TextArea, classes.source),
        guided: El(DomTag.Div, classes.editor),
        feedback: Feedback(),
        apply: Button(words.apply, () => apply(view), classes.primary),
    };
    const advanced = El(DomTag.Details, classes.scope);
    view.raw.spellcheck = false;
    view.raw.rows = config.expressionRows;
    view.raw.addEventListener(DomEvent.Input, () => readSource(view));
    const title = El(DomTag.Summary);
    title.textContent = words.raw;
    advanced.append(title, FormulaField(words.raw, view.raw));
    const actions = El(DomTag.Div, classes.actions);
    actions.append(view.apply, cancel);
    panel.append(note(words.authored));
    if (mode === types.fixed)
    {
        choose(view, config.fixedAmount);
    }
    else
    {
        const binding = mode === types.bind;
        panel.append(
            note(binding ? words.variableHint : words.formulaHint),
            ...palette(view, binding),
        );
    }
    panel.append(view.guided, advanced, inputs, view.feedback, actions);
    return panel;
}
