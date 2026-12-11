// `sigilShape` draws the shape of a card mark: a textarea of SVG shapes, a footer-size preview,
// and a search over the icon library whose pick fills the shape. Pasted path data is wrapped as
// a path, and anything that is not plain shapes is refused and never written.
import { BuiltInIcons, IconMarkup } from '../../../../src/ui/components/cardIconGlyphs.js';
import { DomEvent, DomTag } from '../../studio/kit/dom.js';
import { El } from '../dom.js';
import { TextRenderer } from '../scalarRenderers.js';
import words from './sigilShape.json' with { type: 'json' };

const { classes, svg } = words;
const SAFE_MARKUP = new RegExp(svg.safeMarkup, 'i');
const UNSAFE_ATTRIBUTE = new RegExp(svg.unsafeAttribute, 'i');
const LIST_TYPE = 'list';
const SEARCH_TYPE = 'search';
let listCount = 0;

/** The markup a pasted shape means: path data becomes a path, shapes stay as written. */
export function SigilMarkup(text)
{
    const trimmed = String(text).trim();
    if (!trimmed || trimmed.startsWith(svg.markupStart))
    {
        return trimmed;
    }
    return `${svg.pathOpen}${trimmed.replaceAll(svg.quote, '')}${svg.pathClose}`;
}

/** True when the markup is plain SVG shapes with no script hooks. */
export function IsSafeSigilMarkup(markup)
{
    return SAFE_MARKUP.test(markup) && !UNSAFE_ATTRIBUTE.test(markup);
}

function previewHtml(markup, solid)
{
    const fill = solid
        ? svg.solidFill
        : svg.outlineFill;
    const stroke = solid
        ? svg.outlineFill
        : svg.solidFill;
    return `<svg viewBox="${svg.viewBox}" fill="${fill}" fill-rule="evenodd" stroke="${stroke}"`
        + ` stroke-width="${svg.strokeWidth}" stroke-linecap="round" stroke-linejoin="round">`
        + `${markup}</svg>`;
}

function libraryList(wrap)
{
    listCount += 1;
    const list = El(DomTag.DataList, { attributes: { id: `${words.listIdPrefix}${listCount}` } });
    for (const iconId of BuiltInIcons())
    {
        list.append(El(DomTag.Option, { attributes: { value: iconId } }));
    }
    wrap.append(list);
    return list.id;
}

export class SigilShapeRenderer extends TextRenderer
{
    Control(field, value, context)
    {
        const area = super.Control({ ...field, multiline: true }, value, context);
        area.rows = svg.rows;
        area.title = words.words.pathHint;
        const preview = El(DomTag.Span, { className: classes.preview });
        const refresh = (markup) =>
        {
            const solid = context.entryValue?.()?.solid === true;
            preview.innerHTML = previewHtml(markup, solid);
        };
        refresh(String(value ?? ''));
        const wrap = El(DomTag.Div, { className: classes.wrap }, [preview, area]);
        area.addEventListener(DomEvent.Input, () => this.Commit(field, area, context, refresh));
        wrap.append(this.Search(field, area, context, refresh, wrap));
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

    Search(field, area, context, refresh, wrap)
    {
        const search = El(DomTag.Input, {
            className: this.classes.control + ' ' + classes.search,
            attributes: {
                type: SEARCH_TYPE,
                list: libraryList(wrap),
                placeholder: words.words.searchPlaceholder,
                title: words.words.searchHint,
            },
        });
        search.addEventListener(DomEvent.Change, () =>
        {
            const markup = BuiltInIcons().includes(search.value)
                ? IconMarkup(search.value)
                : '';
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
