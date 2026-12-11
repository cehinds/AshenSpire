// The D header's views. Properties shows the card sections; every other view moves the Studio
// element that already does that job (Design, Weights, Card icons, Game rules, Play, Deck lists)
// into the page and starts it, the way the old customization pane did.
import inspector from '../config/inspector.json' with { type: 'json' };
import designCfg from '../config/designStudio.json' with { type: 'json' };
import workspace from '../config/workspace.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { state, StudioUi } from '../../studioState.js';
import { RenderArtTab } from '../../artTab.js';
import { OpenGameRules } from '../../gameRulesHost.js';
import { EnsurePlayViewLoaded } from '../../playView.js';
import { RenderWeights } from '../../weightsPanel.js';
import { El } from '../kit/el.js';
import { HostElement, HostKeyOf, ReleaseHosted } from '../hosted/hostElement.js';
import { RevealPane } from '../hosted/revealPane.js';
import { TitleOf } from '../panels/panelsContext.js';
import { PlacedPanel } from '../panels/panelsQueries.js';
import { GetPanels } from '../panels/panelsStore.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { CurrentView, InspectedKind, SetCurrentView } from './inspectorState.js';
import { OpenDesignStudio } from './designStudioSurface.js';

const { classes, views } = inspector;
const VIEW_TEXT = 'workspaceInspector.views';
const MISSING_TEXT = 'workspaceInspector.header.viewMissing';
const CURRENT_MARK = '✓';
const NOTE_KEY = '$note';
const IMPORTANT = 'important';
const HOST_KEY = inspector.ids.properties;
const mounted = { element: null, page: null };
const known = new Map();

// Design edits the layers of what the Inspector shows: a card, or an item.
function renderArtForInspected()
{
    state.artTarget = InspectedKind();
    RenderArtTab();
}

const StartActions = Object.freeze({
    renderArt: renderArtForInspected,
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

// A mounted element leaves the document with its old page while the dock redraws, so the last
// one found is remembered.
function elementOf(view)
{
    const { selector, handle } = view.mount;
    const found = selector
        ? document.querySelector(selector)
        : StudioUi[handle]?.element ?? null;
    if (found)
    {
        known.set(view.id, found);
    }
    return found ?? known.get(view.id) ?? null;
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

// The element is hosted through the hosted registry, so a pane that takes it later (Playtest)
// records its real home and this view never moves what a pane owns.
function mountElement(element, page, persistent)
{
    if (mounted.element !== element)
    {
        releaseMounted();
    }
    mounted.element = element;
    mounted.page = page;
    styleMounted(element);
    if (persistent)
    {
        page.style.minHeight = views.persistentMinHeight;
    }
    HostElement(HOST_KEY, element, page, { persistent });
}

function releaseMounted()
{
    const { element } = mounted;
    mounted.element = null;
    mounted.page = null;
    if (!element || HostKeyOf(element) !== HOST_KEY)
    {
        return;
    }
    unstyleMounted(element);
    ReleaseHosted(HOST_KEY);
}

/** Gives a mounted Studio element back to where it lives when its page is no longer drawn. */
export function ReleaseUndrawnView()
{
    if (mounted.element && !mounted.page?.isConnected)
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

/** Brings Properties back when the view shown gives way to a newly selected card or record. */
export function ReturnToPropertiesOnSelect()
{
    if (!viewSpec(CurrentView())?.returnsOnSelect)
    {
        return;
    }
    SetCurrentView(views.default);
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
            run: () =>
            {
                if (view.openPane)
                {
                    OpenDesignStudio();
                    return;
                }
                SetCurrentView(view.id);
            },
        }
    ));
}

// The element lives in a pane now (Playtest, a tool pane): say so and offer to show that pane.
function showOpenInPane(page, view, paneId)
{
    const pane = TitleOf(GetPanels(), paneId);
    const button = El(DomTag.Button, classes.ctl, StudioText(`${VIEW_TEXT}.openIn`, { pane }));
    button.addEventListener(DomEvent.Click, () => RevealPane(paneId));
    page.replaceChildren(
        El(DomTag.Div, classes.muted, StudioText(`${VIEW_TEXT}.openedIn`, {
            view: ViewLabel(view.id),
            pane,
        })),
        button,
    );
}

// Runs once the dock has drawn, so a pane that claims the element while it draws wins.
function settleView(view, page)
{
    if (!page.isConnected)
    {
        return;
    }
    const element = elementOf(view);
    const owner = element && HostKeyOf(element);
    if (owner && owner !== HOST_KEY)
    {
        releaseMounted();
        showOpenInPane(page, view, owner);
        return;
    }
    page.replaceChildren();
    mountElement(element, page, Boolean(view.persistent));
    StartActions[view.start]?.();
}

/** The page of the current view: its Studio element inside .d-page, hosted and started. */
export function RenderDView()
{
    const view = viewSpec(CurrentView());
    const page = El(DomTag.Div, classes.dPage);
    page.setAttribute(workspace.hostedAttribute, '');
    if (!view || view.openPane)
    {
        releaseMounted();
        const focus = CurrentView() === designCfg.legacyViews.icons
            ? designCfg.legacyViews.icons
            : null;
        queueMicrotask(() =>
        {
            OpenDesignStudio({ focus });
            SetCurrentView(views.default);
        });
        return page;
    }
    if (view.pane && PlacedPanel(GetPanels(), view.pane))
    {
        // Its pane is open and claims the element as it draws; give the element back first.
        releaseMounted();
        showOpenInPane(page, view, view.pane);
        return page;
    }
    if (!elementOf(view))
    {
        page.append(El(DomTag.Div, classes.muted, StudioText(MISSING_TEXT)));
        return page;
    }
    queueMicrotask(() => settleView(view, page));
    return page;
}
