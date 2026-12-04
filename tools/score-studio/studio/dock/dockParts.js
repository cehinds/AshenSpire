// Builds the dock workspace's parts: a pane for each registry entry (taking over the Studio
// panels the registry names), and the renderer with its actions, drag, menus and Window list.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { ResolvePane } from './dockConfig.js';
import { DockActions } from './dockActions.js';
import { DockDragController } from './dockDrag.js';
import { BindFlyoutDismiss } from './dockFlyoutDismiss.js';
import {
    AttachDockMenus,
    CreateWindowPanesList,
} from './dockMenus.js';
import { DockRenderer } from './dockRenderer.js';
import { FeatureContext } from '../features/featureContext.js';
import { CreateFromModule } from '../studioModuleRegistry.js';
import { CreatePane } from './studioPane.js';

const DOM = workspace.dom;

// A placeholder keeps the panel's old place so a teardown can put it back.
function mountExisting(pane, selector, mounts)
{
    const node = selector
        ? document.querySelector(selector)
        : null;
    if (!node)
    {
        return;
    }
    const placeholder = document.createElement(DOM.tags.block);
    placeholder.hidden = true;
    node.replaceWith(placeholder);
    pane.Mount(node);
    return {
        node,
        placeholder,
    };
}

/** One pane for a registry entry: its factory's element, or the Studio panel it names. */
export function MakePane({ registry, paneId, text, actions, mounts })
{
    const entry = ResolvePane(registry, paneId);
    const pane = CreatePane(entry, {
        text,
        actions,
    });
    const built = entry.module
        ? CreateFromModule(entry.module, FeatureContext(entry))
        : null;
    if (built)
    {
        pane.Mount(built);
        pane.Content = built;
    }
    const mount = mountExisting(pane, entry.mount, mounts);
    if (mount)
    {
        mounts.push({ ...mount, paneId });
    }
    return pane;
}

/** The title bar button handlers of every pane; `getActions()` is read when one is pressed. */
export function PaneButtonActions(getActions)
{
    return {
        onPin: (paneId) => getActions().TogglePin(paneId),
        onClose: (paneId) => getActions().Close(paneId),
    };
}

/** Panes for every registry entry; `getActions()` is read when a title bar button is pressed. */
export function CreatePanes({ registry, text, getActions })
{
    const panes = new Map();
    const mounts = [];
    const actions = PaneButtonActions(getActions);
    for (const paneId of Object.keys(registry.panes))
    {
        panes.set(paneId, MakePane({
            registry,
            paneId,
            text,
            actions,
            mounts,
        }));
    }
    return {
        panes,
        mounts,
    };
}

function createRenderer(context, actions)
{
    return new DockRenderer({
        layout: context.layout,
        panes: context.panes,
        text: context.text,
        flyout: context.flyout,
        handlers: {
            onActivatePane: (paneId) => actions.Activate(paneId),
            onEdgeClick: (zone, paneId) => actions.EdgeClick(zone, paneId),
            onCloseFloat: (floatId) => actions.CloseFloat(floatId),
            onClosePane: (paneId) => actions.Close(paneId),
            onChange: () => context.Save(),
        },
    });
}

function attachDrag(context, renderer, actions)
{
    new DockDragController({
        renderer,
        layout: context.layout,
        panes: context.panes,
        handlers: {
            onDrop: (source, target) => actions.Drop(source, target),
            onFloatMoved: () => context.Save(),
        },
    }).Attach();
}

function attachMenus(context, renderer, actions)
{
    const menuHost = {
        panes: context.panes,
        layout: context.layout,
        actions,
        Sections: context.Sections,
    };
    const stopMenus = AttachDockMenus({
        root: renderer.Root,
        host: menuHost,
        text: context.text,
    });
    const windowList = CreateWindowPanesList({
        host: menuHost,
        text: context.text,
    });
    return {
        windowList,
        stopMenus,
    };
}

/**
 * The renderer and everything that acts on it. context: { layout, panes, text, flyout, Save(),
 * Sections(), Refresh(), ClickTab(paneId) }. Returns { actions, renderer, windowList, unbinders }.
 */
export function CreateParts(context)
{
    let renderer = null;
    const actions = new DockActions({
        layout: context.layout,
        registry: context.registry,
        panes: context.panes,
        flyout: context.flyout,
        Renderer: () => renderer,
        Sections: context.Sections,
        Refresh: context.Refresh,
        ClickTab: context.ClickTab,
    });
    renderer = createRenderer(context, actions);
    attachDrag(context, renderer, actions);
    const { windowList, stopMenus } = attachMenus(context, renderer, actions);
    const stopFlyout = BindFlyoutDismiss({
        renderer,
        flyout: context.flyout,
        actions,
    });
    return {
        actions,
        renderer,
        windowList,
        unbinders: [stopMenus, stopFlyout],
    };
}
