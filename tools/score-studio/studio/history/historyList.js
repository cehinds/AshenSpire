// The History pane's list: one button for each state, oldest first. Pure DOM, no Studio imports.
import table from './historyTimeline.json' with { type: 'json' };

const VIEW = table.view;
const KINDS = table.kinds;
const FIRST = 0;

function uniqueAreaTexts(areas, text)
{
    const keys = areas.map((area) => table.areas[area] ?? VIEW.text.other);
    return [...new Set(keys)].map((key) => text(key));
}

/** The name of a timeline entry: what changed to reach that state. */
export function EntryLabel(entry, text)
{
    if (entry.index === FIRST)
    {
        return text(VIEW.text.opened);
    }
    if (entry.label)
    {
        return entry.label;
    }
    const names = entry.areas.length
        ? uniqueAreaTexts(entry.areas, text)
        : [text(VIEW.text.other)];
    return text(VIEW.text.edited, { areas: names.join(VIEW.separator) });
}

function makeRow(document, entry, text, onPick)
{
    const row = document.createElement(VIEW.rowTag);
    row.setAttribute(VIEW.typeAttribute, VIEW.buttonType);
    row.className = VIEW.rowClass;
    row.textContent = EntryLabel(entry, text);
    row.classList.toggle(VIEW.currentClass, entry.kind === KINDS.current);
    row.classList.toggle(VIEW.futureClass, entry.kind === KINDS.future);
    if (entry.kind === KINDS.current)
    {
        row.setAttribute(VIEW.currentAttribute, VIEW.currentValue);
    }
    row.addEventListener(VIEW.clickEvent, () => onPick(entry.index));
    return row;
}

/** The list element for these timeline entries; onPick(index) runs when a row is pressed. */
export function BuildHistoryList({ document, text, entries, onPick })
{
    const list = document.createElement(VIEW.listTag);
    list.className = VIEW.listClass;
    entries.forEach((entry) => list.append(makeRow(document, entry, text, onPick)));
    return list;
}
