// `sigilShape` draws the shape of a card mark: a textarea of SVG shapes, a footer-size preview,
// and a search over the icon library whose pick fills the shape. Pasted path data is wrapped as
// a path, and anything that is not plain shapes is refused and never written.
import {
    DomEvent,
    DomTag,
} from '../../studio/kit/dom.js';
import { El } from '../dom.js';
import { TextRenderer } from '../scalarRenderers.js';
import { ModuleSourceValue } from './moduleSource.js';
import words from './sigilShape.json' with { type: 'json' };

const { classes, svg } = words;
const PLACEHOLDER = (name) => words.placeholder.open + name + words.placeholder.close;

// Fills each {name} of a template with its value.
function fillTemplate(template, values)
{
    return Object.entries(values).reduce(
        (text, [name, value]) => text.replaceAll(PLACEHOLDER(name), value),
        template,
    );
}

const SAFE_MARKUP = new RegExp(svg.safeMarkup, svg.regexFlags);
const UNSAFE_ATTRIBUTE = new RegExp(svg.unsafeAttribute, svg.regexFlags);

/** The markup a pasted shape means: path data becomes a path, shapes stay as written. */
export function SigilMarkup(text)
{
    const trimmed = String(text).trim();
    if (!trimmed || trimmed.startsWith(svg.markupStart))
    {
        return trimmed;
    }
    return fillTemplate(
        svg.pathMarkup,
        { data: trimmed.replaceAll(svg.quote, '') },
    );
}

/** True when the markup is plain SVG shapes with no script hooks. */
export function IsSafeSigilMarkup(markup)
{
    return SAFE_MARKUP.test(markup) && !UNSAFE_ATTRIBUTE.test(markup);
}

function previewHtml(markup, solid)
{
    return fillTemplate(
        svg.previewMarkup,
        {
            markup,
            fill: solid
                ? svg.filled
                : svg.outline,
            stroke: solid
                ? svg.outline
                : svg.filled,
        },
    );
}

export class SigilShapeRenderer extends TextRenderer
{
    Control(field, value, context)
    {
        const area = super.Control({ ...field, multiline: true }, value, context);
        area.rows = Number(svg.rows);
        area.title = words.words.pathHint;
        const preview = El(DomTag.Span, { className: classes.preview });
        const refresh = (markup) =>
        {
            const solid = context.entryValue?.()?.[words.entryKeys.solid] === true;
            preview.innerHTML = previewHtml(markup, solid);
        };
        refresh(String(value ?? ''));
        const wrap = El(DomTag.Div, { className: classes.wrap }, [preview, area]);
        area.addEventListener(DomEvent.Input, () => this.Commit(field, area, context, refresh));
        wrap.append(this.Search(field, area, context, refresh));
        return wrap;
    }

    Commit(field, area, context, refresh)
    {
        const markup = SigilMarkup(area.value);
        const safe = IsSafeSigilMarkup(markup);
        area.classList.toggle(classes.invalid, !safe);
        if (!safe)
        {
            return;
        }
        refresh(markup);
        context.onChange(markup);
    }

    Search(field, area, context, refresh)
    {
        const search = El(DomTag.Input, {
            className: [this.classes.control, classes.search].join(words.classSeparator),
            attributes: {
                type: words.inputTypes.search,
                list: context.listId(field.suggest),
                placeholder: words.words.searchPlaceholder,
                title: words.words.searchHint,
            },
        });
        search.addEventListener(DomEvent.Change, () =>
        {
            const library = ModuleSourceValue(field.suggest) ?? {};
            const markup = library[search.value];
            if (!markup)
            {
                return;
            }
            area.value = markup;
            this.Commit(field, area, context, refresh);
        });
        return search;
    }
}
