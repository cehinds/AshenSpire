import config from './quickActions.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { SaveStudioFiles } from './menuBuilder.js';
import { SetCustomizationView } from './views.js';
import { IsTextEntry } from './shortcuts.js';
import { isAddedCard } from '../cardSelection.js';
import { StudioText } from '../studioText.js';
import { BindControls } from './kit/controlBinder.js';

function mirrorDisabled(sourceId, quickId)
{
    const source = document.getElementById(sourceId);
    const quick = document.getElementById(quickId);
    if (!source || !quick)
    {
        return;
    }
    const sync = () =>
    {
        quick.disabled = source.disabled;
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(source, {
        attributes: true,
        attributeFilter: [config.disabledAttribute],
    });
}

function watchScoreChips()
{
    const tip = StudioText(config.chipTuneTipKey);
    const markChips = () =>
    {
        const pane = document.getElementById(config.sourceIds.customizationPane);
        if (!pane)
        {
            return;
        }
        for (const chip of pane.querySelectorAll(config.featureScoreSelector))
        {
            chip.classList.add(config.tunableClass);
            if (!chip.title)
            {
                chip.title = tip;
            }
        }
    };
    markChips();
    const observer = new MutationObserver(markChips);
    observer.observe(document.body, {
        childList: true,
        subtree: true,
    });
}

// A weight chip in the customization pane opens the Weights view instead of its own click.
function tuneChip(event)
{
    const chip = event.target.closest(config.featureScoreSelector);
    const pane = document.getElementById(config.sourceIds.customizationPane);
    if (!chip || !pane?.contains(chip))
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    SetCustomizationView(config.views.weights);
}

function onDeleteKey(event)
{
    if (event.key !== config.deleteKeyName
        || event.ctrlKey
        || event.metaKey
        || event.altKey
        || IsTextEntry(event.target)
        || document.querySelector(config.openDialogSelector))
    {
        return;
    }
    const selectedIds = StudioUi.cardSelectionUi?.selectedIds() || [];
    if (selectedIds.length > 0)
    {
        event.preventDefault();
        StudioUi.cardSelectionUi.removeAdded();
        return;
    }
    const active = state.cards.find((card) => card.id === state.selectedCardId);
    if (active && isAddedCard(active))
    {
        event.preventDefault();
        document.getElementById(config.sourceIds.deleteCard)?.click();
        document.querySelector(config.selectedCardSelector)?.focus({ preventScroll: true });
    }
}

const QuickActions = Object.freeze({
    clickSource: (event, sourceKey) =>
    {
        document.getElementById(config.sourceIds[sourceKey])?.click();
    },
    save: SaveStudioFiles,
    showView: (event, viewKey) =>
    {
        SetCustomizationView(config.views[viewKey]);
    },
    tuneChip,
    deleteKey: onDeleteKey,
});

/** Mirrors Undo and Redo, marks the weight chips, then wires quickActions.json's bindings. */
export function Wire()
{
    mirrorDisabled(config.sourceIds.undo, config.quickIds.undo);
    mirrorDisabled(config.sourceIds.redo, config.quickIds.redo);
    watchScoreChips();
    BindControls(
        config.bindings,
        QuickActions,
        { ids: config },
    );
}
