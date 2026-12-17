// Reads and writes what the Layers panel keeps in Card views (balanceCardViews): each part's
// label, opacity, blend and stacking number, and each view's show or hide. Pure over the value
// handed in, so a test and the panel share it; the panel saves through the content store.
import { SetVisibility } from '../../../engineAdapter.js';
import config from './layers.json' with { type: 'json' };

const { states, views: viewChoices, types } = config;

/** The view ids a visibility change reaches: the one being previewed, or every view. */
export function TargetViewIds(root, choice, previewViewId)
{
    const wantsAll = choice === viewChoices.all || !previewViewId;
    return wantsAll
        ? root.views.map((view) => view.id)
        : [previewViewId];
}

/** show or hide for a part across the target views; any shown view makes it shown. */
export function PartState(root, partId, viewIds)
{
    const hidden = viewIds.map((id) => root.views.find((view) => view.id === id))
        .filter(Boolean)
        .map((view) => view.parts?.[partId] ?? root.defaults?.parts?.[partId] ?? states.show);
    return hidden.length && hidden.every((value) => value === states.hide)
        ? states.hide
        : states.show;
}

/** One row of base data per part, before the face is read. */
export function LayerBaseRows(root, viewIds, locked)
{
    return root.parts.map((part) => ({
        key: part.id,
        partId: part.id,
        label: part.label,
        parentKey: null,
        type: types[part.id] ?? types.group,
        z: Number.isFinite(part.z)
            ? part.z
            : null,
        opacity: part.opacity,
        blend: part.blend,
        state: PartState(root, part.id, viewIds),
        locked: locked.includes(part.id),
    }));
}

/** Sets show or hide for parts across the target views (states: part id to state). */
export function SetPartStates(root, viewIds, byPart)
{
    for (const [partId, state] of Object.entries(byPart))
    {
        for (const viewId of viewIds)
        {
            root.views = SetVisibility(root.views, viewId, [partId], state, states.inherit);
        }
    }
}

/** Merges a patch (label, opacity, blend, z) into one part. */
export function SetPartStyle(root, partId, patch)
{
    const part = root.parts.find((candidate) => candidate.id === partId);
    if (part)
    {
        Object.assign(part, patch);
    }
}

/** Writes stacking numbers (part id to z) into the parts. */
export function SetPartZ(root, zByPart)
{
    Object.entries(zByPart).forEach(([partId, z]) => SetPartStyle(root, partId, { z }));
}
