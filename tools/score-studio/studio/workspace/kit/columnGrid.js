// A table of rows on one shared column grid: a header with resize handles, sort marks and
// funnel filters, widths and hidden columns remembered per grid id. The rules are in
// columnGridModel.js; a section gives the columns, how to read a row and how to draw a cell.
import config from './columnGrid.json' with { type: 'json' };
import { FillTemplate } from '../../../../../src/model/textTemplate.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { StorageKey } from '../../kit/storage.js';
import { OpenColumnFilter } from './columnFilterPopover.js';
import {
    ApplyGrid,
    ClampWidth,
    DefaultHidden,
    DefaultWidths,
    DroppedColumns,
    DistinctValues,
    IsFiltered,
    NewViewState,
    NextSort,
    ReadSavedGrid,
    SortDirection,
    TogglePickedList,
    VisibleColumns,
    WriteSavedGrid,
} from './columnGridModel.js';
import { El } from './el.js';
import { ShowMenu } from './menu.js';
import { EnsureStyles } from './styleLink.js';

const { classes, glyphs, words } = config;
const { syntax } = config;

function asPixels(value)
{
    return value + syntax.pixelUnit;
}

function widthVarName(key)
{
    return config.widthVarPrefix + key;
}

function classSelector(name)
{
    return FillTemplate(syntax.classSelector, { name });
}

function columnAttributeSelector()
{
    return FillTemplate(syntax.attributeSelector, { attribute: config.colAttribute });
}

function withDefaults(column)
{
    return {
        min: config.defaultMin,
        ...column,
    };
}

export class ColumnGrid
{
    constructor({
        id,
        columns,
        valueOf,
        dropOrder = [],
        maxHeight = null,
        onRowsChange = null,
        storage = globalThis.localStorage,
    })
    {
        EnsureStyles(import.meta.url, config.stylesheet);
        this.id = id;
        this.columns = columns.map(withDefaults);
        this.valueOf = valueOf;
        this.dropOrder = dropOrder;
        this.autoDropped = [];
        this.maxHeight = maxHeight;
        this.onRowsChange = onRowsChange;
        this.storage = storage;
        this.view = NewViewState();
        this.loadSaved();
    }

    loadSaved()
    {
        const saved = ReadSavedGrid(this.storage, StorageKey(config.storageKeyName), this.id);
        this.widths = {
            ...DefaultWidths(this.columns),
            ...saved?.widths,
        };
        const defaults = DefaultWidths(this.columns);
        this.userWidths = Object.fromEntries(Object.entries(saved?.widths ?? {})
            .filter(([key, width]) => width !== defaults[key]));
        this.hidden = saved?.hidden ?? DefaultHidden(this.columns);
    }

    save()
    {
        WriteSavedGrid(this.storage, StorageKey(config.storageKeyName), this.id, {
            widths: this.userWidths,
            hidden: this.hidden,
        });
    }

    Shown()
    {
        const visible = VisibleColumns(this.columns, this.hidden);
        return VisibleColumns(visible, this.autoDropped);
    }

    weightOf(column)
    {
        return column.weight ?? config.defaultWeight;
    }

    isFlexible(column)
    {
        return !column.fixed && this.weightOf(column) > 0;
    }

    // The smallest a column may be: its fixed width, or the width the user set, or its minimum.
    minimumOf(column)
    {
        if (!this.isFlexible(column))
        {
            return this.widths[column.key];
        }
        return this.userWidths[column.key] ?? column.min;
    }

    // Drops the low-priority columns that do not fit the container, brings them back as it grows.
    FitToWidth(available)
    {
        const visible = VisibleColumns(this.columns, this.hidden);
        const dropped = DroppedColumns({
            columns: visible,
            minimumOf: (column) => this.minimumOf(column),
            available,
            dropOrder: this.dropOrder,
        });
        if (dropped.join() === this.autoDropped.join())
        {
            return;
        }
        this.autoDropped = dropped;
        this.Relayout();
    }

    watchWidth(scroll)
    {
        this.observer?.disconnect();
        if (!globalThis.ResizeObserver)
        {
            return;
        }
        this.observer = new ResizeObserver((entries) =>
        {
            this.FitToWidth(entries[entries.length - 1].contentRect.width);
        });
        this.observer.observe(scroll);
    }

    Rows(rows)
    {
        return ApplyGrid({
            rows,
            columns: this.columns,
            state: this.view,
            valueOf: this.valueOf,
        });
    }

    Distinct(column)
    {
        return DistinctValues(this.allRows, column, this.valueOf);
    }

    /** Drops every column filter and the sort, as when a saved tag must be shown. */
    ClearAllFilters()
    {
        this.view = NewViewState();
    }

    template(shown)
    {
        const widthOf = (column) =>
        {
            const reference = FillTemplate(syntax.varReference, {
                name: widthVarName(column.key),
            });
            return this.isFlexible(column)
                ? FillTemplate(syntax.weightTrack, {
                    width: reference,
                    weight: this.weightOf(column),
                })
                : reference;
        };
        const free = shown.filter((column) => !column.pinned).map(widthOf);
        const pinned = shown.filter((column) => column.pinned).map(widthOf);
        const gap = shown.some((column) => this.isFlexible(column))
            ? syntax.emptyTrack
            : syntax.spacerTrack;
        return [...free, gap, ...pinned].join(syntax.trackSeparator);
    }

    applyVars(gridNode, shown)
    {
        let total = 0;
        for (const column of shown)
        {
            const width = this.minimumOf(column);
            total += width;
            gridNode.style.setProperty(widthVarName(column.key), asPixels(width));
        }
        gridNode.style.setProperty(config.templateVar, this.template(shown));
        gridNode.style.setProperty(config.totalVar, asPixels(total));
    }

    /** The scrolling table. `rows` are the rows before filtering; see the options below. */
    Table({
        rows,
        renderCell,
        headerCell,
        rowClass,
        rowData,
        empty,
    })
    {
        this.allRows = rows;
        this.drawn = false;
        this.draw = {
            renderCell,
            headerCell,
            rowClass,
            rowData,
            empty,
        };
        this.shown = this.Shown();
        this.headerNode = El(DomTag.Div, classes.header);
        this.headerNode.append(...this.headerCells(headerCell));
        this.headerNode.addEventListener(DomEvent.ContextMenu, (event) =>
        {
            event.preventDefault();
            ShowMenu(this.headerNode, this.ColumnMenuEntries());
        });
        this.body = El(DomTag.Div, classes.body);
        this.gridNode = El(DomTag.Div, classes.grid);
        this.gridNode.append(this.headerNode, this.body);
        this.applyVars(this.gridNode, this.shown);
        this.Refresh();
        this.drawn = true;
        const scroll = El(DomTag.Div, classes.scroll);
        if (this.maxHeight)
        {
            scroll.style.setProperty(config.maxHeightVar, this.maxHeight);
        }
        scroll.append(this.gridNode);
        this.watchWidth(scroll);
        return scroll;
    }

    headerCells(customCell)
    {
        const cells = this.shown.map((column) => this.headerCellOf(column, customCell));
        const pinnedAt = this.shown.findIndex((column) => column.pinned);
        const spacer = El(DomTag.Span, classes.spacer);
        const at = pinnedAt < 0
            ? cells.length
            : pinnedAt;
        cells.splice(at, 0, spacer);
        return cells;
    }

    headerCellOf(column, customCell)
    {
        const cell = El(DomTag.Div, classes.headerCell);
        cell.setAttribute(config.colAttribute, column.key);
        const custom = customCell?.(column.key);
        const label = custom ?? this.labelOf(column);
        cell.append(label);
        if (column.sortable !== false && !custom)
        {
            cell.append(El(DomTag.Span, classes.sortMark));
        }
        if (column.filter)
        {
            cell.append(this.funnelOf(column));
        }
        if (!column.fixed)
        {
            cell.append(this.handleOf(column));
        }
        return cell;
    }

    labelOf(column)
    {
        const label = El(DomTag.Span, classes.label, column.label);
        label.title = column.tip ?? FillTemplate(words.sortTip, { column: column.label });
        if (column.sortable !== false)
        {
            label.addEventListener(DomEvent.Click, () =>
            {
                this.view.sort = NextSort(this.view.sort, column.key);
                this.Refresh();
            });
        }
        return label;
    }

    funnelOf(column)
    {
        const funnel = El(DomTag.Button, classes.funnel, glyphs.funnel);
        funnel.type = syntax.buttonType;
        funnel.addEventListener(DomEvent.Click, (event) =>
        {
            event.stopPropagation();
            OpenColumnFilter(this, column, funnel);
        });
        return funnel;
    }

    handleOf(column)
    {
        const handle = El(DomTag.Span, classes.handle);
        handle.title = words.resizeTip;
        handle.addEventListener(DomEvent.PointerDown, (event) => this.startDrag(event, column, handle));
        handle.addEventListener(DomEvent.DoubleClick, () => this.Fit(column));
        return handle;
    }

    startDrag(event, column, handle)
    {
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        handle.classList.add(classes.dragging);
        const startX = event.clientX;
        const startWidth = handle.parentElement.getBoundingClientRect().width;
        const move = (moveEvent) =>
        {
            this.SetWidth(column, startWidth + moveEvent.clientX - startX);
        };
        const stop = () =>
        {
            handle.classList.remove(classes.dragging);
            handle.removeEventListener(DomEvent.PointerMove, move);
            handle.removeEventListener(DomEvent.PointerUp, stop);
            this.save();
        };
        handle.addEventListener(DomEvent.PointerMove, move);
        handle.addEventListener(DomEvent.PointerUp, stop);
    }

    /** Sets a column's width now, for every row (they read one CSS variable). */
    SetWidth(column, width)
    {
        this.widths[column.key] = ClampWidth(width, column, config.maxWidth);
        this.userWidths[column.key] = this.widths[column.key];
        this.applyVars(this.gridNode, this.shown);
    }

    /** Widens or narrows a column to its widest cell. */
    Fit(column)
    {
        const selector = FillTemplate(syntax.columnSelector, {
            attribute: config.colAttribute,
            key: column.key,
        });
        let widest = 0;
        for (const cell of this.gridNode.querySelectorAll(selector))
        {
            const inner = cell.firstElementChild ?? cell;
            widest = Math.max(widest, inner.scrollWidth, cell.scrollWidth);
        }
        this.SetWidth(column, widest + config.fitPadding);
        this.save();
    }

    rowNode(row)
    {
        const rowClasses = [classes.row, this.draw.rowClass?.(row)].filter(Boolean);
        const node = El(DomTag.Div, rowClasses.join(syntax.classSeparator));
        for (const [name, value] of Object.entries(this.draw.rowData?.(row) ?? {}))
        {
            node.setAttribute(name, value);
        }
        const cells = this.shown.map((column) =>
        {
            const cell = El(DomTag.Span, classes.cell);
            cell.setAttribute(config.colAttribute, column.key);
            const content = this.draw.renderCell(row, column.key);
            if (content)
            {
                cell.append(content);
            }
            return cell;
        });
        const pinnedAt = this.shown.findIndex((column) => column.pinned);
        cells.splice(pinnedAt < 0
            ? cells.length
            : pinnedAt, 0, El(DomTag.Span, classes.spacer));
        node.append(...cells);
        return node;
    }

    /** Draws the rows that pass the filters in the sort order, and updates the header marks. */
    Refresh()
    {
        const shownRows = this.Rows(this.allRows);
        this.visibleRows = shownRows;
        const nodes = shownRows.map((row) => this.rowNode(row));
        this.body.replaceChildren(...(nodes.length
            ? nodes
            : [this.draw.empty].filter(Boolean)));
        this.syncHeader();
        if (this.drawn)
        {
            this.onRowsChange?.(shownRows);
        }
    }

    syncHeader()
    {
        for (const cell of this.headerNode.querySelectorAll(columnAttributeSelector()))
        {
            const key = cell.getAttribute(config.colAttribute);
            const column = this.columns.find((candidate) => candidate.key === key);
            const mark = cell.querySelector(classSelector(classes.sortMark));
            if (mark)
            {
                mark.textContent = this.markOf(key);
            }
            cell.querySelector(classSelector(classes.funnel))?.classList.toggle(
                classes.funnelOn,
                IsFiltered(this.view, column.key),
            );
        }
    }

    markOf(key)
    {
        if (this.view.sort?.key !== key)
        {
            return '';
        }
        return this.view.sort.direction === SortDirection.ascending
            ? glyphs.asc
            : glyphs.desc;
    }

    SetSort(key, direction)
    {
        this.view.sort = {
            key,
            direction,
        };
        this.Refresh();
    }

    SetPicked(key, list)
    {
        this.view.picked[key] = list;
        this.Refresh();
    }

    TogglePicked(key, value, checked, all)
    {
        this.SetPicked(key, TogglePickedList(this.view.picked[key], value, checked, all));
    }

    SetContains(key, text)
    {
        this.view.contains[key] = text;
        this.Refresh();
    }

    ClearFilter(key)
    {
        this.view.picked[key] = null;
        this.view.contains[key] = '';
        this.Refresh();
    }

    checkIcon(key)
    {
        return this.hidden.includes(key)
            ? ''
            : glyphs.check;
    }

    /** Entries listing the columns with a check for each shown one, for a menu. */
    ColumnMenuEntries()
    {
        const entries = this.columns.filter((column) => column.label && !column.fixed).map((column) =>
        {
            return {
                icon: this.checkIcon(column.key),
                label: column.label,
                keepOpen: true,
                run: () => this.ToggleColumn(column.key),
            };
        });
        return [{ head: words.columnsHead }, ...entries];
    }

    // Shows or hides a column where it stands: the header, widths and rows change, the page does not.
    ToggleColumn(key)
    {
        this.hidden = this.hidden.includes(key)
            ? this.hidden.filter((other) => other !== key)
            : [...this.hidden, key];
        this.save();
        this.Relayout();
        return this.checkIcon(key);
    }

    /** Redraws the header and rows for the columns now shown, inside the same table nodes. */
    Relayout()
    {
        if (!this.headerNode)
        {
            return;
        }
        this.shown = this.Shown();
        this.headerNode.replaceChildren(...this.headerCells(this.draw.headerCell));
        this.applyVars(this.gridNode, this.shown);
        this.Refresh();
    }
}
