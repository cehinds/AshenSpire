// New, Duplicate, Reset and Delete card, from cardCommands.json. New opens the picker (Blank,
// then card templates); Wire() adds the four buttons' listeners.
import commandTable from './cardCommands.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import {
    Clone,
    registries,
    studioCardOverrides,
} from './studioCore.js';
import { Toast } from './toast.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import {
    LIVE_ID_PREFIX,
    NormalizeStudioCard,
} from './cardModel.js';
import {
    displayedIds,
    RenderCardsGrid,
    SelectStudioCard,
} from './cardGallery.js';
import { SyncAllViews } from './views.js';
import { RenderInspector } from './inspector.js';
import { EnableAutoText, SelectedCardDef } from './cardEdit.js';
import { PackBaselineCardOf } from './packCardSave.js';
import { AutoNameFor } from './naming.js';
import { TextFromEffects } from './effectText.js';
import { ResetGalleryFilters } from './filterPanel.js';
import {
    CaptureCardTilePositions,
    animateCardInsertion,
} from '../addCardTile.js';
import {
    CardFromTemplate,
    FreshCardId,
} from '../cardTemplates.js';
import {
    isAddedCard,
    removeAddedCardsFromState,
} from '../cardSelection.js';
import {
    GalleryKind,
    NextInDisplayedOrder,
    SelectionOptions,
} from '../workingContext.js';
import { StudioText } from '../studioText.js';
import { BindControls } from './kit/controlBinder.js';
import {
    DomIds,
    DomSelectors,
    FillConfigTemplate,
} from './kit/studioConfig.js';

const ID_RADIX = 36;
const buttonIds = commandTable.buttonIds;
const CommandText = Object.freeze({
    blankAdded: 'cardsTab.cardCommands.blankAdded',
    templateAdded: 'cardsTab.cardCommands.templateAdded',
    copyName: 'cardsTab.cardCommands.copyName',
    duplicated: 'cardsTab.cardCommands.duplicated',
    reverted: 'cardsTab.cardCommands.reverted',
    protected: 'cardsTab.cardCommands.protected',
    deletedWithNext: 'cardsTab.cardCommands.deletedWithNext',
    deletedWithoutNext: 'cardsTab.cardCommands.deletedWithoutNext',
});

// One Undo step. `build(id)` makes the card from a fresh id (New's id loop over every card).
function insertNewCard(build, { autoName = false, message })
{
    const grid = document.getElementById(DomIds.cardsGrid);
    const before = CaptureCardTilePositions(grid);
    PushHistory();
    const id = FreshCardId(state.cards);
    const card = build(id);
    state.cards.unshift(card);
    ResetGalleryFilters(GalleryKind.Cards);
    const cardsTab = FillConfigTemplate(DomSelectors.workspaceTab, { tab: commandTable.cardsTab });
    document.querySelector(cardsTab).click();
    StudioUi.cardEditorDockUi?.setView(commandTable.newCardView);
    RenderCardsGrid();
    SelectStudioCard(id, SelectionOptions.Reveal);
    animateCardInsertion(
        grid,
        id,
        { before },
    );
    SaveDraft({ autoName });
    Toast(message);
}

function blankCard(id)
{
    const card = NormalizeStudioCard({
        id,
        ...Clone(commandTable.blankCard),
    });
    card.textTemplate = TextFromEffects(card);
    return card;
}

// Forgets the studio's scored copies of a card, live and committed.
function dropCardOverrides(cardId)
{
    studioCardOverrides.delete(cardId);
    studioCardOverrides.delete(`${LIVE_ID_PREFIX}${cardId}`);
}

/** One copy of the selected card, selected after; a given name replaces "<name> (Copy)". */
export function DuplicateSelectedCard(name = '')
{
    const source = SelectedCardDef();
    if (!source)
    {
        return null;
    }
    PushHistory();
    const copy = NormalizeStudioCard({
        ...Clone(source),
        id: `${commandTable.copyIdPrefix}${Date.now().toString(ID_RADIX)}`,
        name: name || StudioText(CommandText.copyName, { name: source.name }),
        _custom: true,
        _edited: true,
        _autoName: !name,
    });
    state.cards.unshift(copy);
    RenderCardsGrid();
    SelectStudioCard(copy.id, SelectionOptions.Reveal);
    SaveDraft();
    // Saving can rename an auto-named copy, so the toast reads the name the card has now.
    const shownName = state.cards.find((card) => card.id === copy.id)?.name ?? copy.name;
    Toast(StudioText(CommandText.duplicated, {
        source: source.name,
        name: shownName,
    }));
    return copy;
}

function duplicateCard()
{
    DuplicateSelectedCard();
}

/** Puts the selected card back to its saved version (the last Save, else as the game loaded it). */
export function RevertSelectedCard()
{
    const index = state.cards.findIndex(card => card.id === state.selectedCardId);
    const saved = PackBaselineCardOf(state.selectedCardId);
    if (index < 0 || !saved)
    {
        return null;
    }
    const name = state.cards[index].name;
    PushHistory();
    state.cards[index] = Clone(saved);
    dropCardOverrides(saved.id);
    RenderCardsGrid();
    RenderInspector();
    SaveDraft();
    return name;
}

function resetCard()
{
    const index = state.cards.findIndex(card => card.id === state.selectedCardId);
    if (index < 0)
    {
        return;
    }
    const original = registries.cards.get(state.cards[index].id);
    if (!original)
    {
        return;
    }
    PushHistory();
    state.cards[index] = Clone(original);
    dropCardOverrides(original.id);
    if (state.scoring.overrides)
    {
        delete state.scoring.overrides[original.id];
    }
    RenderCardsGrid();
    RenderInspector();
    SaveDraft();
    Toast(StudioText(CommandText.reverted, { name: original.name }));
}

function deletedMessage(removed, next)
{
    if (!next)
    {
        return StudioText(CommandText.deletedWithoutNext, { removed: removed.name });
    }
    return StudioText(CommandText.deletedWithNext, {
        removed: removed.name,
        next: next.name,
    });
}

function deleteCard()
{
    const index = state.cards.findIndex(card => card.id === state.selectedCardId);
    if (index < 0 || !isAddedCard(state.cards[index]))
    {
        return;
    }
    const removed = state.cards[index];
    const plan = removeAddedCardsFromState(state, [removed.id]);
    if (!plan.removedIds.length)
    {
        Toast(StudioText(CommandText.protected));
        return;
    }
    const nextId = NextInDisplayedOrder(
        displayedIds[GalleryKind.Cards] || [],
        removed.id,
        state.cards.map(card => card.id),
    );
    PushHistory();
    Object.assign(state, plan.nextState);
    dropCardOverrides(removed.id);
    const activeId = SelectStudioCard(nextId, SelectionOptions.DeferredReveal);
    const next = state.cards.find(card => card.id === activeId);
    SyncAllViews();
    SaveDraft({ autoName: false });
    Toast(deletedMessage(removed, next));
}

/** New > Blank: the card New has always made. */
export function CreateBlankCard()
{
    EnableAutoText();
    insertNewCard(blankCard, {
        autoName: false,
        message: StudioText(CommandText.blankAdded),
    });
}

/** A copy of a template's mechanics with a fresh id, a generated name and automatic text. */
export function CreateCardFromTemplate(template)
{
    const buildCard = id =>
    {
        const card = CardFromTemplate(template, {
            id,
            normalize: NormalizeStudioCard,
            textFor: TextFromEffects,
        });
        card.name = AutoNameFor(card);
        return card;
    };
    insertNewCard(buildCard, {
        autoName: true,
        message: StudioText(CommandText.templateAdded, { name: template.name }),
    });
}

/** New card opens the picker; Duplicate, Reset and Delete act on the selected card. */
export function Wire()
{
    const actions = {
        openPicker: () =>
        {
            StudioUi.cardTemplatesUi.openPicker();
        },
        duplicate: duplicateCard,
        reset: resetCard,
        delete: deleteCard,
    };
    BindControls(
        commandTable.bindings,
        actions,
        { ids: buttonIds },
    );
}
