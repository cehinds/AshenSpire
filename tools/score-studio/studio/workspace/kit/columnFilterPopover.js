// The funnel popover of one grid column: sort, then either a value list with counts (search and
// a tri-state All) or a contains box. It changes the grid's view and asks the grid to refresh.
import config from './columnGrid.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { FillTemplate } from '../../../../../src/model/textTemplate.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { AllCheckState, SortDirection } from './columnGridModel.js';
import { El } from './el.js';
import { AnchorMenu, CheckRow, CloseMenu, PlaceMenu } from './menu.js';

const { classes, words, syntax } = config;
const menuClasses = kit.menu.classes;

function menuRow(label, onPick)
{
    const row = El(DomTag.Div, menuClasses.item, label);
    row.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onPick();
    });
    return row;
}

function searchBox(placeholder, onInput)
{
    const box = El(DomTag.Input, classes.popoverSearch);
    box.type = syntax.searchType;
    box.placeholder = placeholder;
    box.addEventListener(DomEvent.Input, () => onInput(box.value.trim().toLowerCase()));
    return box;
}

function shownValue(value)
{
    return value || words.blankLabel;
}

function valueRows(grid, column, values, needle, onChange)
{
    const keep = (value) => shownValue(value).toLowerCase().includes(needle);
    const all = values.map((entry) => entry.value);
    return values.filter((entry) => keep(entry.value)).map((entry) =>
    {
        const picked = grid.view.picked[column.key];
        const label = FillTemplate(words.valueRow, {
            value: shownValue(entry.value),
            count: entry.count,
        });
        return CheckRow(label, !picked || picked.includes(entry.value), (checked) =>
        {
            grid.TogglePicked(column.key, entry.value, checked, all);
            onChange();
        });
    });
}

function valueSection(grid, column, menuNode)
{
    const values = grid.Distinct(column);
    const list = El(DomTag.Div, classes.valueList);
    const fill = (needle) =>
    {
        const picked = grid.view.picked[column.key];
        const everyValue = values.map((entry) => entry.value);
        const allRow = CheckRow(words.allLabel, AllCheckState(picked, everyValue), (checked) =>
        {
            grid.SetPicked(column.key, checked
                ? null
                : []);
            fill(needle);
        });
        list.replaceChildren(allRow, ...valueRows(grid, column, values, needle, () => fill(needle)));
    };
    fill('');
    menuNode.append(searchBox(words.valueSearch, fill), list);
}

function containsSection(grid, column, menuNode)
{
    const box = searchBox(words.containsPlaceholder, (text) => grid.SetContains(column.key, text));
    box.value = grid.view.contains[column.key] ?? '';
    menuNode.append(box);
}

/** Opens the popover for `column` under the funnel `anchor`. */
export function OpenColumnFilter(grid, column, anchor)
{
    CloseMenu();
    const menuNode = El(DomTag.Div, [menuClasses.menu, classes.popover].join(syntax.classSeparator));
    menuNode.append(
        menuRow(words.sortAsc, () => grid.SetSort(column.key, SortDirection.ascending)),
        menuRow(words.sortDesc, () => grid.SetSort(column.key, SortDirection.descending)),
    );
    if (column.filter === syntax.valuesFilter)
    {
        valueSection(grid, column, menuNode);
    }
    else
    {
        containsSection(grid, column, menuNode);
    }
    menuNode.append(menuRow(words.clearFilter, () =>
    {
        grid.ClearFilter(column.key);
        CloseMenu();
    }));
    PlaceMenu(menuNode, anchor);
    AnchorMenu(anchor);
    menuNode.querySelector(syntax.inputSelector)?.focus();
}
