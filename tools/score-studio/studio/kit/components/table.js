// tools/score-studio/studio/kit/components/table.js — standalone Table, TableRow, TableCell,
// and TableHeaderCell components backed by standalone `.html` partials.
import { EscapeHtml } from '../../studioCore.js';
import compConfig from './components.json' with { type: 'json' };
import { PARTIALS, RenderPartial } from '../partialView.js';
import {
    AttrHtml,
    ClassNames,
    CommonAttrsHtml,
    JoinHtml,
} from './attrUtils.js';

const {
    attrs: ATTRS,
    classes: CLS,
    tokens: TOKENS,
} = compConfig;

/** Standalone `<th>` cell backed by `_TableHeaderCell.html`. */
export function TableHeaderCellHtml({
    label = null,
    html = null,
    className = null,
    style = null,
} = {})
{
    const attrs = CommonAttrsHtml({ className, style });
    const content = html !== null && html !== undefined
        ? html
        : EscapeHtml(label ?? TOKENS.empty);
    return RenderPartial(PARTIALS.tableHeaderCell, { attrs, content });
}

/** Standalone `<td>` cell backed by `_TableCell.html`. */
export function TableCellHtml({
    text = null,
    html = null,
    colspan = null,
    className = null,
    style = null,
    data = null,
} = {})
{
    const attrs = JoinHtml([
        CommonAttrsHtml({ className, style, data }),
        AttrHtml(ATTRS.colspan, colspan),
    ]);
    const content = html !== null && html !== undefined
        ? html
        : EscapeHtml(text ?? TOKENS.empty);
    return RenderPartial(PARTIALS.tableCell, { attrs, content });
}

/** Standalone `<tr>` row backed by `_TableRow.html`. */
export function TableRowHtml({
    cells = [],
    className = null,
    style = null,
    data = null,
} = {})
{
    const attrs = CommonAttrsHtml({ className, style, data });
    return RenderPartial(PARTIALS.tableRow, {
        attrs,
        cells: JoinHtml(cells),
    });
}

/** Standalone `<table class="sys-table">` partial backed by `_Table.html`. */
export function TableHtml({
    headers = [],
    rows = [],
    id = null,
    bodyId = null,
    className = null,
    style = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.table, className),
        style,
    });
    const renderedHeaders = headers.map(hdr => (
        typeof hdr === 'string'
            ? TableHeaderCellHtml({ label: hdr })
            : TableHeaderCellHtml(hdr)
    ));
    return RenderPartial(PARTIALS.table, {
        attrs,
        headers: JoinHtml(renderedHeaders),
        bodyAttrs: AttrHtml(ATTRS.id, bodyId),
        rows: JoinHtml(rows),
    });
}
