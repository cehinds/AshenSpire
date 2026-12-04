// The D header's views. Properties shows the card sections; every other view moves the Studio
// element that already does that job (Design, Weights, Card icons, Game rules, Play, Deck lists)
// into the page and starts it, the way the old customization pane did.
import inspector from '../config/inspector.json' with { type: 'json' };
import workspace from '../config/workspace.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { StudioUi } from '../../studioState.js';
import { RenderArtTab } from '../../artTab.js';
import { OpenGameRules } from '../../gameRulesHost.js';
import { EnsurePlayViewLoaded } from '../../playView.js';
import { RenderWeights } from '../../weightsPanel.js';
import { El } from '../kit/el.js';
import { CurrentView, SetCurrentView } from './inspectorState.js';

const { classes, tags, views } = inspector;
const VIEW_TEXT = 'workspaceInspector.views';
const MISSING_TEXT = 'workspaceInspector.header.viewMissing';
const CURRENT_MARK = '✓';
const NOTE_KEY = '$note';
const IMPORTANT = 'important';
const noHome = { mounted: null, parent: null, nextSibling: null, page: null };
const mounted = { ...noHome };

const StartActions = Object.freeze({
    renderArt: () => RenderArtTab(),
    renderWeights: () => RenderWeights(),
    showIcons: () => StudioUi.cardIconsUi?.Show(),
    openRules: () => OpenGameRules(),
    loadPlay: () => EnsurePlayViewLoaded(),
    refreshDecks: () => StudioUi.deckListPanelUi?.refresh(),
});

function viewSpec(viewId)
{
    return views.list.find((view) => view.id === viewId);
}

function elementOf(view)
{
    const { selector, handle } = view.mount;
    return selector
        ? document.querySelector(selector)
        : StudioUi[handle]?.element ?? null;
}

function styleMounted(element)
{
    Object.entries(views.mountedStyle)
        .filter(([property]) => property !== NOTE_KEY)
        .forEach(([property, value]) => element.style.setProperty(property, value, IMPORTANT));
}

function unstyleMounted(element)
{
    Object.keys(views.mountedStyle)
        .filter((property) => property !== NOTE_KEY)
        .forEach((property) => element.style.removeProperty(property));
}

function rememberHome(element, page)
{
    if (mounted.mounted !== element)
    {
        releaseMounted();
        mounted.parent = element.parentNode;
        mounted.nextSibling = element.nextSibling;
    }
    mounted.mounted = element;
    mounted.page = page;
    styleMounted(element);
}

function releaseMounted()
{
    const { mounted: element, parent, nextSibling } = mounted;
    if (element)
    {
        unstyleMounted(element);
    }
    if (element && parent?.isConnected)
    {
        parent.insertBefore(element, nextSibling?.parentNode === parent
            ? nextSibling
            : null);
    }
    Object.assign(mounted, noHome);
}

/** Gives a mounted Studio element back to where it lives when its page is no longer drawn. */
export function ReleaseUndrawnView()
{
    if (mounted.mounted && !mounted.page?.isConnected)
    {
        releaseMounted();
    }
}

/** Gives the mounted element back at once, for a switch to Properties. */
export function ReleaseView()
{
    releaseMounted();
}

/** True when the header shows the card sections rather than another view. */
export function IsPropertiesView()
{
    return CurrentView() === views.default;
}

/** The view's label. */
export function ViewLabel(viewId)
{
    return StudioText(`${VIEW_TEXT}.${viewId}`);
}

/** The view menu's entries, the current one marked. */
export function ViewMenuItems()
{
    return views.list.map((view) => (
        {
            icon: view.icon,
            label: ViewLabel(view.id),
            tip: StudioText(`${VIEW_TEXT}.tips.${view.id}`),
            hint: CurrentView() === view.id
                ? CURRENT_MARK
                : '',
            run: () => SetCurrentView(view.id),
        }
    ));
}

function startOnceDrawn(view)
{
    queueMicrotask(() => StartActions[view.start]?.());
}

/** The page of the current view: its Studio element inside .d-page, hosted and started. */
export function RenderDView()
{
    const view = viewSpec(CurrentView());
    const page = El(tags.div, classes.dPage);
    page.setAttribute(workspace.hostedAttribute, '');
    const element = elementOf(view);
    if (!element)
    {
        page.append(El(tags.div, classes.muted, StudioText(MISSING_TEXT)));
        return page;
    }
    rememberHome(element, page);
    page.append(element);
    startOnceDrawn(view);
    return page;
}
