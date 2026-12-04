// The More group of row B's filter popover: Studio's own card filters (rank, rank moved from
// the baseline, deck). Each choice is kept in the shared filter state and in the legacy control
// the card gallery reads, so both views of the cards agree.
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowB.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { CheckRow } from '../kit/menu.js';

const { tags } = kit;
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
    const row = El(tags.div, rowB.classes.menuItem);
    row.title = tip;
    const select = El(tags.select, kit.filter.classes.control);
    select.setAttribute(kit.filter.ariaLabelAttribute, label);
    for (const choice of options)
    {
        const option = El(tags.option, '', choice.label);
        option.value = choice.value;
        option.selected = choice.value === current;
        select.append(option);
    }
    select.addEventListener(DomEvent.Change, () => onPick(select.value));
    row.append(El(tags.span, '', label), select);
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

/** The More group's rows for a filter; refresh runs after any choice. */
export function StudioFilterRows(filter, refresh)
{
    const rankOptions = LegacyOptions(studioFilters.controls.rank);
    const deckOptions = LegacyOptions(studioFilters.controls.deck);
    if (!rankOptions.length && !deckOptions.length)
    {
        return [];
    }
    return [
        El(tags.hr),
        El(tags.div, kit.menu.classes.head, StudioText(textKeys.moreHead)),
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
        buildSelectRow(
            StudioText(textKeys.deck),
            StudioText(textKeys.deckTip),
            deckOptions,
            filter.studio.deck,
            pickDeck(filter, refresh),
        ),
    ];
}
