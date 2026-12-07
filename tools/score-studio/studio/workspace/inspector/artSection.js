// The Art layers section's content for a card: its rows (artLayerRows.js) wired to Studio's
// edits, each one undoable, with a toast that says what changed, plus the expanded Customize modal.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { OpenArtCustomizeModal } from './artCustomizeModal.js';
import {
    ArtCustomizeHeaderButton,
    ArtLayerNodes,
    MakeArtLayersReorderable,
} from './artLayerRows.js';
import { MutedLine, ToastWithUndo } from './inspectorUi.js';
import { StudioEdits } from './studioEdits.js';
import { ArtResetRow, ArtRows } from './studioViewModel.js';

const { studioSections } = inspector;
const { art } = studioSections;
const Keys = art.textKeys;
const LAYOUT = {
    columns: studioSections.columns,
    labelWidth: studioSections.labelWidth,
};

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
            ToastWithUndo(StudioText(Keys.changed, {
                name: row.label,
                value: labelOfChoice(row.choices, value),
            }));
        },
        asset: (row, value) =>
        {
            StudioEdits.artAsset(card.id, row.layerId, value);
            ToastWithUndo(StudioText(Keys.assetChanged, {
                name: row.label,
                value: labelOfChoice(row.asset.choices, value),
            }));
        },
        tint: (row, value) =>
        {
            StudioEdits.artBackgroundColor(card.id, value);
            ToastWithUndo(StudioText(Keys.tintChanged, {
                value: labelOfChoice(row.backgroundTint.choices, value),
            }));
        },
        transform: (row, patch) =>
        {
            StudioEdits.artTransform(card.id, row.layerId, patch);
            ToastWithUndo(StudioText(Keys.transformChanged, { name: row.label }));
        },
        resetLayer: (row) =>
        {
            StudioEdits.artLayerReset(card.id, row.layerId);
            ToastWithUndo(StudioText(Keys.resetLayerDone, { name: row.label }));
        },
        customize: (layerId) => OpenArtCustomizeModal(card, layerId),
        step: (row, step) =>
        {
            if (StudioEdits.artStep(card.id, row.layerId, step))
            {
                ToastWithUndo(StudioText(Keys.orderChanged));
            }
        },
        reset: () =>
        {
            StudioEdits.artReset(card.id);
            ToastWithUndo(StudioText(Keys.resetDone));
        },
    };
}

/** The Customize… button placed in the Art layers section header. */
export function ArtHeaderTools(card)
{
    return [ArtCustomizeHeaderButton(() => OpenArtCustomizeModal(card))];
}

/** The Art layers section's nodes for the card (after its label). */
export function ArtContent(card)
{
    const rows = ArtRows(card);
    if (!rows.length)
    {
        return [MutedLine(StudioText(Keys.none))];
    }
    return ArtLayerNodes(rows, ArtResetRow(card), LAYOUT, handlersFor(card));
}

/** Lets the card's layer rows be dragged into a new order, as one undoable edit. */
export function BindArtReorder(container, card)
{
    MakeArtLayersReorderable(container, (topFirstIds) =>
    {
        StudioEdits.artOrder(card.id, topFirstIds);
        ToastWithUndo(StudioText(Keys.orderChanged));
    });
}
