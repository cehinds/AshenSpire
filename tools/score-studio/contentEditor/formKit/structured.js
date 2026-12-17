// Edit a private copy by parent and literal key. A dotted property or numeric
// object key can never redirect a write to another field.
import { Button, El, TextInput } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { WordsOf } from '../fileSections.js';
import { DomAttr, DomEvent, DomTag, InputType } from '../../studio/kit/dom.js';
import config from './structured.json' with { type: 'json' };

const { classes, words, space, separator } = config;
const hex = new RegExp(config.hex);
const nested = value => value !== null && typeof value === typeof {};

function keys(value, field)
{
    if (Array.isArray(value))
    {
        return [...value.keys()];
    }
    return Object.keys(value).filter(key =>
        !key.startsWith(config.skipPrefix) && !field.skipKeys?.includes(key));
}

function labelOf(parent, key)
{
    if (!Array.isArray(parent))
    {
        return WordsOf(key).trim() || key;
    }
    const value = parent[key];
    const heading = config.headings.map(name => value?.[name])
        .find(text => typeof text === typeof '' && text.trim());
    return [words.item, key + 1, heading].filter(Boolean).join(space);
}

function scalar(value)
{
    const type = config.types[typeof value];
    if (typeof value !== typeof '')
    {
        return { type };
    }
    if (hex.test(value))
    {
        return { type: config.color };
    }
    return { type, multiline: value.includes(config.line) || value.length >= config.multilineAt };
}

function countText(value, count)
{
    const { singleItem, singleField, items, fields } = words;
    const unit = Array.isArray(value)
        ? count === 1 ? singleItem : items
        : count === 1 ? singleField : fields;
    return [count, unit].join(space);
}

class StructuredEditor
{
    constructor(renderer, field, value, context)
    {
        this.renderer = renderer;
        this.field = field;
        this.root = structuredClone(value);
        this.context = context;
        this.expanded = new WeakSet();
        this.body = El(DomTag.Div, { className: classes.body });
        this.manage = field.allowRows && Array.isArray(value) && !field.readOnly;
    }

    Publish()
    {
        if (!this.field.readOnly)
        {
            this.context.onChange(structuredClone(this.root));
        }
    }

    Leaf(parent, key, path, full)
    {
        const held = parent[key];
        const name = path.join(separator);
        const label = El(DomTag.Span, {
            text: full ? path.slice(1).join(separator) : path.at(-1),
            className: classes.label,
            title: String(key),
        });
        let control = El(DomTag.Span, { text: words.unset, className: classes.count });
        if (held !== null && held !== undefined)
        {
            const field = { ...scalar(held), label: name };
            const generation = this.generation;
            const onChange = next =>
            {
                if (generation !== this.generation || this.field.readOnly)
                {
                    return;
                }
                parent[key] = next;
                this.Publish();
            };
            control = this.renderer.registry[field.type].Control(field, held, { onChange });
            const inputs = control.matches(config.inputs)
                ? [control]
                : control.querySelectorAll(config.inputs);
            for (const input of inputs)
            {
                input.setAttribute(DomAttr.ariaLabel, name);
                input.disabled = Boolean(this.field.readOnly);
            }
        }
        return El(DomTag.Div, { className: classes.line }, [label, control]);
    }

    Branch(value, path)
    {
        const entries = keys(value, this.field);
        const count = El(DomTag.Span, {
            className: classes.count,
            text: countText(value, entries.length),
        });
        const summary = El(DomTag.Summary, { text: path.at(-1) }, [count]);
        const group = El(DomTag.Details, { className: classes.branch }, [summary]);
        // Large tuning tables draw their subtrees only on demand.
        const expand = () =>
        {
            if (!group.open)
            {
                this.expanded.delete(value);
                return;
            }
            this.expanded.add(value);
            if (group.children.length === 1)
            {
                const empty = El(DomTag.Div, { className: classes.empty, text: words.empty });
                group.append(...(entries.length ? this.Rows(value, path) : [empty]));
            }
        };
        if (this.expanded.has(value))
        {
            group.open = true;
            expand();
        }
        group.addEventListener(DomEvent.Toggle, expand);
        return group;
    }

    Rows(parent, path, query = '')
    {
        const rows = [];
        for (const key of keys(parent, this.field))
        {
            const value = parent[key];
            const next = [...path, labelOf(parent, key)];
            if (query && nested(value))
            {
                rows.push(...this.Rows(value, next, query));
                continue;
            }
            const terms = [...next.slice(1), key, value];
            if (query && !terms.join(space).toLowerCase().includes(query))
            {
                continue;
            }
            const row = nested(value)
                ? this.Branch(value, next)
                : this.Leaf(parent, key, next, Boolean(query));
            if (this.manage && parent === this.root && !query)
            {
                rows.push(El(DomTag.Div, { className: classes.item }, [
                    row, this.Actions(key, next.at(-1)),
                ]));
            }
            else
            {
                rows.push(row);
            }
        }
        return rows;
    }

    Actions(index, name)
    {
        const rows = this.root;
        const action = (title, label, disabled, change) =>
        {
            const button = Button(label, this.renderer.classes.button, () =>
            {
                const focus = change();
                this.Publish();
                this.Draw();
                const actions = this.body.children[focus]?.children[1];
                (actions?.children[0] ?? this.add)?.focus();
            });
            button.disabled = disabled;
            button.setAttribute(DomAttr.ariaLabel, [title, name].join(space));
            return button;
        };
        const move = to =>
        {
            rows.splice(to, 0, ...rows.splice(index, 1));
            return to;
        };
        const clone = action(words.clone, words.clone, false, () =>
        {
            rows.splice(index + 1, 0, structuredClone(rows[index]));
            return index + 1;
        });
        const last = rows.length === 1 && this.field.rowTemplate === undefined;
        const remove = action(words.remove, words.remove, last, () =>
        {
            rows.splice(index, 1);
            return Math.min(index, rows.length - 1);
        });
        return El(DomTag.Div, { className: classes.actions }, [
            clone,
            action(words.up, words.upIcon, !index, () => move(index - 1)),
            action(words.down, words.downIcon, index === rows.length - 1, () => move(index + 1)),
            remove,
        ]);
    }

    Draw(query = '')
    {
        this.generation = Symbol();
        const rows = this.Rows(this.root, [this.field.label], query);
        const text = query ? words.noMatch : words.empty;
        this.body.replaceChildren(...(rows.length
            ? rows
            : [El(DomTag.Div, { text, className: classes.empty })]));
        if (this.add)
        {
            this.add.hidden = Boolean(query);
        }
    }

    Panel()
    {
        const panel = El(DomTag.Div, { className: classes.panel });
        const entries = keys(this.root, this.field);
        if (entries.length >= config.searchAt || entries.some(key => nested(this.root[key])))
        {
            const filter = TextInput('', text => this.Draw(text.trim().toLowerCase()), {
                className: this.renderer.classes.control,
                type: InputType.search,
            });
            filter.classList.add(classes.filter);
            filter.placeholder = words.filter;
            filter.setAttribute(DomAttr.ariaLabel, [words.filter, this.field.label].join(space));
            panel.append(filter);
        }
        panel.append(this.body);
        if (this.manage && this.field.rowTemplate !== undefined)
        {
            this.add = Button(words.add, this.renderer.classes.button, () =>
            {
                this.root.push(structuredClone(this.field.rowTemplate));
                this.Publish();
                this.Draw();
            });
            panel.append(this.add);
        }
        this.Draw();
        return panel;
    }
}

/** A fixed-shape JSON form. Only an explicitly configured list can change shape. */
export class StructuredRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        if (!nested(value))
        {
            return El(DomTag.Div, { className: classes.empty, text: words.unset });
        }
        return new StructuredEditor(this, field, value, context).Panel();
    }
}
