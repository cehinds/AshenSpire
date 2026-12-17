// The deck, hand, draw and play guards read a card's category flags, never a category name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import {
    CardEntersPlace,
    CategoryAllowsPlay,
} from '../src/model/cardPlaces.js';
import { drawCards } from '../src/engine/actions.js';
import fixture from './fixtures/card-category-guards.json' with { type: 'json' };

const NONE = 0;
const OWN_PLACES = Object.keys(fixture.expectedPlaces);

function stubRegistries(cardTypes)
{
    const rows = new Map([
        [fixture.barredCard.id, fixture.barredCard],
        [fixture.openCard.id, fixture.openCard],
    ]);

    return {
        balance: { cardTypes },
        cards: {
            has: (id) => rows.has(id),
            get: (id) => rows.get(id),
        },
    };
}

function worldWith(cardTypes)
{
    const profile = resolveGameProfile({
        formatVersion: fixture.formatVersion,
        core: fixture.gameCore,
        modules: {},
    });
    const content = applyGameProfileToContent(contentBundle, profile);
    const balance = {
        ...content.balance,
        cardTypes,
    };
    const registries = createRegistries({
        ...content,
        balance,
    });

    return bindGameProfileRegistries(registries, profile);
}

function isBarred(registries, card)
{
    return registries.cards.get(card.cardId).type === fixture.barredCategory;
}

function drawContext(registries)
{
    return {
        registries,
        handMax: Infinity,
        piles: {
            draw: structuredClone(fixture.drawPile),
            hand: [],
            discard: [],
            exhaust: [],
        },
        emit: () => undefined,
    };
}

test(fixture.titles.place, () =>
{
    const registries = stubRegistries(fixture.cardTypes);
    for (const place of OWN_PLACES)
    {
        const barred = CardEntersPlace(registries, fixture.barredCard.id, place);
        const open = CardEntersPlace(registries, fixture.openCard.id, place);
        assert.equal(barred, fixture.expectedPlaces[place], place);
        assert.equal(open, true, place);
    }
});

test(fixture.titles.play, () =>
{
    const registries = stubRegistries(fixture.cardTypes);
    assert.equal(CategoryAllowsPlay(registries, fixture.barredCard), false);
    assert.equal(CategoryAllowsPlay(registries, fixture.openCard), true);
});

test(fixture.titles.draw, () =>
{
    const context = drawContext(stubRegistries(fixture.cardTypes));
    drawCards(context, fixture.drawPile.length);
    assert.deepEqual(context.piles.hand.map((card) => card.cardId), [fixture.openCard.id]);
    assert.deepEqual(context.piles.exhaust.map((card) => card.cardId), [fixture.barredCard.id]);
});

test(fixture.titles.deck, () =>
{
    const barredType = { id: fixture.barredCategory, flags: { entersDeck: false } };
    const cardTypes = {
        ...fixture.cardTypes,
        types: [barredType],
    };
    const registries = worldWith(cardTypes);
    const run = createRunState({
        registries,
        classId: fixture.classId,
        seed: fixture.seed,
        profileMeta: fixture.unlocks,
    });
    const authored = run.deck.filter((card) => !card.grantedBy);
    const barred = authored.filter((card) => isBarred(registries, card));
    assert.ok(run.deck.length > NONE);
    assert.equal(barred.length, NONE);
});
