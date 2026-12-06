// K, Code: the mockup's tabs, gutter, editor and status line in the pane body. The editor is a
// plain text area (no editor library is loaded), so it works without a network.
import explorer from '../config/explorerConfig.js';
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { Toast } from '../../toast.js';
import { El } from '../kit/el.js';
import { MakeTab } from '../panels/panelsTabs.js';
import { ApplyEdit, RevertEdit } from './codeApply.js';
import { RequestCloseTab } from './codeClose.js';
import { MayApplyEdits } from './codeConflict.js';
import { DocumentOf } from './codeDocuments.js';
import {
    JsonProblem,
    KeyLineRange,
    LineNumbers,
    LineRange,
} from './codeModel.js';
import { StatusText } from './codeStatus.js';
import {
    ActivateTab,
    ActiveTab,
    BaseOf,
    DraftOf,
    EmitCodeChange,
    IsDirty,
    KeepBase,
    OpenTabs,
    ProblemOf,
    SetDraft,
    SetProblem,
} from './codeState.js';

const { tags, classes, ids, glyphs, attributes } = explorer;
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
};
const LINE_HEIGHT_PROPERTY = 'lineHeight';
const SETTLE_TRIES = 6;
const NO_TRIES = 0;
const ONE_TRY = 1;
const TOP_LINES_SHOWN = 2;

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
    return `${file.name}${IsDirty(file.path)
        ? glyphs.dirty
        : ''}`;
}

function buildTab(file)
{
    return MakeTab(TAB_COMPONENT, {
        label: tabLabel(file),
        title: file.path,
        active: file.path === ActiveTab()?.path,
        onSelect: () => ActivateTab(file.path),
        onClose: () => RequestCloseTab(file),
    });
}

function buildTabs()
{
    const bar = El(tags.div, classes.codeTabs);
    OpenTabs().forEach((file) => bar.append(buildTab(file)));
    return bar;
}

async function applyActive()
{
    const { file, document } = view;
    if (!file)
    {
        return;
    }
    const text = currentText();
    if (!(await MayApplyEdits(file)))
    {
        return;
    }
    const result = ApplyEdit(file, document, text);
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

function buildGutterLine(number, problem)
{
    const line = El(tags.div, classes.gutterLine);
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

function paintGutter()
{
    const problem = ProblemOf(view.file.path);
    view.gutter.replaceChildren(...LineNumbers(currentText())
        .map((number) => buildGutterLine(number, problem)));
    view.gutter.scrollTop = view.area.scrollTop;
}

function paintStatus()
{
    const problem = ProblemOf(view.file.path);
    view.status.classList.toggle(classes.codeStatusError, Boolean(problem));
    view.status.textContent = StatusText({
        text: currentText(),
        caret: view.area.selectionStart,
        problem,
        readOnly: !view.document.writable,
    });
}

function refreshChrome()
{
    if (!view.area?.isConnected)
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
    paintGutter();
    paintStatus();
}

function onInput()
{
    const { file, document } = view;
    const text = currentText();
    if (BaseOf(file.path) === undefined)
    {
        KeepBase(file.path, document.text);
    }
    SetDraft(file.path, text === document.text
        ? NO_DRAFT
        : text);
    const broken = JsonProblem(text);
    SetProblem(file.path, broken && {
        line: broken.line,
        message: broken.message,
    });
    refreshChrome();
}

function buildArea()
{
    const area = El(tags.textarea, classes.codeArea);
    area.spellcheck = false;
    area.wrap = attributes.wrapOff;
    area.value = DraftOf(view.file.path) ?? view.document.text;
    area.readOnly = !view.document.writable;
    area.setAttribute(attributes.ariaLabel, words('editorLabel'));
    area.addEventListener(DomEvent.Input, onInput);
    [EVENT_MOUSE_DOWN, DomEvent.KeyDown].forEach((type) => area.addEventListener(type, releaseKeys));
    area.addEventListener(EVENT_SCROLL, () =>
    {
        view.gutter.scrollTop = area.scrollTop;
    });
    [EVENT_KEY_UP, DomEvent.Click, EVENT_SELECT].forEach((type) => area.addEventListener(
        type,
        paintStatus,
    ));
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
    view.document = DocumentOf(view.file);
    view.gutter = El(tags.div, classes.codeGutter);
    view.area = buildArea();
    view.banner = buildBanner();
    editor.append(view.gutter, view.area);
    if (view.banner)
    {
        editor.prepend(view.banner);
    }
    return editor;
}

function buildMain()
{
    const main = El(tags.div, classes.codeMain);
    view.tabs = buildTabs();
    const editor = buildEditor();
    view.status = El(tags.div, classes.codeStatus);
    main.append(view.tabs, editor, view.status);
    if (view.area)
    {
        paintGutter();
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
    paintStatus();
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

/** Draws the whole Code view: tabs, editor and status. */
export function PaintCode()
{
    if (!view.body?.isConnected)
    {
        return;
    }
    view.body.replaceChildren(buildMain());
    settlePendingKeys();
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
}
