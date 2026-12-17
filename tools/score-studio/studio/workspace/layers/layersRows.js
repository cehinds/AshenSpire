// The rows the Layers panel lists for one card: a row per card view part, in stacking order with
// the selectable marks inside it below it, read from the shown face and the two config files.
import { PreviewViewId, ShowsGameView } from '../cardPreview/cardPreviewViewSwitcher.js';
import { LayerBaseRows, TargetViewIds } from './layersData.js';
import { LoadLayerData } from './layersActions.js';
import { ChildRows, OwnEntries, PartElements, PartOnFace, ShownFace } from './layersFace.js';
import { OrderRows } from './layersModel.js';
import config from './layers.json' with { type: 'json' };

function withFace(row, part, face)
{
    const elements = face
        ? PartElements(face, part)
        : [];
    const entries = face
        ? OwnEntries(face, elements)
        : [];
    return {
        ...row,
        elements,
        entries,
    };
}

function withChildren(row, face)
{
    return [
        row,
        ...(face
            ? ChildRows(face, row, row.elements)
            : []),
    ];
}

function groupRow(group, members, face)
{
    const shown = members.some((member) => member.state !== config.states.hide);
    const onFace = face
        ? PartOnFace(face, group.partId)
        : {
            elements: [],
            entries: [],
        };

    return {
        key: group.key,
        partId: group.partId,
        label: group.label,
        parentKey: null,
        type: group.type,
        z: null,
        state: shown
            ? config.states.show
            : config.states.hide,
        locked: members.every((member) => member.locked),
        isGroup: true,
        ...onFace,
    };
}

// A group takes the place of its first member in the stacking order; its members follow it.
function withGroups(top, face)
{
    const placed = new Set();

    return top.flatMap((row) =>
    {
        const group = config.groups.find((candidate) => candidate.members.includes(row.key));
        if (!group)
        {
            return withChildren(row, face);
        }
        if (placed.has(group.key))
        {
            return [];
        }
        placed.add(group.key);
        const members = top.filter((member) => group.members.includes(member.key));
        const children = members.map((member) => ({
            ...member,
            parentKey: group.key,
            isChild: true,
        }));

        return [
            groupRow(group, members, face),
            ...children.flatMap((child) => withChildren(child, face)),
        ];
    });
}

/** The model of the panel for a card: its rows, the view ids a visibility change reaches. */
export async function BuildLayerModel(card, viewChoice)
{
    const data = await LoadLayerData();
    if (!data)
    {
        return null;
    }
    const face = ShownFace(card.id);
    const previewId = ShowsGameView()
        ? PreviewViewId()
        : null;
    const viewIds = TargetViewIds(data.root, viewChoice, previewId);
    const base = LayerBaseRows(data.root, viewIds, data.lockRoot[config.files.lockKey]);
    const parts = new Map(data.root.parts.map((part) => [part.id, part]));
    const top = OrderRows(base.map((row) => withFace(row, parts.get(row.key), face)));
    return {
        face,
        viewIds,
        root: data.root,
        top,
        rows: withGroups(top, face),
    };
}
