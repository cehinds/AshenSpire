// OUT, Output: everything that went wrong or was said since the page loaded (the collector fills
// the log from boot), in the mockup's tool row and result rows. Filter by level and text, copy
// every shown line or the selected ones as plain text, clear, and follow the newest line.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { RegisterShowRows } from '../menus/menuChrome.js';
import { PaneRow } from '../menus/windowPanes.js';
import { CopyToClipboard } from './outputClipboard.js';
import { LinesText, OutputLog } from './outputLog.js';
import { LineNodes } from './outputRows.js';
import { FoldToolActions } from './outputToolsFold.js';
import { PaintWrap, ReadWrap, ToggleWrap } from './outputWrap.js';

const { output, classes } = hosted;
const { tags } = output;
const TEXT_ROOT = 'workspaceHosted.output';
const NO_LINES = 0;
const view = {
    enabled: new Set(output.levels),
    text: '',
    autoScroll: true,
    unfolded: new Set(),
    custom: null,
    body: null,
    list: null,
    chips: new Map(),
    autoButton: null,
    wrapButton: null,
    wrap: ReadWrap(globalThis.localStorage),
    pending: false,
};

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function currentFilter()
{
    return {
        levels: [...view.enabled],
        text: view.text,
    };
}

function chipLabel(level, counts)
{
    return words('chip', {
        level: words(`levels.${level}`),
        count: counts[level],
    });
}

function paintChips()
{
    const counts = OutputLog.Counts();
    view.chips.forEach((chip, level) =>
    {
        chip.textContent = chipLabel(level, counts);
        chip.classList.toggle(output.classes.chipOff, !view.enabled.has(level));
    });
}

function buildChip(level)
{
    const chip = El(tags.button, output.classes.chip);
    chip.title = words('chipTip', { level: words(`levels.${level}`) });
    chip.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        if (!view.enabled.delete(level))
        {
            view.enabled.add(level);
        }
        paintChips();
        paintBody();
    });
    view.chips.set(level, chip);
    return chip;
}

function buildFilter()
{
    const input = El(tags.input, `${output.classes.filter}`);
    input.type = output.filterInputType;
    input.placeholder = words('filterPlaceholder');
    input.title = words('filterTip');
    input.value = view.text;
    Object.entries(output.filterStyle).forEach(([name, value]) =>
    {
        input.style.setProperty(name, value);
    });
    input.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
    input.addEventListener(DomEvent.Input, () =>
    {
        view.text = input.value;
        paintBody();
    });
    return input;
}

function toolButton(label, tip, run)
{
    const button = El(tags.button, classes.ctlGhost, label);
    button.title = tip;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        run(button);
    });
    return button;
}

async function copyAll(button)
{
    const lines = OutputLog.Lines(currentFilter());
    const copied = await CopyToClipboard(LinesText(lines));
    const result = copied
        ? words('copied', { count: lines.length })
        : words('copyFailed');
    if (button.hidden)
    {
        WorkspaceToast(result, null);
        return;
    }
    button.textContent = result;
    setTimeout(() => button.replaceChildren(words('copyAll')), output.copyFlashMs);
}

function buildAutoScroll()
{
    const button = toolButton(
        `${output.glyphs.autoScroll} ${words('autoScroll')}`,
        words('autoScrollTip'),
        () =>
        {
            view.autoScroll = !view.autoScroll;
            paintAutoScroll();
            paintBody();
        },
    );
    view.autoButton = button;
    return button;
}

function paintAutoScroll()
{
    view.autoButton?.classList.toggle(output.toggleOnClass, view.autoScroll);
}

function wrapTargets()
{
    return {
        list: view.list,
        button: view.wrapButton,
    };
}

function buildWrap()
{
    const button = toolButton(
        `${output.glyphs.wrap} ${words('wrap')}`,
        words('wrapTip'),
        () =>
        {
            view.wrap = ToggleWrap(view.wrap, wrapTargets(), globalThis.localStorage);
            paintBody();
        },
    );
    view.wrapButton = button;
    return button;
}

// What the folded menu runs for each action; a button that is hidden still takes the click.
function foldHandles(buttons)
{
    return {
        copyAll: {
            button: buttons.copyButton,
            run: copyAll,
        },
        clear: {
            button: buttons.clearButton,
            run: () => OutputLog.Clear(),
        },
        wrap: {
            button: view.wrapButton,
            run: () => view.wrapButton.click(),
            on: view.wrap,
        },
        autoScroll: {
            button: view.autoButton,
            run: () => view.autoButton.click(),
            on: view.autoScroll,
        },
    };
}

/** Fills OUT's head: level chips with counts, the text filter, Copy all, Clear, Auto-scroll. */
export function DrawOutputTools(custom)
{
    view.custom = custom;
    view.chips = new Map();
    const chips = El(tags.span, output.classes.chips);
    output.levels.forEach((level) => chips.append(buildChip(level)));
    const buttons = {
        copyButton: toolButton(words('copyAll'), words('copyAllTip'), copyAll),
        clearButton: toolButton(words('clear'), words('clearTip'), () => OutputLog.Clear()),
    };
    custom.append(
        chips,
        buildFilter(),
        El(tags.span, classes.grow),
        buttons.copyButton,
        buttons.clearButton,
        buildWrap(),
        buildAutoScroll(),
    );
    FoldToolActions(
        custom,
        [buttons.copyButton, buttons.clearButton, view.wrapButton, view.autoButton],
        () => foldHandles(buttons),
    );
    paintChips();
    paintAutoScroll();
    PaintWrap(view.wrap, wrapTargets());
}

function toggleStack(id)
{
    if (!view.unfolded.delete(id))
    {
        view.unfolded.add(id);
    }
    paintBody();
}

function selectedLines(lines)
{
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed)
    {
        return [];
    }
    const rows = [...view.body.querySelectorAll(`[data-${output.dataLineAttribute}]`)];
    const ids = rows
        .filter((row) => selection.containsNode(row, true))
        .map((row) => Number(row.dataset[output.dataLineId]));
    return lines.filter((line) => ids.includes(line.id));
}

function onCopyEvent(event)
{
    const lines = selectedLines(OutputLog.Lines(currentFilter()));
    if (lines.length === NO_LINES)
    {
        return;
    }
    event.clipboardData.setData(output.clipboardType, LinesText(lines));
    event.preventDefault();
}

function emptyNote()
{
    return El(tags.div, classes.muted, words('empty'));
}

function fillList(list)
{
    const lines = OutputLog.Lines(currentFilter());
    const keepTop = list.scrollTop;
    list.replaceChildren(...lines.flatMap(
        (line) => LineNodes(line, view.unfolded.has(line.id), toggleStack),
    ));
    if (lines.length === NO_LINES)
    {
        list.append(emptyNote());
    }
    list.scrollTop = view.autoScroll
        ? list.scrollHeight
        : keepTop;
}

function keepNewestInView()
{
    if (view.wrap && view.autoScroll && view.list)
    {
        view.list.scrollTop = view.list.scrollHeight;
    }
}

function paintBody()
{
    if (view.list?.isConnected)
    {
        fillList(view.list);
    }
}

function schedulePaint()
{
    if (view.pending)
    {
        return;
    }
    view.pending = true;
    requestAnimationFrame(() =>
    {
        view.pending = false;
        paintChips();
        paintBody();
    });
}

/** Fills OUT's body: the lines that pass the filter, kept up to date as the log changes. */
export function DrawOutputBody(body)
{
    view.body = body;
    const list = El(tags.div, classes.resultView);
    list.id = output.ids.list;
    view.list = list;
    PaintWrap(view.wrap, wrapTargets());
    body.replaceChildren(list);
    new ResizeObserver(keepNewestInView).observe(list);
    body.addEventListener(output.events.copy, onCopyEvent);
    fillList(list);
    schedulePaint();
}

/** Keeps the pane current as lines arrive and adds it to the Window menu; called once. */
export function InstallOutputPane()
{
    RegisterShowRows(() => [PaneRow({ arg: output.pane })]);
    OutputLog.Subscribe(() =>
    {
        if (view.body?.isConnected || view.custom?.isConnected)
        {
            schedulePaint();
        }
    });
}
