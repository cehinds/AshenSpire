import config from './quickActions.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { SaveStudioFiles } from './menuBuilder.js';
import { SetCustomizationView } from './views.js';
import { IsTextEntry } from './shortcuts.js';
import { isAddedCard } from '../cardSelection.js';
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';
import { RefreshStudioChoices } from './kit/studioChoices.js';
import { ShowPlayMode } from './playView.js';
import { QuickNew, WireQuickMenus } from './quickMenus.js';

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

function wireQuickButton(quickId, handler)
{
    document.getElementById(quickId)?.addEventListener(DomEvent.Click, handler);
}

function wireScoreChipTuning()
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
    RefreshStudioChoices();
    const observer = new MutationObserver(records =>
    {
        if (records.some(record => record.type === config.children))
        {
            markChips();
        }
        RefreshStudioChoices(records);
    });
    observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: config.choiceAttributes,
    });
    document.addEventListener(DomEvent.Click, (event) =>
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
    });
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

export function Wire()
{
    mirrorDisabled(config.sourceIds.undo, config.quickIds.undo);
    mirrorDisabled(config.sourceIds.redo, config.quickIds.redo);
    wireQuickButton(
        config.quickIds.undo,
        () => document.getElementById(config.sourceIds.undo)?.click(),
    );
    wireQuickButton(
        config.quickIds.redo,
        () => document.getElementById(config.sourceIds.redo)?.click(),
    );
    wireQuickButton(
        config.quickIds.newCard,
        QuickNew,
    );
    wireQuickButton(config.quickIds.save, SaveStudioFiles);
    wireQuickButton(
        config.quickIds.play,
        () =>
        {
            SetCustomizationView(config.views.play);
            ShowPlayMode();
        },
    );
    wireQuickButton(
        config.quickIds.content,
        () => document.getElementById(config.sourceIds.contentTab)?.click(),
    );
    wireScoreChipTuning();
    WireQuickMenus();
    document.addEventListener(DomEvent.KeyDown, onDeleteKey);
}
