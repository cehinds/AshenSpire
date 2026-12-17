// `searchSelect`: one select-like button. Open, it shows a search box, an Enabled toggle and one
// toggle row per option; arrows, Enter and Esc work, and a press outside closes it. A field is a
// `multi` choice or a single one, over a source (`from`, labelKey, hintKey) or a point
// (`columns` and `rows`, stored as { x, y }).
import { DomEvent, DomTag, KeyName } from '../../studio/kit/dom.js';
import { El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import {
    FillWords,
    FilterOptions,
    ListIdsOf,
    ListValue,
    OptionsOfEntries,
    PointFromIds,
    PointIds,
    PointOptions,
    StepActive,
    ToggleIds,
    ValueText,
} from './searchSelectModel.js';
import words from './searchSelect.json' with { type: 'json' };

const { classes, attributes } = words;
const FIRST = 0;
const ONE = 1;
const PRESS_OPTIONS = { capture: true };
// Per field path: whether its panel is open, what was typed, and which row is active.
const sessions = new Map();
const enabledEmpty = new Set();
// The open panel hangs on the page body so no pane can clip it or cover it.
const shown = {
    panel: null,
    path: null,
};

function dropPanel()
{
    shown.panel?.remove();
    shown.panel = null;
    shown.path = null;
}

function sessionFor(path)
{
    if (!sessions.has(path))
    {
        sessions.set(path, {
            open: false,
            query: words.blank,
            active: words.none,
        });
    }

    return sessions.get(path);
}

function joinClasses(...names)
{
    return names.filter(Boolean).join(words.classJoin);
}

export class SearchSelectRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const model = this.Model(field, value, context);
        const session = sessionFor(context.path);
        if (!session.open && shown.path === context.path)
        {
            dropPanel();
        }
        const wrap = El(DomTag.Div, { className: classes.wrap }, [this.Button(model, session)]);
        if (session.open)
        {
            const panel = this.Panel(model, session, wrap);
            dropPanel();
            shown.panel = panel;
            shown.path = context.path;
            document.body.append(panel);
            this.Place(wrap, panel);
            this.ListenOutside(wrap, panel, session, context);
        }

        return wrap;
    }

    Model(field, value, context)
    {
        const isPoint = Boolean(field.columns);
        const options = isPoint
            ? PointOptions(field)
            : this.SourceOptions(field, context);
        const ids = options.map((option) => option.id);
        const chosen = isPoint
            ? PointIds(value)
            : this.ListIds(value);
        const write = (next) =>
        {
            context.onChange(isPoint
                ? PointFromIds(value ?? {}, next)
                : ListValue(next, ids, Boolean(field.multi)));
            context.refresh();
        };

        return {
            field,
            options,
            chosen,
            write,
            context,
            multi: Boolean(field.multi),
        };
    }

    SourceOptions(field, context)
    {
        if (field.options)
        {
            return field.options;
        }
        return OptionsOfEntries(context.items(field.from), field);
    }

    ListIds(value)
    {
        return ListIdsOf(value);
    }

    // The chosen option's icon, drawn from the shape markup a source entry carries.
    Icon(markup)
    {
        const svg = document.createElementNS(words.icon.namespace, words.icon.tag);
        svg.setAttribute(attributes.viewBox, words.icon.viewBox);
        svg.setAttribute(attributes.class, classes.icon);
        svg.innerHTML = markup;

        return svg;
    }

    Button(model, session)
    {
        const text = ValueText(model.options, model.chosen, model.field.offLabel);
        const chosenOption = model.options.find((option) => option.id === model.chosen[FIRST]);
        const button = El(DomTag.Button, {
            className: classes.button,
            text: FillWords(words.words.buttonTemplate, {
                text,
                caret: words.words.caret,
            }),
            attributes: {
                [attributes.type]: attributes.button,
                [attributes.expanded]: String(session.open),
            },
            on: {
                click: () =>
                {
                    session.open = !session.open;
                    model.context.refresh();
                },
            },
        });

        if (chosenOption?.icon)
        {
            button.prepend(this.Icon(chosenOption.icon));
        }

        return button;
    }

    Panel(model, session, wrap)
    {
        const enabled = this.IsEnabled(model);
        const list = El(DomTag.Div, {
            className: classes.list,
            attributes: { [attributes.role]: attributes.listbox },
        });
        const search = this.Search(model, session, list, enabled);
        const panel = El(DomTag.Div, { className: classes.panel }, [
            search,
            this.EnabledRow(model, session, enabled),
            list,
        ]);
        this.FillList(model, session, list, enabled);
        panel.addEventListener(DomEvent.KeyDown, (event) => this.OnKey(event, model, session, list));
        queueMicrotask(() => search.focus());

        return panel;
    }

    IsEnabled(model)
    {
        return model.chosen.length > FIRST || enabledEmpty.has(model.context.path);
    }

    Search(model, session, list, enabled)
    {
        const input = El(DomTag.Input, {
            className: classes.search,
            attributes: {
                [attributes.type]: attributes.search,
                [attributes.placeholder]: words.words.search,
            },
        });
        input.value = session.query;
        input.addEventListener(DomEvent.Input, () =>
        {
            session.query = input.value;
            session.active = words.none;
            this.FillList(model, session, list, this.IsEnabled(model));
        });

        return input;
    }

    EnabledRow(model, session, enabled)
    {
        return this.Row({
            label: words.words.enabled,
            hint: words.words.enabledHint,
            on: enabled,
            className: classes.enabledRow,
            pick: () =>
            {
                if (enabled)
                {
                    enabledEmpty.delete(model.context.path);
                    model.write([]);

                    return;
                }
                enabledEmpty.add(model.context.path);
                model.context.refresh();
            },
        });
    }

    FillList(model, session, list, enabled)
    {
        const shown = FilterOptions(model.options, session.query);
        const rows = shown.map((option, index) => this.Row({
            label: option.label,
            hint: option.hint,
            on: model.chosen.includes(option.id),
            icon: option.icon,
            className: joinClasses(
                classes.optionRow,
                index === session.active && classes.active,
                !enabled && classes.dim,
            ),
            pick: () => enabled && model.write(ToggleIds(model.chosen, option.id, model.multi)),
        }));
        list.replaceChildren(...(rows.length
            ? rows
            : [El(DomTag.Div, { className: classes.empty, text: words.words.empty })]));
        model.shown = shown;
    }

    Row({ label, hint, on, className, pick, icon })
    {
        const mark = El(DomTag.Span, {
            className: classes.mark,
            text: on
                ? words.words.on
                : words.words.off,
        });

        return El(DomTag.Div, {
            className: joinClasses(className, on && classes.chosen),
            title: hint,
            attributes: {
                [attributes.role]: attributes.option,
                [attributes.checked]: String(on),
            },
            on: { click: pick },
        }, [
            mark,
            ...(icon
                ? [this.Icon(icon)]
                : []),
            El(DomTag.Span, { text: label }),
        ]);
    }

    OnKey(event, model, session, list)
    {
        const count = model.shown?.length ?? FIRST;
        const step = {
            [KeyName.ArrowDown]: ONE,
            [KeyName.ArrowUp]: -ONE,
        }[event.key];
        if (step)
        {
            event.preventDefault();
            session.active = StepActive(session.active, step, count);
            this.FillList(model, session, list, this.IsEnabled(model));

            return;
        }
        if (event.key === KeyName.Enter && model.shown?.[session.active])
        {
            event.preventDefault();
            const option = model.shown[session.active];
            if (this.IsEnabled(model))
            {
                model.write(ToggleIds(model.chosen, option.id, model.multi));
            }

            return;
        }
        if (event.key === KeyName.Escape)
        {
            session.open = false;
            model.context.refresh();
        }
    }

    // The wrap is not in the page yet when the control is built, so it is placed a frame later.
    Place(wrap, panel)
    {
        panel.style.position = words.placement.position;
        requestAnimationFrame(() =>
        {
            const box = wrap.getBoundingClientRect();
            const room = window.innerHeight - box.bottom;
            const opensUp = panel.offsetHeight > room && box.top > room;
            const top = opensUp
                ? box.top - panel.offsetHeight - words.panelGapPx
                : box.bottom + words.panelGapPx;
            Object.assign(panel.style, {
                left: Math.max(0, Math.min(box.left, window.innerWidth - panel.offsetWidth)) + words.pixels,
                top: Math.max(0, top) + words.pixels,
                minWidth: box.width + words.pixels,
            });
        });
    }

    ListenOutside(wrap, panel, session, context)
    {
        const close = (event) =>
        {
            if (wrap.contains(event.target) || panel.contains(event.target))
            {
                return;
            }
            document.removeEventListener(DomEvent.PointerDown, close, PRESS_OPTIONS);
            session.open = false;
            context.refresh();
        };
        document.addEventListener(DomEvent.PointerDown, close, PRESS_OPTIONS);
    }
}
