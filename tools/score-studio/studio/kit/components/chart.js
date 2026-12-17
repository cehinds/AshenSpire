// tools/score-studio/studio/kit/components/chart.js — standalone Chart and ChartBarRow
// components backed by standalone `.html` partials.
import { EscapeHtml } from '../../studioCore.js';
import compConfig from './components.json' with { type: 'json' };
import { PARTIALS, RenderPartial } from '../partialView.js';
import {
    ClassNames,
    CommonAttrsHtml,
    JoinHtml,
} from './attrUtils.js';

const {
    classes: CLS,
    numbers: NUMS,
    tokens: TOKENS,
} = compConfig;

/** Standalone horizontal bar-chart row backed by `_ChartBarRow.html`. */
export function ChartBarRowHtml({
    label = TOKENS.empty,
    labelHtml = null,
    widthPct = NUMS.zero,
    barTitle = null,
    value = TOKENS.empty,
    valueHtml = null,
    className = null,
    style = null,
} = {})
{
    const clampedPct = Math.max(
        NUMS.minBarWidthPct,
        Math.min(NUMS.maxBarWidthPct, Number(widthPct) || NUMS.zero),
    );
    const fillStyle = `${TOKENS.styleWidthPrefix}${clampedPct}${TOKENS.percentSuffix}`;
    const valueSlot = valueHtml !== null && valueHtml !== undefined
        ? valueHtml
        : RenderPartial(PARTIALS.span, {
            attrs: TOKENS.empty,
            content: EscapeHtml(String(value)),
        });
    return RenderPartial(PARTIALS.chartBarRow, {
        attrs: CommonAttrsHtml({
            className: ClassNames(CLS.chartRow, className),
            style,
        }),
        label: labelHtml !== null && labelHtml !== undefined
            ? labelHtml
            : EscapeHtml(String(label)),
        barAttrs: CommonAttrsHtml({
            className: CLS.chartBar,
            title: barTitle,
        }),
        fillClass: CLS.chartFill,
        fillStyle,
        valueSlot,
    });
}

/** Standalone bar-chart container backed by `_Chart.html`. */
export function ChartHtml({
    rows = [],
    className = null,
    style = null,
    id = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.chart, className),
        style,
    });
    return RenderPartial(PARTIALS.chart, {
        attrs,
        rows: JoinHtml(rows),
    });
}
