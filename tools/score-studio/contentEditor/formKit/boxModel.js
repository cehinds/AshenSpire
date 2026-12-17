// `boxModel`: nested boxes (margin, padding, inset...) as one block. Each side shows its value as
// small text; a click edits it in place (Enter keeps, Esc cancels), and a click on a box label
// sets all four sides. A blank side shows the value it inherits, greyed.
import { DomEvent, DomTag } from '../../studio/kit/dom.js';
import { El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { GetFieldValue, SetFieldValue } from '../fieldPaths.js';
import { CommitAll, CommitSide, SideShown } from '../../engineAdapter.js';
import words from './boxModel.json' with { type: 'json' };
import ui from '../contentEditorUi.json' with { type: 'json' };
import { NormalizeDecimal } from './numberInput.js';

const { classes, keys, attributes } = words;
// The side or label being typed in: "layer|side", or "layer|all"; null when none.
const state = { editing: null };

function editKey(layer, part)
{
    return [layer.id, part].join(words.separator);
}

function joinClasses(...names)
{
    return names.filter(Boolean).join(words.classJoin);
}

export class BoxModelRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const root = value instanceof Object
            ? value
            : {};
        const sideKeys = {
            sides: field.sides,
            allKey: keys.all,
            modeKey: keys.mode,
            modeKeys: {},
        };
        const shown = field.layers.filter((layer) => this.IsShown(root, layer));
        const env = { field, root, sideKeys, context };
        let inner = El(DomTag.Div, { className: classes.core, text: words.words.core });
        for (const layer of [...shown].reverse())
        {
            inner = this.Box(env, layer, inner);
        }
        const unit = El(DomTag.Span, {
            className: classes.unit,
            text: words.unitText,
        });

        const wrap = El(DomTag.Div, { className: classes.wrap }, [inner, unit]);
        this.Size(wrap);

        return wrap;
    }

    Size(wrap)
    {
        const { geometry, vars, pixels } = words;
        const set = (name, value) => wrap.style.setProperty(name, value + pixels);
        set(vars.band, geometry.bandPx);
        set(vars.coreWidth, geometry.coreWidthPx);
        set(vars.coreHeight, geometry.coreHeightPx);
        const narrow = () =>
        {
            const width = wrap.getBoundingClientRect().width;
            const small = width > 0 && width < geometry.narrowBelowPx;
            set(vars.band, small
                ? geometry.minBandPx
                : geometry.bandPx);
        };
        requestAnimationFrame(narrow);
    }

    IsShown(root, layer)
    {
        return !layer.showWhen || Boolean(GetFieldValue(root, layer.showWhen));
    }

    Write(env, layer, box)
    {
        const next = structuredClone(env.root);
        SetFieldValue(next, layer.path, box);
        env.context.onChange(next);
        state.editing = null;
        env.context.refresh();
    }

    Box(env, layer, inner)
    {
        const stored = GetFieldValue(env.root, layer.path);
        const parts = [this.Label(env, layer, stored)];
        for (const side of env.field.sides)
        {
            parts.push(this.Side(env, layer, stored, side));
        }
        parts.push(inner);
        const box = El(DomTag.Div, {
            className: classes.box,
            attributes: {
                [attributes.layer]: layer.id,
            },
        }, parts);
        box.style.setProperty(attributes.tint, layer.tint);
        this.LinkHover(box, layer);

        return box;
    }

    LinkHover(box, layer)
    {
        const tell = (on) => () =>
        {
            window.dispatchEvent(new CustomEvent(words.events.hover, {
                detail: {
                    layer: layer.id,
                    on,
                },
            }));
        };
        box.addEventListener(DomEvent.PointerOver, tell(true));
        box.addEventListener(DomEvent.PointerOut, tell(false));
    }

    Label(env, layer, stored)
    {
        const key = editKey(layer, keys.editAll);
        if (state.editing === key)
        {
            return this.Input(env, words.blank, (text) =>
            {
                this.Write(env, layer, CommitAll(stored, text, env.sideKeys));
            }, classes.label);
        }

        return El(DomTag.Button, {
            className: classes.label,
            text: layer.label,
            title: words.words.labelHint,
            attributes: { [attributes.type]: words.attrValues.button },
            on: {
                click: () =>
                {
                    state.editing = key;
                    env.context.refresh();
                },
            },
        });
    }

    Side(env, layer, stored, side)
    {
        const key = editKey(layer, side);
        const place = words.sidePlaces[side];
        const shown = SideShown(stored, side, env.sideKeys, words.words.blankShown);
        if (state.editing === key)
        {
            return this.Input(env, shown.inherited ? words.blank : shown.text, (text) =>
            {
                this.Write(env, layer, CommitSide(stored, side, text, env.sideKeys));
            }, place);
        }

        return El(DomTag.Button, {
            className: joinClasses(classes.side, place, shown.inherited && classes.inherited),
            text: shown.text,
            title: words.words.sideHint,
            attributes: { [attributes.type]: words.attrValues.button },
            on: {
                click: () =>
                {
                    state.editing = key;
                    env.context.refresh();
                },
            },
        });
    }

    Input(env, start, commit, place)
    {
        const input = El(DomTag.Input, {
            className: joinClasses(classes.input, place),
            attributes: {
                [attributes.type]: words.inputType,
                [ui.formKit.numberInput.inputModeAttribute]: words.inputMode,
                [attributes.step]: words.step,
                [attributes.min]: words.min,
            },
        });
        input.value = start;
        let done = false;
        const finish = (keep) =>
        {
            if (done)
            {
                return;
            }
            done = true;
            if (keep)
            {
                commit(NormalizeDecimal(input.value, ui.formKit.numberInput));

                return;
            }
            state.editing = null;
            env.context.refresh();
        };
        input.addEventListener(DomEvent.KeyDown, (event) =>
        {
            if (event.key === words.keysNames.commit)
            {
                finish(true);
            }
            if (event.key === words.keysNames.cancel)
            {
                finish(false);
            }
        });
        input.addEventListener(DomEvent.Blur, () => finish(true));
        queueMicrotask(() => input.focus());

        return input;
    }
}
