// The rows the Layers panel lists for one card: a row per card view part, in stacking order with
// the selectable marks inside it below it, read from the shown face and the two config files.
import { PreviewViewId, ShowsGameView } from '../cardPreview/cardPreviewViewSwitcher.js';
import { LayerBaseRows, TargetViewIds } from './layersData.js';
import { LoadLayerData } from './layersActions.js';
import { ChildRows, OwnEntries, PartElements, ShownFace } from './layersFace.js';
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
        rows: top.flatMap((row) => withChildren(row, face)),
    };
}
