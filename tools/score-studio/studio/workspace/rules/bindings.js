import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Feedback, Field, Group, Input, Report, Select } from '../authorControls.js';
import author from '../authoring.json' with { type: 'json' };
import config from './debug.json' with { type: 'json' };
import { Highlight } from './syntax.js';

const { words, styles } = config;

function collect(
    expression,
    path,
    paths,
)
{
    if (path.length)
    {
        paths.push({ path, expression });
    }
    if (Array.isArray(expression?.args))
    {
        expression.args.forEach((arg, index) =>
            collect(
                arg,
                [
                    ...path,
                    config.args,
                    index,
                ],
                paths,
            )
        );
    }
    if (expression && Object.hasOwn(expression, config.base))
    {
        collect(
            expression.base,
            [...path, config.base],
            paths,
        );
    }
}

/**
 * Expand one stored expression to plain game data. No editor identifiers survive expansion.
 * @param {object} binding Captured formula with one optional parameter.
 * @param {number|object} value Argument expression.
 * @returns {object|number} Independent numeric expression.
 */
export function Expand(binding, value)
{
    const body = structuredClone(binding.body);
    if (binding.argument)
    {
        const path = binding.argument;
        const parent = path.slice(0, -1).reduce((item, key) => item[key], body);
        parent[path.at(-1)] = structuredClone(value);
    }
    return body;
}

function bindingRow(
    form,
    name,
    binding,
)
{
    const title = name + (binding.argument
        ? words.functionInput
        : '');
    const example = Expand(binding, words.argumentHelp);
    const apply = Button(words.useBinding, () =>
    {
        const result = Expand(binding, form.expression);
        form.replace(result);
    });
    apply.disabled = Boolean(binding.argument && !form.valid);
    const remove = Button(words.clearBinding, () =>
    {
        form.view.bindings.delete(name);
        form.drawBindings();
    });
    const item = El(DomTag.Div, styles.grid);
    item.append(
        Group(
            El(
                DomTag.Strong,
                '',
                title,
            ),
            apply,
            remove,
        ),
        Highlight(JSON.stringify(
            example,
            null,
            author.indent,
        )),
    );
    return item;
}

function saveBinding(form, fields)
{
    const { bindings } = form.view;
    const name = fields.name.value.trim();
    if (!name || bindings.has(name))
    {
        Report(
            fields.feedback,
            name
                ? words.duplicate
                : words.localEmpty,
            true,
        );
        return;
    }
    const argument = fields.paths.get(fields.pick.value);
    bindings.set(name, { argument, body: structuredClone(form.expression) });
    fields.name.value = '';
    Report(fields.feedback, words.named);
    form.drawBindings();
}

function argumentsOf(form, fields)
{
    const paths = [];
    if (form.valid)
    {
        collect(
            form.expression,
            [],
            paths,
        );
    }
    fields.paths = new Map(paths.map(entry => [entry.path.join(config.path), entry.path]));
    const options = paths.map(({ path, expression }) =>
    {
        const value = path.join(config.path);
        return { value, label: [value, expression?.f ?? expression].join(author.arrow) };
    });
    options.unshift({ value: '', label: words.constant });
    const previous = fields.pick?.value;
    fields.pick = Select(
        options,
        fields.paths.has(previous)
            ? previous
            : '',
    );
    fields.pick.disabled = !paths.length;
    fields.selector.replaceChildren(Field(words.argument, fields.pick));
}

/**
 * Store definitions only for this draft editor. Insertions never share mutable state.
 * @param {object} form Formula panel state and callbacks.
 * @returns {HTMLElement} Local definitions and insertion controls.
 */
export function Bindings(form)
{
    form.view.bindings ??= new Map();
    const panel = El(DomTag.Details, styles.library);
    const fields = {
        name: Input(''),
        selector: El(DomTag.Div),
        feedback: Feedback(),
    };
    const save = Button(words.saveBinding, () => saveBinding(form, fields));
    const list = El(DomTag.Div, styles.grid);
    form.drawBindings = () =>
    {
        save.disabled = !form.valid;
        argumentsOf(form, fields);
        const rows = [...form.view.bindings].map(([name, entry]) =>
            bindingRow(
                form,
                name,
                entry,
            )
        );
        list.replaceChildren(...rows);
    };
    return bindingPanel({
        panel,
        fields,
        save,
        list,
    });
}

function bindingPanel({
    panel,
    fields,
    save,
    list,
})
{
    panel.append(
        El(
            DomTag.Summary,
            '',
            words.formulaScope,
        ),
        El(
            DomTag.Div,
            styles.small,
            words.bindingHelp,
        ),
        Group(
            Field(words.localName, fields.name),
            fields.selector,
            save,
        ),
        fields.feedback,
        list,
    );
    return panel;
}
