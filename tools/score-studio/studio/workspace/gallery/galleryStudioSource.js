// What the gallery adapter reads from Studio: its cards, equipment, decks, loadouts and scoring.
import gallery from '../config/galleryConfig.js';
import listsConfig from '../../listsGallery.json' with { type: 'json' };
import { scoreItemEntry } from '../../../itemStudio.js';
import { ListLoadouts } from '../../../loadoutStore.js';
import {
    CardMayEnter,
    CardPlaces,
} from '../../../../../engine/kernel/cardCategory.js';
import {
    CardTypeNameOf,
    ScoreCardEntry,
} from '../../cardModel.js';
import { CardTypeRegistry } from '../../liveCardTypes.js';
import { GalleryClassName } from '../../galleryClasses.js';
import { state } from '../../studioState.js';
import { RegisterKindStores } from '../kinds/kindStores.js';
import { RecordName, RecordsOf } from '../kinds/kindRecords.js';
import { BuildGalleryEntries } from './galleryEntries.js';
import { CardCostsFact, CardEffectFact, ItemEffectFact } from './galleryFacts.js';

RegisterKindStores();

function isListedDeck(deck)
{
    return !deck.id?.startsWith(listsConfig.subclassListPrefix);
}

/** The source BuildGalleryEntries reads, taken from Studio's state now. */
export function StudioEntrySource()
{
    return {
        cards: state.cards,
        items: state.items,
        decks: (state.customDecks || []).filter(isListedDeck),
        loadouts: ListLoadouts(),
        classes: RecordsOf(gallery.kinds.class),
        characters: RecordsOf(gallery.kinds.character),
        recordsOf: RecordsOf,
        recordNameOf: RecordName,
        galleryOrder: state.galleryOrder,
        classNameOf: GalleryClassName,
        cardPower: card => ScoreCardEntry(card).cp,
        cardTypeName: CardTypeNameOf,
        cardScored: card => CardMayEnter(
            CardTypeRegistry(),
            card,
            CardPlaces.deck,
        ),
        cardCosts: CardCostsFact,
        cardEffectText: CardEffectFact,
        itemEffectText: ItemEffectFact,
        cardRank: card => ScoreCardEntry(card).rank,
        baselineRankOf: cardId => state.baselineRanks?.[cardId],
        deckIdsOf: cardId => (state.customDecks || [])
            .filter(deck => (deck.cardIds || []).includes(cardId))
            .map(deck => deck.id),
        itemPower: item => scoreItemEntry(
            item,
            state.scoring,
            state.itemRules,
        ).cp,
    };
}

/** Every gallery row Studio holds now, in section order. */
export function GalleryEntries()
{
    return BuildGalleryEntries(StudioEntrySource());
}
