// The Wording list: one header per key group, its rows under it when open, and a first group of
// the rows that need a look. Search opens every group and keeps only matching rows.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { El } from './dom.js';
import { DomTag, DomEvent, DomAttr } from '../studio/kit/dom.js';

const OPTION_ROLE = 'option';
const FOCUSABLE = '0';
const FLAGGED_GROUP = Symbol('flagged');
const REVEAL_SCROLL = Object.freeze({ block: 'nearest' });
const SELECT_KEYS = [
    'Enter',
    ' ',
];

function groupedIds(table, ids)
{
    const groups = new Map();
    for (const id of ids)
    {
        const group = table.Group(id);
        if (!groups.has(group))
        {
            groups.set(group, []);
        }
        groups.get(group).push(id);
    }
    return groups;
}

function selectable(element, onSelect)
{
    element.setAttribute(DomAttr.role, OPTION_ROLE);
    element.setAttribute(DomAttr.tabIndex, FOCUSABLE);
    element.addEventListener(DomEvent.Click, onSelect);
    element.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (SELECT_KEYS.includes(event.key))
        {
            event.preventDefault();
            onSelect();
        }
    });
    return element;
}

export class WordingList
{
    // `ui` is contentEditorUi.json, `config` is wording.json; `onSelect(id)` runs on a row pick.
    constructor({
        host,
        ui,
        config,
        onSelect,
    })
    {
        this.host = host;
        this.entryClasses = ui.classes;
        this.classes = config.classes;
        this.text = config.text;
        this.onSelect = onSelect;
        this.openGroups = new Set();
        this.query = '';
        this.revealId = null;
        this.revealRow = null;
    }

    get filterText()
    {
        return this.query;
    }

    // `view` is { table, flagged: Set of ids, edited: Set of ids, selectedId }.
    Render(view)
    {
        this.view = view;
        const scrollTop = this.host.scrollTop;
        const ids = view.table.Ids().filter((id) => view.table.Matches(id, this.query));
        const groups = groupedIds(view.table, ids);
        const flagged = ids.filter((id) => view.flagged.has(id));
        const sections = flagged.length > 0
            ? [[FLAGGED_GROUP, flagged], ...groups]
            : [...groups];
        const rows = sections.flatMap(([group, groupIds]) => this.GroupRows(group, groupIds));
        const empty = El(DomTag.Div, {
            className: this.classes.empty,
            text: this.text.noMatches,
        });
        const children = rows.length > 0
            ? rows
            : [empty];
        const list = El(
            DomTag.Div,
            { className: this.classes.list },
            children,
        );
        this.host.replaceChildren(list);
        this.host.scrollTop = scrollTop;
        this.ScrollToRevealed();
    }

    // A row opened by Reveal is scrolled into sight once, after the render that draws it.
    ScrollToRevealed()
    {
        const row = this.revealRow;
        this.revealId = null;
        this.revealRow = null;
        row?.scrollIntoView?.(REVEAL_SCROLL);
    }

    Filter(text)
    {
        this.query = text.trim().toLowerCase();
        this.Render(this.view);
    }

    // Opens the group that holds `id`, so a picked or first row is visible.
    Reveal(table, id)
    {
        this.openGroups.add(table.Group(id));
        this.revealId = id;
    }

    IsOpen(group)
    {
        return Boolean(this.query) || this.openGroups.has(group);
    }

    GroupRows(group, ids)
    {
        const header = this.GroupHeader(group, ids);
        if (!this.IsOpen(group))
        {
            return [header];
        }
        return [
            header,
            ...ids.map((id) => this.Row(id, group)),
        ];
    }

    GroupHeader(group, ids)
    {
        const isFlaggedGroup = group === FLAGGED_GROUP;
        const name = isFlaggedGroup
            ? this.text.flaggedGroup
            : group;
        const title = isFlaggedGroup
            ? this.text.flaggedGroupTitle
            : FillTemplate(this.text.groupTitle, { count: ids.length, group });
        const flaggedHere = ids.filter((id) => this.view.flagged.has(id)).length;
        const count = !isFlaggedGroup && flaggedHere > 0
            ? `${FillTemplate(this.text.flaggedCount, { count: flaggedHere })} ${ids.length}`
            : String(ids.length);
        const header = El(
            DomTag.Div,
            {
                className: this.classes.group,
                title,
            },
            [
                El(DomTag.Span, {
                    className: this.entryClasses.entryName,
                    text: name,
                }),
                El(DomTag.Span, {
                    className: this.entryClasses.entryValue,
                    text: count,
                }),
            ],
        );
        header.classList.toggle(this.classes.open, this.IsOpen(group));
        header.classList.toggle(this.classes.flagged, isFlaggedGroup || flaggedHere > 0);
        return selectable(header, () => this.Toggle(group));
    }

    Toggle(group)
    {
        if (this.openGroups.has(group))
        {
            this.openGroups.delete(group);
        }
        else
        {
            this.openGroups.add(group);
        }
        this.Render(this.view);
    }

    Row(id, group)
    {
        const {
            table,
            flagged,
            edited,
            selectedId,
        } = this.view;
        const prefix = `${table.Group(id)}${table.config.groupSeparator}`;
        const name = group === FLAGGED_GROUP || !id.startsWith(prefix)
            ? id
            : id.slice(prefix.length);
        const firstForm = table.config.forms[0].column;
        const words = table.Resolved(id, firstForm).text;
        const row = El(
            DomTag.Div,
            {
                className: this.classes.row,
                title: id,
            },
            [
                El(DomTag.Span, {
                    className: this.entryClasses.entryName,
                    text: name,
                }),
                El(DomTag.Span, {
                    className: this.entryClasses.entryValue,
                    text: words,
                }),
            ],
        );
        row.classList.toggle(this.entryClasses.selected, id === selectedId);
        row.classList.toggle(this.classes.flagged, flagged.has(id));
        row.classList.toggle(this.classes.edited, edited.has(id));
        if (id === this.revealId && group !== FLAGGED_GROUP)
        {
            this.revealRow = row;
        }
        return selectable(row, () => this.onSelect(id));
    }
}
