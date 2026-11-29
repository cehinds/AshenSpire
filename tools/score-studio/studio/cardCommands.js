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
import { SelectedCardDef } from './cardEdit.js';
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
import { DomEvent } from './kit/dom.js';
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
    return NormalizeStudioCard({
        id,
        ...Clone(commandTable.blankCard),
    });
}

// Forgets the studio's scored copies of a card, live and committed.
function dropCardOverrides(cardId)
{
    studioCardOverrides.delete(cardId);
    studioCardOverrides.delete(`${LIVE_ID_PREFIX}${cardId}`);
}

function duplicateCard()
{
    const source = SelectedCardDef();
    if (!source)
    {
        return;
    }
    PushHistory();
    const copy = NormalizeStudioCard({
        ...Clone(source),
        id: `${commandTable.copyIdPrefix}${Date.now().toString(ID_RADIX)}`,
        name: StudioText(CommandText.copyName, { name: source.name }),
        _custom: true,
        _edited: true,
        _autoName: true,
    });
    state.cards.unshift(copy);
    RenderCardsGrid();
    SelectStudioCard(copy.id, SelectionOptions.Reveal);
    SaveDraft();
    Toast(StudioText(CommandText.duplicated, { name: source.name }));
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
    document.getElementById(buttonIds.new).addEventListener(DomEvent.Click, () =>
    {
        StudioUi.cardTemplatesUi.openPicker();
    });
    document.getElementById(buttonIds.duplicate).addEventListener(DomEvent.Click, duplicateCard);
    document.getElementById(buttonIds.reset).addEventListener(DomEvent.Click, resetCard);
    document.getElementById(buttonIds.delete).addEventListener(DomEvent.Click, deleteCard);
}
