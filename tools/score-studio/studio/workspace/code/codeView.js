// K, Code: the mockup's tabs, gutter, editor and status line in the pane body. The editor is a
// plain text area (no editor library is loaded), so it works without a network.
import explorer from '../config/explorerConfig.js';
import navigation from '../config/codeNavigation.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { Toast } from '../../toast.js';
import { El } from '../kit/el.js';
import { CurrentExplorerFiles } from '../explorer/explorerSource.js';
import { MakeTab } from '../panels/panelsTabs.js';
import { ApplyEditAsync, RevertEdit } from './codeApply.js';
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
import { PathRange } from './codeJsonPath.js';
import {
    EditorStays,
    JsonProblem,
    KeyLineRange,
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
    OpenTabs,
    PinTab,
    ProblemOf,
    SetDraft,
    SetProblem,
} from './codeState.js';

const { tags, classes, ids, glyphs, attributes } = explorer;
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
    area: null,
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
    diffBands: null,
    diff: null,
    diffMode: new Set(),
    range: null,
    scrollToRange: false,
    scrollTops: new Map(),
};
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
    const button = El(tags.button, classes.codeDiffBtn, label);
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
    const bar = El(tags.div, classes.codeTabs);
    OpenTabs().forEach((file) => bar.append(buildTab(file)));
    const toggle = buildDiffToggle();
    if (toggle)
    {
        const actions = El(tags.div, classes.codeTabActions);
        actions.append(toggle);
        bar.append(El(tags.span, classes.grow), actions);
    }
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
    const button = El(tags.button, className, words(name));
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
    const banner = El(tags.div, classes.banner);
    banner.append(El(
        tags.span,
        '',
        dirty
            ? words('edited')
            : document.notice,
    ));
    if (dirty)
    {
        banner.append(
            El(tags.span, classes.grow),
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

function buildGutterLine(number, problem, diff)
{
    const line = El(tags.div, classes.gutterLine);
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
    line.append(
        El(tags.span, classes.gutterDot),
        El(tags.span, classes.gutterNumber, String(number)),
    );
    return line;
}

function lineMetrics()
{
    const style = getComputedStyle(view.area);
    return {
        lineHeight: parseFloat(style[LINE_HEIGHT_PROPERTY]) || FALLBACK_LINE_HEIGHT,
        paddingTop: (parseFloat(style.paddingTop) || NO_PADDING) + view.area.offsetTop,
        scrollTop: view.area.scrollTop,
    };
}

function diffBandMetrics()
{
    const style = getComputedStyle(view.area);
    return {
        lineHeight: parseFloat(style[LINE_HEIGHT_PROPERTY]) || FALLBACK_LINE_HEIGHT,
        paddingTop: parseFloat(style.paddingTop) || NO_PADDING,
        scrollTop: view.area.scrollTop,
        viewportHeight: view.area.clientHeight || NO_PADDING,
    };
}

function paintRange()
{
    view.range = MarkedRange(view.file.path, currentText());
    PlaceRangeBand(view.band, view.range, lineMetrics());
}

function paintGutter()
{
    paintRange();
    const diff = activeDiff();
    view.diff = diff;
    const problem = ProblemOf(view.file.path);
    view.gutter.replaceChildren(
        ...LineNumbers(currentText())
            .map((number) => buildGutterLine(number, problem, diff)),
    );
    view.gutter.scrollTop = view.area.scrollTop;
    PaintDiffBands(view.diffBands, diff, diffBandMetrics());
}

function jumpToPath(path)
{
    const range = PathRange(currentText(), path);
    if (!range)
    {
        return;
    }
    view.area.focus({ preventScroll: true });
    view.area.setSelectionRange(range.start, range.end);
    view.area.scrollTop = ScrollTopFor(range, lineMetrics().lineHeight);
    view.gutter.scrollTop = view.area.scrollTop;
    PaintDiffBands(view.diffBands, view.diff, diffBandMetrics());
    paintStatus();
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
}

function buildArea()
{
    const area = El(tags.textarea, classes.codeArea);
    area.spellcheck = false;
    area.wrap = attributes.wrapOff;
    area.value = LoadShown(view.file).text;
    area.readOnly = !view.document.writable;
    area.setAttribute(attributes.ariaLabel, words('editorLabel'));
    area.addEventListener(DomEvent.Input, onInput);
    [EVENT_MOUSE_DOWN, DomEvent.KeyDown].forEach((type) =>
        area.addEventListener(type, releaseKeys)
    );
    area.addEventListener(EVENT_SCROLL, () =>
    {
        view.gutter.scrollTop = area.scrollTop;
        view.scrollTops.set(view.file.path, area.scrollTop);
        PlaceRangeBand(view.band, view.range, lineMetrics());
        PaintDiffBands(view.diffBands, view.diff, diffBandMetrics());
    });
    [EVENT_KEY_UP, DomEvent.Click, EVENT_SELECT].forEach((type) =>
        area.addEventListener(
            type,
            paintStatus,
        )
    );
    return area;
}

function buildEditor()
{
    const editor = El(tags.div, classes.codeEditor);
    view.editor = editor;
    view.file = ActiveTab();
    if (!view.file)
    {
        view.area = null;
        editor.append(El(tags.div, classes.empty, words('empty')));
        return editor;
    }
    view.document = LoadShown(view.file).document;
    view.banner = buildBanner();
    if (isDiffOpen(view.file.path))
    {
        view.area = null;
        view.gutter = null;
        view.band = null;
        view.diffBands = null;
        view.diff = activeDiff();
        editor.append(BuildUnifiedDiffView(view.diff));
        if (view.banner)
        {
            editor.prepend(view.banner);
        }
        return editor;
    }
    view.gutter = El(tags.div, classes.codeGutter);
    view.area = buildArea();
    view.band = BuildRangeBand(view.file.path);
    view.diffBands = BuildDiffBandsLayer();
    view.scrollToRange = TakeScrollRequest(view.file.path);
    editor.append(view.gutter, view.diffBands, view.area, view.band);
    if (view.banner)
    {
        editor.prepend(view.banner);
    }
    return editor;
}

function buildMain()
{
    const main = El(tags.div, classes.codeMain);
    const editor = buildEditor();
    view.tabs = buildTabs();
    view.status = El(tags.div, classes.codeStatus);
    view.crumbs = El(tags.div);
    main.append(view.tabs, view.crumbs, editor, view.status);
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
    const lineHeight = parseFloat(getComputedStyle(view.area)[LINE_HEIGHT_PROPERTY]);
    view.area.focus({ preventScroll: true });
    view.area.setSelectionRange(range.start, range.end);
    view.area.scrollTop = Math.max(0, (range.startLine - TOP_LINES_SHOWN) * lineHeight);
    view.gutter.scrollTop = view.area.scrollTop;
    PaintDiffBands(view.diffBands, view.diff, diffBandMetrics());
    paintStatus();
}

function settledScrollTop()
{
    return RestoredScrollTop({
        revealPending: view.pendingKeys?.path === view.file.path,
        scrollToRange: view.scrollToRange,
        range: view.range,
        lineHeight: lineMetrics().lineHeight,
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
    const top = settledScrollTop();
    view.scrollToRange = false;
    if (top !== undefined)
    {
        view.area.scrollTop = top;
        view.gutter.scrollTop = top;
    }
    paintRange();
    PaintDiffBands(view.diffBands, view.diff, diffBandMetrics());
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

/** Draws the Code view: tabs, editor and status; the editor itself only when it must change. */
export function PaintCode()
{
    if (!view.body?.isConnected)
    {
        return;
    }
    if (keepsEditor())
    {
        refreshChrome();
        return;
    }
    view.body.replaceChildren(buildMain());
    settlePendingKeys();
    settleScroll();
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
}
