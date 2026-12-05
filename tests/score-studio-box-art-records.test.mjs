import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    CreateLoadout,
    GetLoadout,
    LoadoutsChanged,
    MarkLoadoutsSaved,
    ReplaceLoadouts,
    UpsertLoadout,
} from '../tools/score-studio/loadoutStore.js';
import { createCustomDeck } from '../tools/score-studio/customDecks.js';
import { copyDeckList } from '../tools/score-studio/deckListPanel.js';
import {
    DeckExportBundle,
    DuplicateDeck,
    ImportDeckBundle,
} from '../tools/score-studio/deckActions.js';
import {
    BoxArtFromCard,
    BoxArtOf,
    WithBoxArt,
} from '../tools/score-studio/studio/boxArt/boxArtModel.js';
import {
    ArtTargets,
    BundleCards,
    DecksWithBoxArt,
    LoadoutWithBoxArt,
    UseArtForEntries,
} from '../tools/score-studio/studio/boxArt/boxArtRecords.js';

const cases = JSON.parse(readFileSync(
    new URL('./fixtures/score-studio-box-art.json', import.meta.url),
    'utf8',
));
const LOADOUT_NAME = 'Box kit';
const DECK_NAME = 'Box deck';

test('a loadout keeps its box art through create, upsert and the changed check', () =>
{
    ReplaceLoadouts([], { silent: true });
    const art = BoxArtFromCard(cases.cards[0].id);
    const made = CreateLoadout({
        name: LOADOUT_NAME,
        boxArt: art,
    });
    assert.deepEqual(BoxArtOf(made), art);
    MarkLoadoutsSaved();
    assert.equal(LoadoutsChanged(), false);
    const other = BoxArtFromCard(cases.cards[1].id);
    UpsertLoadout(WithBoxArt(GetLoadout(made.id), other));
    assert.deepEqual(BoxArtOf(GetLoadout(made.id)), other);
    assert.equal(LoadoutsChanged(), true);
    UpsertLoadout(WithBoxArt(GetLoadout(made.id), null));
    assert.equal('boxArt' in GetLoadout(made.id), false);
});

test('a loadout read from a file drops box art that cannot work', () =>
{
    ReplaceLoadouts(
        [
            {
                id: 'fixture.loadout',
                name: LOADOUT_NAME,
                itemKeys: [],
                boxArt: { source: 'video' },
            },
        ],
        { silent: true },
    );
    assert.equal('boxArt' in GetLoadout('fixture.loadout'), false);
});

test('a new deck keeps good box art and drops bad box art', () =>
{
    const art = BoxArtFromCard(cases.cards[0].id);
    const withArt = createCustomDeck({
        name: DECK_NAME,
        boxArt: art,
    });
    assert.deepEqual(withArt.boxArt, art);
    const withoutArt = createCustomDeck({
        name: DECK_NAME,
        boxArt: { source: 'image' },
    });
    assert.equal('boxArt' in withoutArt, false);
});

const HEADS = {
    deck: 'Decks',
    loadout: 'Loadouts',
};

function fixtureLists()
{
    return {
        decks: [
            {
                id: 'fixture.deckOne',
                name: 'Deck one',
                cardIds: [],
            },
            {
                id: 'fixture.deckTwo',
                name: 'Deck two',
                cardIds: [],
            },
        ],
        loadouts: [
            {
                id: 'fixture.loadoutOne',
                name: 'Loadout one',
                itemKeys: [],
            },
        ],
    };
}

test('setting a deck art changes that deck only', () =>
{
    const { decks } = fixtureLists();
    const art = BoxArtFromCard(cases.cards[0].id);
    const next = DecksWithBoxArt(decks, decks[1].id, art);
    assert.equal(next[0], decks[0]);
    assert.deepEqual(next[1].boxArt, art);
    assert.deepEqual(DecksWithBoxArt(next, decks[1].id, null)[1], decks[1]);
});

test('a loadout takes and loses its art', () =>
{
    const { loadouts } = fixtureLists();
    const art = BoxArtFromCard(cases.cards[1].id);
    const withArt = LoadoutWithBoxArt(loadouts[0], art);
    assert.deepEqual(withArt.boxArt, art);
    assert.deepEqual(LoadoutWithBoxArt(withArt, null), loadouts[0]);
});

test('the Use art for list holds decks, then loadouts, under their heads', () =>
{
    const { decks, loadouts } = fixtureLists();
    const entries = UseArtForEntries(
        cases.cards[0].id,
        ArtTargets(decks, loadouts),
        () => {},
        HEADS,
    );
    const shape = entries.map((entry) => entry.head ?? entry.label);
    assert.deepEqual(
        shape,
        [
            HEADS.deck,
            'Deck one',
            'Deck two',
            HEADS.loadout,
            'Loadout one',
        ],
    );
});

test('Use art for sets the card art on the record that was picked', () =>
{
    const { decks, loadouts } = fixtureLists();
    const applied = [];
    const entries = UseArtForEntries(
        cases.cards[1].id,
        ArtTargets(decks, loadouts),
        (target, boxArt) => applied.push({ target, boxArt }),
        HEADS,
    );
    const pickable = entries.filter((entry) => entry.run);
    pickable[1].run();
    pickable[2].run();
    assert.deepEqual(
        applied.map((row) => `${row.target.kind}:${row.target.id}`),
        [
            'deck:fixture.deckTwo',
            'loadout:fixture.loadoutOne',
        ],
    );
    for (const row of applied)
    {
        assert.deepEqual(row.boxArt, BoxArtFromCard(cases.cards[1].id));
    }
});

test('with no decks or loadouts the Use art for list is empty', () =>
{
    assert.deepEqual(UseArtForEntries(cases.cards[0].id, [], () => {}, HEADS), []);
});

function copyState()
{
    const art = BoxArtFromCard(cases.cards[1].id);
    return {
        art,
        state: {
            cards: cases.cards,
            items: [],
            customDecks: [
                {
                    id: 'fixture.sourceDeck',
                    name: 'Source deck',
                    cardIds: [cases.cards[0].id],
                    boxArt: art,
                },
            ],
        },
    };
}

test('Save deck as and New deck copy keep the box art', () =>
{
    const { art, state } = copyState();
    const copy = copyDeckList(state, 'fixture.sourceDeck', 'Copy of source');
    assert.deepEqual(copy.deck.boxArt, art);
    assert.deepEqual(copy.deck.cardIds, [cases.cards[0].id]);
});

test('Duplicate on the tile menu keeps the box art of a deck and a loadout', () =>
{
    const { art, state } = copyState();
    const duplicate = DuplicateDeck(state, 'fixture.sourceDeck', 'Duplicate');
    assert.deepEqual(duplicate.deck.boxArt, art);
    ReplaceLoadouts([], { silent: true });
    const loadout = CreateLoadout({
        name: LOADOUT_NAME,
        boxArt: art,
    });
    const copy = CreateLoadout({
        name: 'Loadout copy',
        boxArt: GetLoadout(loadout.id).boxArt,
    });
    assert.deepEqual(copy.boxArt, art);
});

test('an export bundles the art card without making it a member', () =>
{
    const { art, state } = copyState();
    const deck = state.customDecks[0];
    const bundle = DeckExportBundle(state, deck);
    assert.deepEqual(
        bundle.cards.map((card) => card.id).sort(),
        [cases.cards[0].id, cases.cards[1].id].sort(),
    );
    assert.deepEqual(bundle.customDecks[0].cardIds, [cases.cards[0].id]);
    assert.deepEqual(bundle.customDecks[0].boxArt, art);
});

test('an art card the deck already holds is bundled once', () =>
{
    const record = {
        boxArt: BoxArtFromCard(cases.cards[0].id),
    };
    const bundled = BundleCards(record, cases.cards, [cases.cards[0].id]);
    assert.deepEqual(bundled.map((card) => card.id), [cases.cards[0].id]);
    assert.deepEqual(BundleCards({}, cases.cards, []), []);
});

test('importing the bundle brings the art card in and keeps the art', () =>
{
    const { art, state } = copyState();
    const bundle = DeckExportBundle(state, state.customDecks[0]);
    const target = {
        cards: [],
        items: [],
        customDecks: [],
    };
    const imported = ImportDeckBundle(target, bundle);
    assert.deepEqual(imported.deck.boxArt, art);
    assert.deepEqual(imported.deck.cardIds, [cases.cards[0].id]);
    const importedIds = imported.importedCards.map((card) => card.id);
    assert.ok(importedIds.includes(cases.cards[1].id));
});
