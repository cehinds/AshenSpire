// The More group of row B's filter popover: Studio's own card filters (rank, rank moved from
// the baseline, deck). Each choice is kept in the shared filter state and in the legacy control
// the card gallery reads, so both views of the cards agree.
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowBConfig.js';
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { CheckRow } from '../kit/menu.js';

const { studioFilters, textKeys } = rowB;

function legacyControl(id)
{
    return document.getElementById(id);
}

/** The options a legacy select holds, as { value, label }; none when the control is absent. */
export function LegacyOptions(controlId)
{
    const select = legacyControl(controlId);
    if (!select)
    {
        return [];
    }
    return [...select.options]
        .filter(option => !option.value.startsWith(studioFilters.actionValuePrefix))
        .map(option => ({
            value: option.value,
            label: option.textContent,
        }));
}

/** Puts a value into a legacy select so the card gallery's own filters read it. */
export function MirrorLegacyValue(controlId, value)
{
    const select = legacyControl(controlId);
    if (select)
    {
        select.value = value;
    }
}

function buildSelectRow(label, tip, options, current, onPick)
{
    const row = El(DomTag.Div, rowB.classes.menuItem);
    row.title = tip;
    const select = El(DomTag.Select, kit.filter.classes.control);
    select.setAttribute(kit.filter.ariaLabelAttribute, label);
    for (const choice of options)
    {
        const option = El(DomTag.Option, '', choice.label);
        option.value = choice.value;
        option.selected = choice.value === current;
        select.append(option);
    }
    select.addEventListener(DomEvent.Change, () => onPick(select.value));
    row.append(El(DomTag.Span, '', label), select);
    return row;
}

function pickRank(filter, refresh)
{
    return value =>
    {
        filter.studio.rank = value;
        MirrorLegacyValue(studioFilters.controls.rank, value);
        refresh();
    };
}

function pickShifted(filter, refresh)
{
    return on =>
    {
        filter.studio.shifted = on;
        MirrorLegacyValue(
            studioFilters.controls.shift,
            on
                ? studioFilters.shiftedValue
                : studioFilters.allValue,
        );
        refresh();
    };
}

function pickDeck(filter, refresh)
{
    return value =>
    {
        filter.studio.deck = value;
        MirrorLegacyValue(studioFilters.controls.deck, value);
        refresh();
    };
}

const COST_FILTERS = studioFilters.costFilters || [];

function costOptions(spec)
{
    const buckets = studioFilters.costBuckets || [];
    const lastIndex = buckets.length - 1;
    const choices = buckets.map((cost, index) =>
    {
        const isLast = index === lastIndex;
        const value = isLast
            ? `${cost}${studioFilters.costPlusSuffix}`
            : String(cost);
        const label = StudioText(
            isLast
                ? spec.plusOptionKey
                : spec.optionKey,
            { cost },
        );
        return { value, label };
    });
    return [
        {
            value: studioFilters.allValue,
            label: StudioText(textKeys.allOption),
        },
        ...choices,
    ];
}

function pickCost(filter, field, refresh)
{
    return value =>
    {
        filter.studio[field] = value;
        refresh();
    };
}

/** Resets Studio's More filters back to their defaults and mirrors the legacy controls. */
export function ResetStudioFilters(filter)
{
    filter.studio.rank = studioFilters.allValue;
    filter.studio.shifted = false;
    for (const spec of COST_FILTERS)
    {
        filter.studio[spec.id] = studioFilters.allValue;
    }
    filter.studio.deck = studioFilters.allValue;
    MirrorLegacyValue(studioFilters.controls.rank, studioFilters.allValue);
    MirrorLegacyValue(studioFilters.controls.shift, studioFilters.allValue);
    MirrorLegacyValue(studioFilters.controls.deck, studioFilters.allValue);
}

/** The More group's rows for a filter; refresh runs after any choice. */
export function StudioFilterRows(filter, refresh)
{
    const rankOptions = LegacyOptions(studioFilters.controls.rank);
    const deckOptions = LegacyOptions(studioFilters.controls.deck);
    const rows = [
        El(DomTag.HorizontalRule),
        El(DomTag.Div, kit.menu.classes.head, StudioText(textKeys.moreHead)),
    ];
    if (rankOptions.length)
    {
        rows.push(
            buildSelectRow(
                StudioText(textKeys.rank),
                StudioText(textKeys.rankTip),
                rankOptions,
                filter.studio.rank,
                pickRank(filter, refresh),
            ),
            CheckRow(
                StudioText(textKeys.shifted),
                filter.studio.shifted,
                pickShifted(filter, refresh),
                null,
                StudioText(textKeys.shiftedTip),
            ),
        );
    }
    for (const spec of COST_FILTERS)
    {
        rows.push(
            buildSelectRow(
                StudioText(spec.labelKey),
                StudioText(spec.tipKey),
                costOptions(spec),
                filter.studio[spec.id] ?? studioFilters.allValue,
                pickCost(filter, spec.id, refresh),
            ),
        );
    }
    if (deckOptions.length)
    {
        rows.push(
            buildSelectRow(
                StudioText(textKeys.deck),
                StudioText(textKeys.deckTip),
                deckOptions,
                filter.studio.deck,
                pickDeck(filter, refresh),
            ),
        );
    }
    return rows;
}
