// Follows the feature registry while the dock is on: a feature that comes gets a pane and its
// panel; one that goes loses its pane and its panel goes home. The layout is repaired the way a
// saved one is, so the panes it names that are gone drop out and new ones are placed at home.
import paneFamilies from './dockPanes.json' with { type: 'json' };
import { ResolvePane } from './dockConfig.js';
import { DockLayout } from './dockLayout.js';
import { BuildDockRegistry } from './dockRegistry.js';
import {
    MakePane,
    PaneButtonActions,
} from './dockParts.js';
import { ResolvedFeatures } from '../features/featureRegistry.js';

const NO_PANE = null;
// A changed entry that touches one of these needs a new pane; any other change is an update.
const STRUCTURAL_FIELDS = Object.freeze(
    [
        'mount',
        'family',
        'ownHeader',
        'role',
    ],
);

function isStructural(previous, next)
{
    return STRUCTURAL_FIELDS.some((field) => previous[field] !== next[field]);
}

function entryJson(registry, paneId)
{
    return JSON.stringify(registry.panes[paneId]);
}

// A removed pane that is the front tab hands the front to the next tab, else the one before.
function focusNeighbours(workspace, removedIds)
{
    for (const paneId of removedIds)
    {
        const group = workspace.layout.FindGroup(paneId);
        if (group?.active !== paneId)
        {
            continue;
        }
        const rest = group.children.filter((id) => !removedIds.includes(id));
        const index = group.children.indexOf(paneId);
        const after = group.children.slice(index + 1).find((id) => rest.includes(id));
        const before = group.children.slice(0, index).reverse().find((id) => rest.includes(id));
        group.active = after ?? before ?? NO_PANE;
    }
}

function releasePane(workspace, paneId)
{
    const mount = workspace.mounts.find((entry) => entry.paneId === paneId);
    if (mount)
    {
        mount.placeholder.replaceWith(mount.node);
        workspace.mounts.splice(workspace.mounts.indexOf(mount), 1);
    }
    workspace.panes.get(paneId)?.Element.remove();
    workspace.panes.delete(paneId);
}

function addPane(workspace, paneId)
{
    workspace.panes.set(paneId, MakePane({
        registry: workspace.registry,
        paneId,
        text: workspace.text,
        actions: PaneButtonActions(() => workspace.actions),
        mounts: workspace.mounts,
    }));
}

/**
 * Brings a built dock workspace up to the features that are on now: makes and drops panes,
 * repairs the layout, tells the adapters, keeps an unmodified layout unmodified, redraws, and
 * opens the Studio tab of whatever has focus now.
 */
export function ApplyFeatures(workspace)
{
    const next = BuildDockRegistry(paneFamilies.families, ResolvedFeatures());
    const known = new Set([...Object.keys(workspace.registry.panes), ...Object.keys(next.panes)]);
    const changed = [...known].filter((id) =>
    {
        return entryJson(workspace.registry, id) !== entryJson(next, id);
    });
    const removed = changed.filter((id) => !next.panes[id]);
    const added = changed.filter((id) => !workspace.registry.panes[id]);
    const updated = changed.filter((id) => workspace.registry.panes[id] && next.panes[id]);
    const rebuilt = updated.filter((id) =>
    {
        return isStructural(workspace.registry.panes[id], next.panes[id]);
    });
    const wasModified = workspace.layoutManager.IsModified();
    removed.forEach((paneId) => workspace.layout.RememberPlace(paneId));
    focusNeighbours(workspace, removed);
    removed.concat(rebuilt).forEach((paneId) => releasePane(workspace, paneId));
    workspace.registry = next;
    workspace.book.registry = next;
    workspace.tabs.host.registry = next;
    added.concat(rebuilt).forEach((paneId) => addPane(workspace, paneId));
    updated.filter((id) => !rebuilt.includes(id)).forEach((paneId) =>
    {
        workspace.panes.get(paneId).UpdateEntry(ResolvePane(next, paneId));
    });
    workspace.layout.Adopt(DockLayout.FromJSON(workspace.layout.ToJSON(), next));
    workspace.sections.Reconcile();
    workspace.AnnounceMode();
    if (!wasModified)
    {
        workspace.layoutManager.Start();
    }
    workspace.Refresh();
    workspace.tabs.SyncShown();
}
