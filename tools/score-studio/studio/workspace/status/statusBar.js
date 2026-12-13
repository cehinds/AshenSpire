// The status bar along the bottom, drawn in the mockup's markup: gallery zoom, problems, then the
// draft, layout and Git branch. The values come from Studio's status items (studio/status/*);
// the pure view-model functions below shape them for the markup and are tested on their own.
import kit from '../config/kit.json' with { type: 'json' };
import review from '../review/review.json' with { type: 'json' };
import { StudioUi } from '../../studioState.js';
import { PanelSession } from '../instances/storage.js';
import status from '../config/status.json' with { type: 'json' };
import workspace from '../config/workspace.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { OnStudioEvent } from '../../studioEvents.js';
import { Create as CreateBranch } from '../../status/branchStatus.js';
import { Create as CreateDraft } from '../../status/draftStatus.js';
import { Create as CreateLayout } from '../../status/layoutStatus.js';
import { Create as CreateProblems } from '../../status/problemsStatus.js';
import { Create as CreateZoom } from '../../status/zoomStatus.js';
import { El } from '../kit/el.js';
import {
    BranchView,
    ClampPercent,
    IssueView,
    ParsePercent,
    PercentText,
} from './statusModel.js';
import { BindMenu } from '../kit/menu.js';
import { CurrentBranch } from '../../git/branchState.js';

const { classes, ids, items, zoom: zoomConfig } = status;
const TEXT = 'workspaceStatus';
const NO_VALUE = '';
const actions = {
    openErrors: null,
    openGit: null,
};
let zoomRead = null;
let repaintQueued = false;

/** Names what the issues button and the branch item do: { openErrors, openGit } functions. */
export function SetStatusActions(changes)
{
    Object.assign(actions, changes);
}

function bindAction(button, action)
{
    if (!action)
    {
        button.disabled = true;
        button.title = StudioText(kit.textKeys.notWired);
        return;
    }
    button.addEventListener(DomEvent.Click, action);
}

function readers()
{
    const context = {
        document,
        text: StudioText,
        options: {},
    };
    return {
        branch: CreateBranch(context),
        problems: CreateProblems(context),
        layout: CreateLayout(context),
        draft: CreateDraft({
            ...context,
            options: { pillId: ids.draftPill },
        }),
        zoom: CreateZoom({
            ...context,
            options: {
                outputId: ids.output,
                sliderId: ids.slider,
            },
        }),
    };
}

function currentPercent()
{
    return ParsePercent(zoomRead?.()) ?? zoomConfig.defaultPercent;
}

function setTileWidth()
{
    const slider = document.getElementById(ids.slider);
    const frame = document.getElementById(workspace.frameId);
    if (slider && frame)
    {
        frame.style.setProperty(zoomConfig.widthProperty, `${slider.value}px`);
    }
}

function chooseZoom(percent)
{
    zoomRead?.Choose(ClampPercent(percent));
    setTileWidth();
}

function zoomStepEntries()
{
    const current = currentPercent();
    return zoomConfig.steps.map(step => ({
        icon: step === current
            ? zoomConfig.activeGlyph
            : NO_VALUE,
        label: PercentText(step),
        run: () => chooseZoom(step),
    }));
}

function commitZoomInput(input)
{
    const typed = parseFloat(input.value);
    if (Number.isFinite(typed))
    {
        chooseZoom(typed);
    }
    input.value = PercentText(currentPercent());
}

function bindZoomInput(input)
{
    input.addEventListener(DomEvent.Focus, () => input.select());
    input.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.key === zoomConfig.enterKey)
        {
            input.blur();
        }
        if (event.key !== zoomConfig.escapeKey)
        {
            return;
        }
        input.value = PercentText(currentPercent());
        input.blur();
    });
    input.addEventListener(DomEvent.Change, () => commitZoomInput(input));
}

function buildZoomBox()
{
    const wrap = El(DomTag.Span, classes.zoomBox);
    const input = El(DomTag.Input, classes.zoomInput);
    input.id = ids.zoomInput;
    input.title = StudioText(`${TEXT}.zoom.tip`);
    input.setAttribute(kit.menu.ariaLabelAttribute, StudioText(`${TEXT}.zoom.label`));
    bindZoomInput(input);
    const caret = El(DomTag.Button, classes.zoomCaret, zoomConfig.caretGlyph);
    caret.title = StudioText(`${TEXT}.zoom.caretTip`);
    BindMenu(caret, zoomStepEntries);
    wrap.append(input, caret);
    return wrap;
}

function buildIssuesButton(problemCount)
{
    const view = IssueView(problemCount);
    const button = El(DomTag.Button, `${classes.item} ${classes.issues}`);
    button.title = StudioText(`${TEXT}.issues.tip`);
    if (view.hasIssues)
    {
        const errorGlyph = StudioText(`${TEXT}.issues.errorGlyph`);
        const warningGlyph = StudioText(`${TEXT}.issues.warningGlyph`);
        button.append(
            El(DomTag.Span, classes.bad, `${errorGlyph} ${view.errors}`),
            El(DomTag.Span, classes.warn, `${warningGlyph} ${view.warnings}`),
        );
    }
    else
    {
        button.append(
            El(DomTag.Span, classes.ok, StudioText(`${TEXT}.issues.okGlyph`)),
            El(DomTag.Span, NO_VALUE, StudioText(`${TEXT}.issues.none`)),
        );
    }
    bindAction(button, actions.openErrors);
    return button;
}

function buildBranchItem(shortName)
{
    const view = BranchView(CurrentBranch(), shortName);
    const item = El(DomTag.Button, classes.item, view.label);
    item.title = view.tip;
    item.hidden = !view.visible;
    bindAction(item, actions.openGit);
    return item;
}

function buildTextItem(value, tipKey)
{
    const item = El(DomTag.Span, classes.item, value);
    item.title = StudioText(tipKey);
    item.hidden = value === NO_VALUE;
    return item;
}

function draftButton(value)
{
    const { words } = review;
    const project = StudioUi.projectSession;
    if (!project || PanelSession)
    {
        return buildTextItem(value, `${TEXT}.draft.tip`);
    }
    const target = project.IsDefault()
        ? words.files
        : project.Name;
    const button = El(DomTag.Button, classes.item, [words.review, value].join(review.separator));
    button.classList.add(review.classes.status);
    button.title = [words.title, words.scope, target].join(review.separator);
    button.setAttribute(review.aria, button.title);
    button.onclick = async () => (await import('../review/review.js')).OpenReview();
    return button;
}

function buildItem(name, values, zoomBox)
{
    const builders = {
        zoom: () => zoomBox,
        issues: () => buildIssuesButton(values.problems),
        grow: () => El(DomTag.Span, classes.grow),
        draft: () => draftButton(values.draft),
        layout: () => buildTextItem(values.layout, `${TEXT}.layout.tip`),
        branch: () => buildBranchItem(values.branch),
    };
    return builders[name]();
}

// A reader that fails (its Studio part is not on this page) shows nothing instead of breaking.
function safely(read)
{
    try
    {
        return String(read() ?? NO_VALUE);
    }
    catch
    {
        return NO_VALUE;
    }
}

function readValues(read)
{
    return {
        problems: safely(read.problems),
        draft: safely(read.draft),
        layout: safely(read.layout),
        branch: safely(read.branch),
    };
}

function enabledItems()
{
    return items.order.filter(name => items.enabled[name] !== false);
}

function paintStatusBar(read)
{
    const bar = document.getElementById(ids.bar);
    if (!bar)
    {
        return;
    }
    const zoomBox = bar.querySelector(`.${classes.zoomBox}`) ?? buildZoomBox();
    const input = zoomBox.querySelector(DomTag.Input);
    if (document.activeElement !== input)
    {
        input.value = PercentText(currentPercent());
    }
    const values = readValues(read);
    const audit = bar.querySelector(status.auditSelector);
    bar.replaceChildren(...enabledItems().map(name => buildItem(name, values, zoomBox)));
    if (audit)
    {
        bar.getElementsByClassName(classes.grow)[0]?.before(audit);
    }
}

function queueRepaint(read)
{
    if (repaintQueued)
    {
        return;
    }
    repaintQueued = true;
    queueMicrotask(() =>
    {
        repaintQueued = false;
        setTileWidth();
        paintStatusBar(read);
    });
}

/** Draws the status bar and keeps it in step with Studio's events. */
export function InstallStatusBar()
{
    if (!document.getElementById(ids.bar))
    {
        return false;
    }
    const read = readers();
    zoomRead = read.zoom;
    status.events.repaint.forEach(name => OnStudioEvent(name, () => queueRepaint(read)));
    setTileWidth();
    paintStatusBar(read);
    return true;
}
