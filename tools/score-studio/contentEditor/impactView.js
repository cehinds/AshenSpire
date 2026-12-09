// Render helpers of the Balance impact panel: tier crossings and old-to-new tables.
// Every word, class and limit comes from balanceImpact.json.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { El } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';

const FORMAT_NUMBER = 'number';
const FORMAT_RANK = 'rank';
const UNRANKED = 0;

function formatNumber(value, config)
{
    return String(Number(value.toFixed(config.decimals)));
}

function rankText(value, config)
{
    return value === UNRANKED
        ? config.rankText.unranked
        : FillTemplate(config.rankText.ranked, { rank: value });
}

const FORMATTERS = {
    [FORMAT_NUMBER]: formatNumber,
    [FORMAT_RANK]: rankText,
};

// One metric value as shown; a missing value (a new or removed entry) shows the "none" mark.
export function FormatMetric(metric, value, config)
{
    if (value === undefined || value === null)
    {
        return config.text.none;
    }
    const formatter = FORMATTERS[config.metrics[metric].format];
    return formatter
        ? formatter(value, config)
        : String(value);
}

function moreLine(hidden, config)
{
    if (hidden <= 0)
    {
        return null;
    }
    const text = FillTemplate(config.text.more, { count: hidden });
    return El(DomTag.Div, { className: config.classes.more, text });
}

function deltaOf(metric, before, after, config)
{
    const isNumber = config.metrics[metric].format === FORMAT_NUMBER;
    if (!isNumber || typeof before !== 'number' || typeof after !== 'number' || before === after)
    {
        return null;
    }
    const delta = after - before;
    const sign = delta > 0
        ? config.text.plus
        : '';
    const text = FillTemplate(config.text.delta, { sign, delta: formatNumber(delta, config) });
    const direction = delta > 0
        ? config.classes.up
        : config.classes.down;
    return El(DomTag.Span, { className: `${config.classes.delta} ${direction}`, text });
}

function valueCell(metric, row, config)
{
    const before = row.before?.[metric];
    const after = row.after?.[metric];
    const shownBefore = FormatMetric(metric, before, config);
    const shownAfter = FormatMetric(metric, after, config);
    const text = shownBefore === shownAfter
        ? FillTemplate(config.text.same, { value: shownAfter })
        : FillTemplate(config.text.change, { before: shownBefore, after: shownAfter });
    return El(DomTag.TableCell, { className: config.classes.value }, [
        text,
        deltaOf(metric, before, after, config),
    ]);
}

function tableRow(group, row, config)
{
    const nameCell = El(
        DomTag.TableCell,
        {
            className: config.classes.name,
            text: row.name,
            title: row.key,
        },
    );
    const cells = group.metrics.map((metric) => valueCell(metric, row, config));
    return El(DomTag.TableRow, {}, [
        nameCell,
        ...cells,
    ]);
}

function headRow(group, config)
{
    const labels = group.metrics.map((metric) => config.metrics[metric].label);
    const cells = [
        config.text.nameColumn,
        ...labels,
    ].map((label) => El(DomTag.TableHeaderCell, { text: label }));
    return El(DomTag.TableRow, {}, cells);
}

function groupBlock(group, config)
{
    const shown = group.changed.slice(0, config.maxRows);
    const rows = shown.map((row) => tableRow(group, row, config));
    const table = El(DomTag.Table, { className: config.classes.table }, [
        El(DomTag.TableHead, {}, [headRow(group, config)]),
        El(DomTag.TableBody, {}, rows),
    ]);
    return El(DomTag.Div, { className: config.classes.group }, [
        El(DomTag.Div, { className: config.classes.groupTitle, text: group.label }),
        table,
        moreLine(group.changed.length - shown.length, config),
    ]);
}

function crossingLine(crossing, config)
{
    const text = FillTemplate(config.text.crossing, {
        group: crossing.group,
        name: crossing.name,
        from: FormatMetric(crossing.metric, crossing.from, config),
        to: FormatMetric(crossing.metric, crossing.to, config),
    });
    return El(DomTag.Div, { className: config.classes.crossing, text });
}

function crossingsBlock(crossings, config)
{
    if (!crossings.length)
    {
        return null;
    }
    const shown = crossings.slice(0, config.maxCrossings);
    return El(DomTag.Div, { className: config.classes.crossings }, [
        El(DomTag.Div, { className: config.classes.groupTitle, text: config.text.crossingsTitle }),
        ...shown.map((crossing) => crossingLine(crossing, config)),
        moreLine(crossings.length - shown.length, config),
    ]);
}

// The one-line summary for a compare result.
export function ImpactSummary(compare, config)
{
    if (!compare.changedCount)
    {
        return config.text.noChange;
    }
    return FillTemplate(config.text.summary, {
        changed: compare.changedCount,
        crossed: compare.crossings.length,
    });
}

// The panel body for a compare result: crossings first, then one table per changed group.
export function ImpactBody(compare, config)
{
    return [
        crossingsBlock(compare.crossings, config),
        ...compare.groups.map((group) => groupBlock(group, config)),
    ].filter(Boolean);
}
