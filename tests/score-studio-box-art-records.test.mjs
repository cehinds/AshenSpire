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
import {
    BoxArtFromCard,
    BoxArtOf,
    WithBoxArt,
} from '../tools/score-studio/studio/boxArt/boxArtModel.js';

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
