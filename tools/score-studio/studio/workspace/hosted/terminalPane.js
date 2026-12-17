// L, Terminal: the Console (every toast Studio shows) and the Errors list (what the status bar
// counts), in the mockup's tab strip and body. The shell tabs, New terminal, Find and Tests need a
// shell or a code editor Studio does not have, so they are left out.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { El } from '../kit/el.js';
import { MakeTab } from '../panels/panelsTabs.js';
import { AttachHeaderFit, MarkPart, PartIds, PartKinds } from '../kit/headerCollapse.js';
import { ClearConsole, ConsoleLines, OnConsoleLine } from './toastLog.js';
import { ProblemItems } from './problemItems.js';
import { MakeProblemRowOpen } from './problemOpen.js';
import { CopyToClipboard } from './outputClipboard.js';

const { classes, ids, terminal } = hosted;
const partIds = PartIds(terminal.headerId);
const TEXT_ROOT = 'workspaceHosted.terminal';
const TAB_COMPONENT = 'tab.terminal';

const ERRORS_TAB = 'errors';
const CONSOLE_TAB = 'console';
const NO_ITEMS = 0;
const view = {
    active: terminal.defaultTab,
    custom: null,
    body: null,
    stopConsole: null,
};

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function tabLabel(tabId)
{
    const count = ProblemItems().length;
    return tabId === ERRORS_TAB && count > NO_ITEMS
        ? words('tabs.errorsCount', { count })
        : words(`tabs.${tabId}`);
}

function buildTab(tabId)
{
    const tab = MakeTab(TAB_COMPONENT, {
        label: tabLabel(tabId),
        title: words(`tabTips.${tabId}`),
        active: view.active === tabId,
        onSelect: () => selectTab(tabId),
        extra: (tab) => tab.addEventListener(DomEvent.Click, (event) => event.stopPropagation()),
    });
    return MarkPart(tab, tabId, PartKinds.action);
}

function buildClear()
{
    const clear = El(DomTag.Button, classes.ctlGhost, words('clear'));
    clear.title = words('clearTip');
    clear.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ClearConsole();
    });
    return MarkPart(clear, partIds.clear, PartKinds.action);
}

function problemLineText(item)
{
    const glyph = terminal.glyphs[item.level];
    return [item.path, glyph, item.text].filter(Boolean).join(terminal.copySeparator);
}

function buildCopyAll()
{
    const { textKeys } = terminal;
    const label = words(textKeys.copyAll);
    const copiedLabel = words(textKeys.copied);
    const button = El(DomTag.Button, classes.ctlGhost, label);
    button.title = words(textKeys.copyAllTip);
    button.addEventListener(DomEvent.Click, async (event) =>
    {
        event.stopPropagation();
        const text = view.active === ERRORS_TAB
            ? ProblemItems().map(problemLineText).join(terminal.lineBreak)
            : ConsoleLines().join(terminal.lineBreak);
        if (!text)
        {
            return;
        }
        if (await CopyToClipboard(text))
        {
            button.textContent = copiedLabel;
            setTimeout(() =>
            {
                button.textContent = label;
            }, terminal.copiedResetMs);
        }
    });
    return MarkPart(button, partIds.copyAll, PartKinds.action);
}

/** Fills L's head: the Console and Errors tabs, Copy all, and Clear while the console shows. */
export function DrawTerminalTools(custom)
{
    view.custom = custom;
    const tabs = El(DomTag.Div, classes.termTabs);
    terminal.tabs.forEach((tabId) => tabs.append(buildTab(tabId)));
    custom.append(tabs, El(DomTag.Span, classes.grow), buildCopyAll());
    if (view.active === CONSOLE_TAB)
    {
        custom.append(buildClear());
    }
    AttachHeaderFit(custom, terminal.headerId);
}

function consoleView()
{
    const out = El(DomTag.Pre, classes.termOut);
    out.id = ids.termOut;
    const paint = () =>
    {
        out.textContent = ConsoleLines().join(terminal.lineBreak);
        out.scrollTop = out.scrollHeight;
    };
    view.stopConsole?.();
    view.stopConsole = OnConsoleLine(() =>
    {
        if (!out.isConnected)
        {
            view.stopConsole?.();
            return;
        }
        paint();
    });
    paint();
    return out;
}

function problemRow(item)
{
    const { textKeys } = terminal;
    const glyph = terminal.glyphs[item.level];
    const row = El(DomTag.Div, `${classes.resultRow} ${classes.levelPrefix}${item.level}`);
    row.title = item.path;
    const copyLabel = words(textKeys.copy);
    const copiedLabel = words(textKeys.copied);
    const copy = El(DomTag.Button, terminal.copyRowClass, copyLabel);
    copy.title = words(textKeys.copyTip);
    copy.addEventListener(DomEvent.Click, async (event) =>
    {
        event.stopPropagation();
        if (await CopyToClipboard(problemLineText(item)))
        {
            copy.textContent = copiedLabel;
            setTimeout(() =>
            {
                copy.textContent = copyLabel;
            }, terminal.copiedResetMs);
        }
    });
    row.append(
        El(DomTag.Span, classes.resultFile, item.path),
        El(DomTag.Span, classes.resultText, `${glyph} ${item.text}`),
        copy,
    );
    MakeProblemRowOpen(row, item);
    return row;
}

function errorsView()
{
    const list = El(DomTag.Div, classes.resultView);
    const items = ProblemItems();
    if (!items.length)
    {
        list.append(El(DomTag.Div, classes.muted, words('noErrors')));
    }
    items.forEach((item) => list.append(problemRow(item)));
    return list;
}

function drawBody()
{
    view.body.replaceChildren(view.active === ERRORS_TAB
        ? errorsView()
        : consoleView());
}

function drawTools()
{
    view.custom.replaceChildren();
    DrawTerminalTools(view.custom);
}

function selectTab(tabId)
{
    view.active = tabId;
    drawTools();
    drawBody();
}

/** Fills L's body with the tab that shows. */
export function DrawTerminalBody(body)
{
    view.body = body;
    drawBody();
}

/** Opens the Errors tab (the status bar's problems button); the pane itself is shown elsewhere. */
export function ShowErrorsTab()
{
    view.active = ERRORS_TAB;
    if (view.custom?.isConnected)
    {
        drawTools();
    }
    if (view.body?.isConnected)
    {
        drawBody();
    }
}

function refreshErrors()
{
    if (!view.custom?.isConnected)
    {
        return;
    }
    drawTools();
    if (view.active === ERRORS_TAB && view.body?.isConnected)
    {
        drawBody();
    }
}

/** Keeps the Errors tab's count and list in step with Studio's content. */
export function InstallTerminalListeners()
{
    OnStudioEvent(StudioEventNames.content, refreshErrors);
    OnStudioEvent(StudioEventNames.history, refreshErrors);
}
