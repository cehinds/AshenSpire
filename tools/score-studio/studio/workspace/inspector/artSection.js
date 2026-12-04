// The Art layers section's content for a card: its rows (artLayerRows.js) wired to Studio's
// edits, each one undoable, with a toast that says what changed.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { ArtLayerNodes, MakeArtLayersReorderable } from './artLayerRows.js';
import { MutedLine, ToastWithUndo } from './inspectorUi.js';
import { StudioEdits } from './studioEdits.js';
import { ArtResetRow, ArtRows } from './studioViewModel.js';

const { studioSections } = inspector;
const ART_TEXT = 'workspaceInspector.studio.art';
const ORDER_CHANGED = 'orderChanged';
const LAYOUT = {
    columns: studioSections.columns,
    labelWidth: studioSections.labelWidth,
};

function artWords(path, tokens)
{
    return StudioText(`${ART_TEXT}.${path}`, tokens);
}

function labelOfChoice(choices, value)
{
    return choices.find((choice) => choice.value === value)?.label ?? String(value);
}

function handlersFor(card)
{
    return {
        shown: (row, value) =>
        {
            StudioEdits.artShown(card.id, row.layerId, value);
            ToastWithUndo(artWords('changed', {
                name: row.label,
                value: labelOfChoice(row.choices, value),
            }));
        },
        asset: (row, value) =>
        {
            StudioEdits.artAsset(card.id, row.layerId, value);
            ToastWithUndo(artWords('assetChanged', {
                name: row.label,
                value: labelOfChoice(row.asset.choices, value),
            }));
        },
        step: (row, step) =>
        {
            if (StudioEdits.artStep(card.id, row.layerId, step))
            {
                ToastWithUndo(artWords(ORDER_CHANGED));
            }
        },
        reset: () =>
        {
            StudioEdits.artReset(card.id);
            ToastWithUndo(artWords('resetDone'));
        },
    };
}

/** The Art layers section's nodes for the card (after its label). */
export function ArtContent(card)
{
    const rows = ArtRows(card);
    if (!rows.length)
    {
        return [MutedLine(artWords('none'))];
    }
    return ArtLayerNodes(rows, ArtResetRow(card), LAYOUT, handlersFor(card));
}

/** Lets the card's layer rows be dragged into a new order, as one undoable edit. */
export function BindArtReorder(container, card)
{
    MakeArtLayersReorderable(container, (topFirstIds) =>
    {
        StudioEdits.artOrder(card.id, topFirstIds);
        ToastWithUndo(artWords(ORDER_CHANGED));
    });
}
