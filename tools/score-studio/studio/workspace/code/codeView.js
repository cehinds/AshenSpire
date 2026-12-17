// K, Code: the mockup's tabs, gutter, editor and status line in the pane body. The editor is a
// plain text area (no editor library is loaded), so it works without a network.
import explorer from '../config/explorerConfig.js';
import kit from '../config/kit.json' with { type: 'json' };
import navigation from '../config/codeNavigation.json' with { type: 'json' };
import viewTools from './codeViewTools.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../kit/dom.js';
import { Toast } from '../../toast.js';
import { El } from '../kit/el.js';
import { MakeReorderable } from '../kit/reorder.js';
import { CurrentExplorerFiles } from '../explorer/explorerSource.js';
import { MakeTab } from '../panels/panelsTabs.js';
import { InstallTabStripOverflow } from '../panels/tabStripOverflow.js';
import { ApplyEditAsync, RevertEdit } from './codeApply.js';
import {
    BookmarksOf,
    HasBookmark,
    NextBookmark,
    PrevBookmark,
    ToggleBookmark,
} from './codeBookmarks.js';
import { RequestCloseTab } from './codeClose.js';
import { MayApplyEdits } from './codeConflict.js';
import { BuildCrumbBar, FitCrumbBar } from './codeCrumbBar.js';
import { ComputeLineDiff, DiffChangeKind } from './codeDiff.js';
import {
    BuildDiffBandsLayer,
    BuildUnifiedDiffView,
    DiffViewTextKeys,
    PaintDiffBands,
} from './codeDiffView.js';
import { DocumentOf } from './codeDocuments.js';
import { LoadShown, RecordEdit } from './codeEditorModel.js';
import {
    BuildFindBar,
    FindMatches,
    MatchNearOffset,
    NextMatchIndex,
} from './codeFind.js';
import { PathRange } from './codeJsonPath.js';
import {
    CaretPosition,
    EditorStays,
    JsonProblem,
    KeyLineRange,
    LineCount,
    LineNumbers,
    LineRange,
} from './codeModel.js';
import {
    BuildRangeBand,
    MarkedRange,
    PlaceRangeBand,
    RestoredScrollTop,
    ScrollRequested,
    ScrollTopFor,
    TakeScrollRequest,
} from './codeRange.js';
import { StatusText } from './codeStatus.js';
import {
    ActivateTab,
    ActiveTab,
    BaseOf,
    DraftOf,
    EmitCodeChange,
    IsDirty,
    IsPreview,
    KeepBase,
    MoveTabByPath,
    OpenTabs,
    PinTab,
    ProblemOf,
    SetDraft,
    SetProblem,
} from './codeState.js';
import {
    LineHeightAt,
    LineTopOffset,
    LoadCodeWrap,
    MeasureWrappedLines,
    SaveCodeWrap,
} from './codeWrap.js';

const { classes, ids, glyphs, attributes } = explorer;
const navigationClasses = navigation.classes;
const TEXT_ROOT = 'workspaceExplorer.code';
const APPLIED_KEY = 'editorDock.cardJson.applied';
const TAB_COMPONENT = 'tab.code';
const EVENT_SCROLL = 'scroll';
const EVENT_KEY_UP = 'keyup';
const EVENT_SELECT = 'select';
const EVENT_MOUSE_DOWN = 'mousedown';
const NO_DRAFT = null;
const view = {
    body: null,
    main: null,
    area: null,
    areaObserver: null,
    gutter: null,
    status: null,
    editor: null,
    tabs: null,
    banner: null,
    file: null,
    document: null,
    pendingKeys: null,
    crumbs: null,
    crumbObserver: null,
    band: null,
    hitBand: null,
    diffBands: null,
    diff: null,
    diffMode: new Set(),
    wrapOn: LoadCodeWrap(),
    lineLayout: null,
    findOpen: false,
    findQuery: viewTools.empty,
    findMatches: [],
    findIndex: viewTools.minusOne,
    findUi: null,
    findFocusPending: false,
    range: null,
    scrollToRange: false,
    scrollTops: new Map(),
};
const uiListeners = new Set();
const shortcutHandlers = new Map();

function emitUiChange()
{
    for (const listener of [...uiListeners])
    {
        listener();
    }
}

/** Notifies callers whenever wrap, find, diff, active file or bookmark UI state changes. */
export function OnCodeUiChange(listener)
{
    uiListeners.add(listener);
    return () => uiListeners.delete(listener);
}

/** Registers keyboard shortcut handlers inside the Code editor textarea. */
export function RegisterCodeShortcut(key, handler)
{
    shortcutHandlers.set(key, handler);
}
const LINE_HEIGHT_PROPERTY = 'lineHeight';
const SETTLE_TRIES = 6;
const NO_TRIES = 0;
const ONE_TRY = 1;
const TOP_LINES_SHOWN = 2;
const EVENT_DOUBLE_CLICK = 'dblclick';
const FALLBACK_LINE_HEIGHT = 18;
const NO_PADDING = 0;

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function currentText()
{
    return view.area?.value ?? '';
}

function tabLabel(file)
{
    return `${file.name}${
        IsDirty(file.path)
            ? glyphs.dirty
            : ''
    }`;
}

// The preview tab shows in italics; double-clicking it keeps it, like editing it does.
function markPreview(tab, file)
{
    if (!IsPreview(file.path))
    {
        return;
    }
    tab.classList.add(navigationClasses.preview);
    tab.title = `${file.path}\n${words('previewTip')}`;
    tab.addEventListener(EVENT_DOUBLE_CLICK, () => PinTab(file.path));
}

function buildTab(file)
{
    return MakeTab(TAB_COMPONENT, {
        label: tabLabel(file),
        title: file.path,
        active: file.path === ActiveTab()?.path,
        data: {
            [explorer.attributes.path]: file.path,
            [kit.reorder.itemKeyDataKey]: file.path,
        },
        onSelect: () => ActivateTab(file.path),
        onClose: () => RequestCloseTab(file),
        extra: (tab) => markPreview(tab, file),
    });
}

function currentBaselineText()
{
    if (!view.file || !view.document)
    {
        return '';
    }
    const base = view.document.baselineText;
    if (base !== undefined && base !== view.document.text)
    {
        return base;
    }
    return BaseOf(view.file.path) ?? base ?? view.document.text;
}

function activeDiff()
{
    if (!view.file || !view.document)
    {
        return null;
    }
    const text = DraftOf(view.file.path) ?? view.area?.value ?? view.document.text;
    return ComputeLineDiff(currentBaselineText(), text);
}

function isDiffOpen(path)
{
    return Boolean(path) && view.diffMode.has(path);
}

function toggleDiffMode()
{
    if (!view.file)
    {
        return;
    }
    const path = view.file.path;
    if (view.diffMode.has(path))
    {
        view.diffMode.delete(path);
    }
    else
    {
        view.diffMode.add(path);
    }
    if (view.body?.isConnected)
    {
        view.body.replaceChildren(buildMain());
        settlePendingKeys();
        settleScroll();
    }
    emitUiChange();
}

function buildDiffToggle()
{
    if (!view.file || !view.document?.exists)
    {
        return null;
    }
    const diff = activeDiff();
    const open = isDiffOpen(view.file.path);
    const label = diff?.hasChanges
        ? StudioText(DiffViewTextKeys.buttonCounts, {
            added: diff.totalAdded,
            removed: diff.totalRemoved,
        })
        : StudioText(DiffViewTextKeys.button);
    const button = El(DomTag.Button, classes.codeDiffBtn, label);
    button.classList.toggle(classes.codeDiffBtnOn, open);
    button.disabled = !open && !diff?.hasChanges;
    button.title = open
        ? StudioText(DiffViewTextKeys.hideTip)
        : diff?.hasChanges
            ? StudioText(DiffViewTextKeys.showTip)
            : StudioText(DiffViewTextKeys.noChangesTip);
    button.addEventListener(DomEvent.Click, toggleDiffMode);
    return button;
}

function buildTabs()
{
    const bar = El(DomTag.Div, classes.codeTabs);
    OpenTabs().forEach((file) => bar.append(buildTab(file)));
    MakeReorderable(bar, {
        itemSelector: explorer.selectors.codeTab,
        axis: explorer.reorderAxis,
        onMove: (from, to, keys) => MoveTabByPath(keys[from], keys[to]),
    });
    const spacer = El(DomTag.Span, classes.grow);
    bar.append(spacer);
    const toggle = buildDiffToggle();
    if (toggle)
    {
        const actions = El(DomTag.Div, classes.codeTabActions);
        actions.append(toggle);
        bar.append(actions);
    }
    InstallTabStripOverflow(bar, {
        tabSelector: explorer.selectors.codeTab,
        insertBefore: spacer,
    });
    return bar;
}

async function applyActive()
{
    const { file, document } = view;
    if (!file)
    {
        return;
    }
    const text = DraftOf(file.path) ?? currentText();
    if (!(await MayApplyEdits(file)))
    {
        return;
    }
    const result = await ApplyEditAsync(file, document, text);
    if (result.ok)
    {
        Toast(StudioText(APPLIED_KEY, { name: result.name }));
        EmitCodeChange();
        return;
    }
    refreshChrome();
}

function revertActive()
{
    RevertEdit(view.file);
    EmitCodeChange();
}

function bannerButton(className, name, run)
{
    const button = El(DomTag.Button, className, words(name));
    button.title = words(`${name}Tip`);
    button.addEventListener(DomEvent.Click, run);
    return button;
}

function buildBanner()
{
    const { file, document } = view;
    const dirty = IsDirty(file.path);
    if (document.writable && !dirty)
    {
        return null;
    }
    const banner = El(DomTag.Div, classes.banner);
    banner.append(El(
        DomTag.Span,
        '',
        dirty
            ? words('edited')
            : document.notice,
    ));
    if (dirty)
    {
        banner.append(
            El(DomTag.Span, classes.grow),
            bannerButton(classes.control, 'revert', revertActive),
            bannerButton(classes.primary, 'apply', applyActive),
        );
    }
    return banner;
}

function isInRange(number)
{
    const { range } = view;
    return Boolean(range) && number >= range.startLine && number <= range.endLine;
}

function decorateGutterLine(line, number, problem, diff)
{
    if (view.file && HasBookmark(view.file.path, number))
    {
        line.classList.add(classes.gutterBookmark);
    }
    if (isInRange(number))
    {
        line.classList.add(navigationClasses.inRange);
    }
    const change = diff?.changedLines?.get(number);
    if (change === DiffChangeKind.added)
    {
        line.classList.add(classes.gutterAdded);
    }
    else if (change === DiffChangeKind.modified)
    {
        line.classList.add(classes.gutterModified);
    }
    if (diff?.deletedAfter?.has(number))
    {
        line.classList.add(classes.gutterDeletedAfter);
    }
    if (number === ONE_TRY && diff?.deletedAfter?.has(NO_TRIES))
    {
        line.classList.add(classes.gutterDeletedBefore);
    }
    if (problem?.line === number)
    {
        line.classList.add(classes.gutterError);
        line.title = problem.message;
    }
}

function buildGutterLine(number, problem, diff, heightPx)
{
    const line = El(DomTag.Div, classes.gutterLine);
    if (heightPx)
    {
        line.style.height = `${heightPx}${viewTools.unitPx}`;
    }
    decorateGutterLine(line, number, problem, diff);
    const dot = El(DomTag.Span, classes.gutterDot);
    dot.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        if (view.file)
        {
            ToggleBookmark(view.file.path, number);
            paintGutter();
            emitUiChange();
        }
    });
    const num = El(DomTag.Span, classes.gutterNumber, String(number));
    line.addEventListener(DomEvent.Click, () => JumpCodeToLine(number));
    line.append(dot, num);
    return line;
}

function lineMetrics()
{
    const style = getComputedStyle(view.area);
    const lineHeight = parseFloat(style[LINE_HEIGHT_PROPERTY]) || FALLBACK_LINE_HEIGHT;
    return {
        lineHeight,
        paddingTop: (parseFloat(style.paddingTop) || NO_PADDING) + view.area.offsetTop,
        scrollTop: view.area.scrollTop,
        heights: view.lineLayout?.heights,
        tops: view.lineLayout?.tops,
    };
}

function diffBandMetrics()
{
    const style = getComputedStyle(view.area);
    const lineHeight = parseFloat(style[LINE_HEIGHT_PROPERTY]) || FALLBACK_LINE_HEIGHT;
    return {
        lineHeight,
        paddingTop: parseFloat(style.paddingTop) || NO_PADDING,
        scrollTop: view.area.scrollTop,
        viewportHeight: view.area.clientHeight || NO_PADDING,
        heights: view.lineLayout?.heights,
        tops: view.lineLayout?.tops,
    };
}

function measureLayout()
{
    if (!view.area)
    {
        view.lineLayout = null;
        return;
    }
    const style = getComputedStyle(view.area);
    const lineHeight = parseFloat(style[LINE_HEIGHT_PROPERTY]) || FALLBACK_LINE_HEIGHT;
    view.lineLayout = MeasureWrappedLines(view.area, currentText(), lineHeight, view.wrapOn);
}

function paintRange()
{
    view.range = MarkedRange(view.file.path, currentText());
    PlaceRangeBand(view.band, view.range, lineMetrics());
}

function paintFindHit()
{
    if (!view.hitBand)
    {
        return;
    }
    const match = view.findOpen ? view.findMatches[view.findIndex] : null;
    view.hitBand.hidden = !match;
    if (!match || !view.area)
    {
        return;
    }
    const metrics = lineMetrics();
    const top = metrics.paddingTop + LineTopOffset(metrics, match.line) - metrics.scrollTop;
    const height = LineHeightAt(metrics, match.line);
    view.hitBand.style.top = `${top}${viewTools.unitPx}`;
    view.hitBand.style.height = `${height}${viewTools.unitPx}`;
}

function paintGutter()
{
    measureLayout();
    paintRange();
    const diff = activeDiff();
    view.diff = diff;
    const problem = ProblemOf(view.file.path);
    const heights = view.lineLayout?.heights;
    view.gutter.replaceChildren(
        ...LineNumbers(currentText()).map((number, index) => buildGutterLine(
            number,
            problem,
            diff,
            view.wrapOn ? heights?.[index] : null,
        )),
    );
    view.gutter.scrollTop = view.area.scrollTop;
    PaintDiffBands(view.diffBands, diff, diffBandMetrics());
    paintFindHit();
}

function scrollLineTop(lineNumber)
{
    const metrics = lineMetrics();
    const above = Math.max(viewTools.one, lineNumber - viewTools.scrollPaddingLines);
    return Math.max(viewTools.zero, LineTopOffset(metrics, above));
}

function selectRangeInArea(range, focusArea = true)
{
    if (!view.area || !range)
    {
        return;
    }
    if (focusArea)
    {
        view.area.focus({ preventScroll: true });
    }
    view.area.setSelectionRange(range.start, range.end);
    view.area.scrollTop = scrollLineTop(range.startLine ?? range.line ?? viewTools.one);
    view.gutter.scrollTop = view.area.scrollTop;
    PlaceRangeBand(view.band, view.range, lineMetrics());
    PaintDiffBands(view.diffBands, view.diff, diffBandMetrics());
    paintFindHit();
    paintStatus();
}

function jumpToPath(path)
{
    const range = PathRange(currentText(), path);
    if (!range)
    {
        return;
    }
    selectRangeInArea(range, true);
}

function buildCrumbs()
{
    return BuildCrumbBar({
        file: view.file,
        text: currentText(),
        caret: view.area.selectionStart,
        listed: CurrentExplorerFiles(),
        onJump: jumpToPath,
    });
}

// A pane resized after the bar was drawn fits it again; one observer follows the current bar.
function watchCrumbWidth(crumbs)
{
    if (typeof ResizeObserver === 'undefined')
    {
        return;
    }
    view.crumbObserver ??= new ResizeObserver(() => FitCrumbBar(view.crumbs));
    view.crumbObserver.disconnect();
    view.crumbObserver.observe(crumbs);
}

function paintCrumbs()
{
    const crumbs = buildCrumbs();
    view.crumbs.replaceWith(crumbs);
    view.crumbs = crumbs;
    FitCrumbBar(crumbs);
    watchCrumbWidth(crumbs);
}

function paintStatus()
{
    if (!view.file || !view.status)
    {
        return;
    }
    const text = view.area ? currentText() : (DraftOf(view.file.path) ?? view.document?.text ?? '');
    const caret = view.area ? view.area.selectionStart : NO_PADDING;
    if (view.area)
    {
        paintCrumbs();
    }
    const problem = ProblemOf(view.file.path);
    view.status.classList.toggle(classes.codeStatusError, Boolean(problem));
    view.status.textContent = StatusText({
        text,
        caret,
        problem,
        readOnly: !view.document.writable,
    });
}

function refreshChrome()
{
    if (!view.body?.isConnected || !view.file)
    {
        return;
    }
    const tabs = buildTabs();
    view.tabs.replaceWith(tabs);
    view.tabs = tabs;
    view.banner?.remove();
    view.banner = buildBanner();
    if (view.banner)
    {
        view.editor.prepend(view.banner);
    }
    if (view.area?.isConnected)
    {
        paintGutter();
    }
    paintStatus();
}

/** Another view (Peek) changed the shown file's draft: this editor shows the same text. */
export function ShowDraftInCode(path, text)
{
    const shown = view.area?.isConnected && view.file?.path === path;
    if (shown && text === null)
    {
        view.document = DocumentOf(view.file);
    }
    const next = text ?? view.document?.text;
    if (shown && next !== undefined && view.area.value !== next)
    {
        view.area.value = next;
        refreshChrome();
    }
}

function onInput()
{
    RecordEdit(view.file, view, currentText());
    refreshChrome();
    refreshFindMatches(false);
    emitUiChange();
}

function handleAreaShortcut(event)
{
    const lowered = event.key?.toLowerCase();
    if (event.altKey && !event.ctrlKey && !event.metaKey && lowered === viewTools.keys.wrap)
    {
        event.preventDefault();
        ToggleCodeWrap();
        return;
    }
    const mod = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
    if (!mod)
    {
        return;
    }
    if (lowered === viewTools.keys.find)
    {
        event.preventDefault();
        OpenCodeFind();
        return;
    }
    if (lowered === viewTools.keys.bookmark)
    {
        event.preventDefault();
        ToggleActiveBookmark();
        return;
    }
    if (lowered === viewTools.keys.goToLine && shortcutHandlers.has(viewTools.keys.goToLine))
    {
        event.preventDefault();
        shortcutHandlers.get(viewTools.keys.goToLine)();
    }
}

function watchAreaWidth(area)
{
    if (!globalThis.ResizeObserver)
    {
        return;
    }
    view.areaObserver ??= new ResizeObserver(() =>
    {
        if (!view.area?.isConnected || !view.gutter?.isConnected)
        {
            return;
        }
        if (view.wrapOn)
        {
            paintGutter();
            return;
        }
        PaintDiffBands(view.diffBands, view.diff, diffBandMetrics());
        paintFindHit();
    });
    view.areaObserver.disconnect();
    view.areaObserver.observe(area);
}

function applyWrapMode()
{
    if (view.editor)
    {
        view.editor.classList.toggle(classes.codeWrap, view.wrapOn);
    }
    if (view.area)
    {
        view.area.wrap = view.wrapOn ? attributes.wrapSoft : attributes.wrapOff;
    }
}

function buildArea()
{
    const area = El(DomTag.TextArea, classes.codeArea);
    area.spellcheck = false;
    area.wrap = view.wrapOn ? attributes.wrapSoft : attributes.wrapOff;
    area.value = LoadShown(view.file).text;
    area.readOnly = !view.document.writable;
    area.setAttribute(DomAttr.ariaLabel, words('editorLabel'));
    area.addEventListener(DomEvent.Input, onInput);
    area.addEventListener(DomEvent.KeyDown, handleAreaShortcut);
    [EVENT_MOUSE_DOWN, DomEvent.KeyDown].forEach((type) =>
        area.addEventListener(type, releaseKeys)
    );
    area.addEventListener(EVENT_SCROLL, () =>
    {
        view.gutter.scrollTop = area.scrollTop;
        view.scrollTops.set(view.file.path, area.scrollTop);
        PlaceRangeBand(view.band, view.range, lineMetrics());
        PaintDiffBands(view.diffBands, view.diff, diffBandMetrics());
        paintFindHit();
    });
    [EVENT_KEY_UP, DomEvent.Click, EVENT_SELECT].forEach((type) =>
        area.addEventListener(
            type,
            () =>
            {
                paintStatus();
                emitUiChange();
            },
        )
    );
    return area;
}

function clearAreaRefs()
{
    view.areaObserver?.disconnect();
    view.area = null;
    view.gutter = null;
    view.band = null;
    view.hitBand = null;
    view.diffBands = null;
    view.lineLayout = null;
}

function buildDiffEditor(editor)
{
    clearAreaRefs();
    view.diff = activeDiff();
    editor.append(BuildUnifiedDiffView(view.diff));
    if (view.banner)
    {
        editor.prepend(view.banner);
    }
    return editor;
}

function buildEditor()
{
    const editor = El(DomTag.Div, classes.codeEditor);
    editor.classList.toggle(classes.codeWrap, view.wrapOn);
    view.editor = editor;
    const previousPath = view.file?.path;
    view.file = ActiveTab();
    if (view.file?.path !== previousPath)
    {
        view.findIndex = viewTools.minusOne;
    }
    if (!view.file)
    {
        clearAreaRefs();
        editor.append(El(DomTag.Div, classes.empty, words('empty')));
        return editor;
    }
    view.document = LoadShown(view.file).document;
    view.banner = buildBanner();
    if (isDiffOpen(view.file.path))
    {
        return buildDiffEditor(editor);
    }
    view.gutter = El(DomTag.Div, classes.codeGutter);
    view.area = buildArea();
    view.band = BuildRangeBand(view.file.path);
    view.hitBand = El(DomTag.Div, viewTools.hitClass);
    view.hitBand.hidden = true;
    view.diffBands = BuildDiffBandsLayer();
    view.scrollToRange = TakeScrollRequest(view.file.path);
    editor.append(view.gutter, view.diffBands, view.area, view.band, view.hitBand);
    watchAreaWidth(view.area);
    if (view.banner)
    {
        editor.prepend(view.banner);
    }
    return editor;
}

function refreshFindMatches(jumpToMatch)
{
    if (!view.findUi)
    {
        return;
    }
    const text = view.area ? currentText() : viewTools.empty;
    view.findMatches = FindMatches(text, view.findQuery);
    const hasQuery = Boolean(view.findQuery);
    if (!view.findMatches.length)
    {
        view.findIndex = viewTools.minusOne;
        view.findUi.setCount(viewTools.minusOne, viewTools.zero, hasQuery);
        paintFindHit();
        return;
    }
    if (view.findIndex < viewTools.zero || view.findIndex >= view.findMatches.length)
    {
        const offset = view.area?.selectionStart ?? viewTools.zero;
        view.findIndex = MatchNearOffset(view.findMatches, offset);
    }
    view.findUi.setCount(view.findIndex, view.findMatches.length, hasQuery);
    paintFindHit();
    if (jumpToMatch)
    {
        selectRangeInArea(view.findMatches[view.findIndex], false);
    }
}

function stepFindMatch(delta)
{
    if (!view.findMatches.length)
    {
        refreshFindMatches(true);
        return;
    }
    view.findIndex = NextMatchIndex(view.findMatches.length, view.findIndex, delta);
    view.findUi?.setCount(view.findIndex, view.findMatches.length, Boolean(view.findQuery));
    selectRangeInArea(view.findMatches[view.findIndex], false);
}

function mountFindBar()
{
    if (!view.findOpen || !view.area)
    {
        view.findUi = null;
        return null;
    }
    view.findUi = BuildFindBar({
        initialQuery: view.findQuery,
        onQuery: (query) =>
        {
            view.findQuery = query;
            view.findIndex = viewTools.minusOne;
            refreshFindMatches(true);
        },
        onStep: stepFindMatch,
        onClose: CloseCodeFind,
    });
    refreshFindMatches(false);
    return view.findUi.bar;
}

function buildMain()
{
    const main = El(DomTag.Div, classes.codeMain);
    view.main = main;
    const editor = buildEditor();
    view.tabs = buildTabs();
    view.status = El(DomTag.Div, classes.codeStatus);
    view.crumbs = El(DomTag.Div);
    const findBar = mountFindBar();
    if (findBar)
    {
        main.append(view.tabs, view.crumbs, findBar, editor, view.status);
    }
    else
    {
        main.append(view.tabs, view.crumbs, editor, view.status);
    }
    if (view.area)
    {
        paintGutter();
        paintStatus();
    }
    else if (view.file)
    {
        paintStatus();
    }
    return main;
}

// Selects the lines of the keys asked for and scrolls them near the top. The dock may attach the
// body a moment after it is drawn, so an area not in the page yet is tried again next frame.
function settlePendingKeys(triesLeft = SETTLE_TRIES)
{
    const pending = view.pendingKeys;
    if (!pending || pending.path !== view.file?.path)
    {
        return;
    }
    if (!view.area?.isConnected)
    {
        if (triesLeft > NO_TRIES)
        {
            requestAnimationFrame(() => settlePendingKeys(triesLeft - ONE_TRY));
        }
        return;
    }
    const range = pending.line
        ? LineRange(view.area.value, pending.line)
        : KeyLineRange(view.area.value, pending.keys);
    if (!range)
    {
        return;
    }
    paintGutter();
    selectRangeInArea(range, true);
}

function settledScrollTop()
{
    const metrics = lineMetrics();
    return RestoredScrollTop({
        revealPending: view.pendingKeys?.path === view.file.path,
        scrollToRange: view.scrollToRange,
        range: view.range,
        lineHeight: metrics.lineHeight,
        metrics,
        saved: view.scrollTops.get(view.file.path),
    });
}

// Puts the editor where it was (or at the marked range, once, after a follow) when the area is in
// the page; the dock may attach the body a moment after it is drawn. The caret and focus stay.
function settleScroll(triesLeft = SETTLE_TRIES)
{
    if (!view.area)
    {
        return;
    }
    if (!view.area.isConnected)
    {
        if (triesLeft > NO_TRIES)
        {
            requestAnimationFrame(() => settleScroll(triesLeft - ONE_TRY));
        }
        return;
    }
    paintGutter();
    const top = settledScrollTop();
    view.scrollToRange = false;
    if (top !== undefined)
    {
        view.area.scrollTop = top;
        view.gutter.scrollTop = top;
    }
    paintRange();
    PaintDiffBands(view.diffBands, view.diff, diffBandMetrics());
    paintFindHit();
}

/**
 * Asks the Code view to select the lines of these top-level JSON keys in the file, on every draw
 * until the person clicks or types in the editor.
 */
export function RevealKeys(path, keys)
{
    view.pendingKeys = {
        path,
        keys,
    };
}

/** Asks the Code view to select one line of the file (from 1), the way RevealKeys does. */
export function RevealLine(path, line)
{
    view.pendingKeys = {
        path,
        line,
    };
}

function releaseKeys()
{
    view.pendingKeys = null;
}

/** Applies the shown file's edits (Ctrl+S); false when there is nothing to apply. */
export function ApplyShownCodeEdits()
{
    const { file, document } = view;
    if (!file || !document?.writable || !IsDirty(file.path))
    {
        return false;
    }
    applyActive();
    return true;
}

// The shown editor stays when its file, its text and what is asked of it are unchanged, so a
// change that only adds or removes tabs never costs the focus, the caret or the native undo.
function keepsEditor()
{
    const file = ActiveTab();
    return Boolean(file) && EditorStays({
        shownPath: view.area?.isConnected
            ? view.file?.path
            : null,
        activePath: file.path,
        shownText: view.document?.text,
        liveText: DocumentOf(file).text,
        revealPending: view.pendingKeys?.path === file.path,
        scrollRequested: ScrollRequested(file.path),
    });
}

/** True when word wrap is active in the Code editor. */
export function IsCodeWrapOn()
{
    return view.wrapOn;
}

/** Toggles word wrap in the Code editor, persists it and re-aligns gutter and diff bands. */
export function ToggleCodeWrap()
{
    view.wrapOn = !view.wrapOn;
    SaveCodeWrap(view.wrapOn);
    applyWrapMode();
    if (view.area?.isConnected && view.gutter?.isConnected)
    {
        paintGutter();
    }
    emitUiChange();
    return view.wrapOn;
}

/** True while the inline Find bar is open in the Code pane. */
export function IsCodeFindOpen()
{
    return view.findOpen;
}

/** Opens (and focuses) the inline Find bar without rebuilding the editor textarea. */
export function OpenCodeFind()
{
    const file = ActiveTab();
    if (!file)
    {
        return false;
    }
    const wasDiff = isDiffOpen(file.path);
    if (wasDiff)
    {
        view.diffMode.delete(file.path);
    }
    view.findOpen = true;
    view.findFocusPending = true;
    if (view.body?.isConnected)
    {
        if (wasDiff || !view.area?.isConnected || view.file?.path !== file.path)
        {
            view.body.replaceChildren(buildMain());
            settleScroll();
        }
        else if (!view.findUi?.bar?.isConnected)
        {
            const bar = mountFindBar();
            if (bar)
            {
                view.editor.before(bar);
            }
        }
        view.findFocusPending = false;
        view.findUi?.input?.focus();
        view.findUi?.input?.select();
    }
    emitUiChange();
    return true;
}

/** Closes the inline Find bar and returns focus to the editor. */
export function CloseCodeFind()
{
    if (!view.findOpen)
    {
        return;
    }
    view.findOpen = false;
    view.findFocusPending = false;
    view.findUi?.bar?.remove();
    view.findUi = null;
    paintFindHit();
    view.area?.focus();
    emitUiChange();
}

/** Toggles the inline Find bar in the Code pane. */
export function ToggleCodeFind()
{
    if (view.findOpen)
    {
        CloseCodeFind();
        return false;
    }
    return OpenCodeFind();
}

/** True when unified Diff view is active for the currently open Code file. */
export function IsCodeDiffOpen()
{
    return isDiffOpen(view.file?.path);
}

/** Toggles unified Diff view on the active Code file. */
export function ToggleCodeDiff()
{
    if (!view.file)
    {
        return { ok: false, open: false, hasChanges: false };
    }
    const open = isDiffOpen(view.file.path);
    const diff = activeDiff();
    if (!open && !diff?.hasChanges)
    {
        return { ok: false, open: false, hasChanges: false };
    }
    toggleDiffMode();
    return { ok: true, open: isDiffOpen(view.file.path), hasChanges: Boolean(diff?.hasChanges) };
}

function fileWritable(file)
{
    return Boolean(
        view.file?.path === file.path
            ? view.document?.writable
            : DocumentOf(file).writable,
    );
}

function fileHasChanges(file, text)
{
    if (view.file?.path === file.path && view.document)
    {
        return Boolean(activeDiff()?.hasChanges);
    }
    const doc = DocumentOf(file);
    const baseline = doc.baselineText !== undefined && doc.baselineText !== doc.text
        ? doc.baselineText
        : (BaseOf(file.path) ?? doc.baselineText ?? doc.text);
    return text !== baseline;
}

/** Summary of the active Code tab for toolbar state and dialogs. */
export function ActiveCodeInfo()
{
    const file = ActiveTab();
    if (!file)
    {
        return {
            hasFile: false,
            writable: false,
            lineCount: viewTools.zero,
            currentLine: viewTools.one,
            fileName: viewTools.empty,
            path: null,
            hasChanges: false,
            diffOpen: false,
            bookmarkCount: viewTools.zero,
            onBookmark: false,
        };
    }
    const text = view.area && view.file?.path === file.path
        ? currentText()
        : (DraftOf(file.path) ?? DocumentOf(file).text);
    const caret = view.area && view.file?.path === file.path
        ? view.area.selectionStart
        : viewTools.zero;
    const currentLine = CaretPosition(text, caret).line;
    return {
        hasFile: true,
        writable: fileWritable(file),
        lineCount: LineCount(text),
        currentLine,
        fileName: file.name,
        path: file.path,
        hasChanges: fileHasChanges(file, text),
        diffOpen: isDiffOpen(file.path),
        bookmarkCount: BookmarksOf(file.path).length,
        onBookmark: HasBookmark(file.path, currentLine),
    };
}

/** Selects and scrolls to 1-based `line` in the active Code file. */
export function JumpCodeToLine(line)
{
    if (!view.file)
    {
        return false;
    }
    if (isDiffOpen(view.file.path))
    {
        toggleDiffMode();
    }
    if (!view.area)
    {
        return false;
    }
    const range = LineRange(currentText(), line);
    if (!range)
    {
        return false;
    }
    selectRangeInArea(range, true);
    return true;
}

/** Formats valid JSON in the active writable Code file with standard 2-space indentation. */
export function FormatActiveCodeJson()
{
    if (view.file && isDiffOpen(view.file.path))
    {
        toggleDiffMode();
    }
    if (!view.file || !view.area)
    {
        return { ok: false, noFile: true };
    }
    if (!view.document?.writable)
    {
        return { ok: false, readOnly: true };
    }
    const text = currentText();
    const broken = JsonProblem(text);
    if (broken)
    {
        SetProblem(view.file.path, broken);
        refreshChrome();
        if (broken.line)
        {
            JumpCodeToLine(broken.line);
        }
        return { ok: false, problem: broken };
    }
    const formatted = JSON.stringify(JSON.parse(text), null, explorer.json.indent);
    if (formatted === text)
    {
        return { ok: true, changed: false };
    }
    view.area.value = formatted;
    RecordEdit(view.file, view, formatted);
    refreshChrome();
    refreshFindMatches(false);
    emitUiChange();
    return { ok: true, changed: true };
}

/** Validates JSON syntax in the active Code file and highlights any error line. */
export function ValidateActiveCodeJson()
{
    if (!view.file)
    {
        return { ok: false, noFile: true };
    }
    const fallbackText = DraftOf(view.file.path) ?? view.document?.text ?? viewTools.empty;
    const text = view.area ? currentText() : fallbackText;
    const broken = JsonProblem(text);
    SetProblem(view.file.path, broken);
    refreshChrome();
    if (broken)
    {
        if (broken.line)
        {
            JumpCodeToLine(broken.line);
        }
        return { ok: false, problem: broken, fileName: view.file.name };
    }
    return { ok: true, fileName: view.file.name };
}

/** Toggles a bookmark on the current caret line in the active Code file. */
export function ToggleActiveBookmark()
{
    if (!view.file || !view.area)
    {
        return { ok: false };
    }
    const line = CaretPosition(currentText(), view.area.selectionStart).line;
    const added = ToggleBookmark(view.file.path, line);
    paintGutter();
    emitUiChange();
    return { ok: true, line, added };
}

/** Jumps to the next (`step > 0`) or previous (`step < 0`) bookmark in the active Code file. */
export function JumpActiveBookmark(step)
{
    if (view.file && isDiffOpen(view.file.path))
    {
        toggleDiffMode();
    }
    if (!view.file || !view.area)
    {
        return { ok: false, line: null };
    }
    const maxLine = LineCount(currentText());
    for (const line of BookmarksOf(view.file.path))
    {
        if (line > maxLine)
        {
            ToggleBookmark(view.file.path, line);
        }
    }
    const current = CaretPosition(currentText(), view.area.selectionStart).line;
    const target = step > viewTools.zero
        ? NextBookmark(view.file.path, current)
        : PrevBookmark(view.file.path, current);
    if (!target || !JumpCodeToLine(target))
    {
        emitUiChange();
        return { ok: false, line: null };
    }
    return { ok: true, line: target };
}

/** Draws the Code view: tabs, editor and status; the editor itself only when it must change. */
export function PaintCode()
{
    if (!view.body?.isConnected)
    {
        emitUiChange();
        return;
    }
    if (keepsEditor())
    {
        refreshChrome();
        emitUiChange();
        return;
    }
    view.body.replaceChildren(buildMain());
    settlePendingKeys();
    settleScroll();
    emitUiChange();
}

/** True while K is drawn on the page. */
export function IsCodeShown()
{
    return Boolean(view.body?.isConnected);
}

/** True while the shown file's edits are not applied, so the view must not be redrawn. */
export function CodeHasEdits()
{
    const file = ActiveTab();
    return Boolean(file) && IsDirty(file.path);
}

/** Fills K's body. */
export function DrawCodeBody(body)
{
    view.body = body;
    body.id = ids.codeView;
    view.body.replaceChildren(buildMain());
    settlePendingKeys();
    settleScroll();
    if (view.findFocusPending && view.findUi?.input)
    {
        view.findFocusPending = false;
        requestAnimationFrame(() =>
        {
            view.findUi?.input?.focus();
            view.findUi?.input?.select();
        });
    }
    emitUiChange();
}
