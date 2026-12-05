// What the Boxes and List views print: the box's info strip for each kind, and the list columns
// each kind uses, which config/galleryViews.json defines.
import test from 'node:test';
import assert from 'node:assert/strict';
import galleryViews from '../tools/score-studio/studio/workspace/config/galleryViews.json' with { type: 'json' };
import chargedCosts from '../tools/score-studio/studio/chargedCosts.json' with { type: 'json' };
import { StudioText } from '../tools/score-studio/studioText.js';
import {
    BuildGalleryEntries,
    EntriesOfKind,
} from '../tools/score-studio/studio/workspace/gallery/galleryEntries.js';
import {
    BoxInfo,
    CostText,
    ListCellsOf,
    ListColumnsFor,
} from '../tools/score-studio/studio/workspace/gallery/galleryInfo.js';

const CLASS_NAMES = {
    starseer: 'Starseer',
    reaver: 'Reaver',
};
const CARD_COSTS = {
    bolt: {
        stamina: 2,
        mana: 1,
    },
    acid: {
        stamina: 0,
        mana: 3,
    },
    cut: {
        stamina: 0,
        mana: 0,
    },
};
const EFFECT_TEXT = {
    bolt: 'Deal 7 damage.',
    sword: 'Base: Damage +2, Added trait +1',
};
const KINDS = ['loadout', 'deck', 'card', 'item'];
const SEPARATOR = ' · ';

function fixtureSource()
{
    return {
        cards: [
            { id: 'bolt', name: 'Astral Bolt', class: 'starseer', type: 'attack', rarity: 'common' },
            { id: 'acid', name: 'Acid Splash', class: 'colorless', type: 'skill', rarity: 'rare' },
            { id: 'cut', name: 'Rending Cut', class: 'reaver', type: 'attack', rarity: 'starter' },
        ],
        items: [
            { key: 'sword', name: 'Vigil Blade', kind: 'weapon', rarity: 'rare', class: 'reaver' },
        ],
        decks: [
            { id: 'deck-a', name: 'Starseer List', assignedClassId: 'starseer', cardIds: ['bolt'] },
        ],
        loadouts: [
            { id: 'load-a', name: 'Reaver Gear', assignedClassId: 'reaver', itemKeys: ['sword', 'x'] },
        ],
        galleryOrder: {},
        classNameOf: classId => CLASS_NAMES[classId],
        cardPower: card => card.name.length,
        itemPower: item => item.name.length,
        cardCosts: card => CARD_COSTS[card.id],
        cardEffectText: card => EFFECT_TEXT[card.id] ?? '',
        itemEffectText: item => EFFECT_TEXT[item.key],
    };
}

function rowOf(kind, id)
{
    return EntriesOfKind(BuildGalleryEntries(fixtureSource()), kind)
        .find(entry => entry.id === id);
}

test('a card box reads cost, name, type, class and rarity, then its effect text', () =>
{
    const info = BoxInfo(rowOf('card', 'bolt'));
    assert.equal(info.cost, `2 SP${SEPARATOR}1 MP`);
    assert.equal(info.name, 'Astral Bolt');
    assert.equal(info.details, ['Attack', 'Starseer', 'Common'].join(SEPARATOR));
    assert.equal(info.effect, 'Deal 7 damage.');
});

test('the cost shows only the resources the card spends, and 0 SP when it is free', () =>
{
    assert.equal(BoxInfo(rowOf('card', 'acid')).cost, '3 MP');
    assert.equal(BoxInfo(rowOf('card', 'cut')).cost, '0 SP');
    assert.equal(CostText(null), '');
});

test('an X-cost card that also costs mana shows both', () =>
{
    const xCard = {
        id: 'fixture.xMana',
        name: 'X and mana',
        class: 'classless',
        staminaCost: chargedCosts.xCost,
        manaCost: 1,
    };
    const costs = {
        stamina: xCard.staminaCost,
        mana: xCard.manaCost,
    };
    assert.equal(CostText(costs), `${chargedCosts.xCost} SP${SEPARATOR}${costs.mana} MP`);
    const source = {
        ...fixtureSource(),
        cards: [xCard],
        cardCosts: () => costs,
    };
    const row = EntriesOfKind(BuildGalleryEntries(source), 'card')[0];
    assert.ok(BoxInfo(row).tip.includes(`${chargedCosts.xCost} SP${SEPARATOR}1 MP`));
});

test('a card with no effect text has an empty effect line, and a classless card says so', () =>
{
    const info = BoxInfo(rowOf('card', 'acid'));
    assert.equal(info.effect, '');
    assert.equal(info.details, ['Skill', 'Classless', 'Rare'].join(SEPARATOR));
});

test('a gear box has no cost; its type is its kind, its effect its traits', () =>
{
    const info = BoxInfo(rowOf('item', 'sword'));
    assert.equal(info.cost, '');
    assert.equal(info.details, ['Weapon', 'Reaver', 'Rare'].join(SEPARATOR));
    assert.equal(info.effect, EFFECT_TEXT.sword);
});

test('a deck and a loadout box read their kind and class, and their count as the effect', () =>
{
    const deck = BoxInfo(rowOf('deck', 'deck-a'));
    assert.equal(deck.cost, '');
    assert.equal(deck.details, ['Deck', 'Starseer'].join(SEPARATOR));
    assert.equal(deck.effect, '1 card');
    const loadout = BoxInfo(rowOf('loadout', 'load-a'));
    assert.equal(loadout.details, ['Loadout', 'Reaver'].join(SEPARATOR));
    assert.equal(loadout.effect, '2 gear');
});

test('the tip holds the whole info, one part a line, so a clipped line is readable', () =>
{
    const info = BoxInfo(rowOf('card', 'bolt'));
    assert.deepEqual(info.tip.split('\n'), [info.name, info.cost, info.details, info.effect]);
});

test('each kind lists only the columns config gives it', () =>
{
    for (const kind of KINDS)
    {
        assert.deepEqual(ListColumnsFor([kind]), galleryViews.list.kindColumns[kind], kind);
    }
    assert.deepEqual(
        ListColumnsFor(['card']),
        ['cost', 'name', 'type', 'class', 'rarity', 'effect'],
    );
    assert.ok(!ListColumnsFor(['item']).includes('cost'));
    assert.ok(!ListColumnsFor(['deck']).includes('rarity'));
});

test('the combined set lists the union of its kinds columns in list order', () =>
{
    assert.deepEqual(ListColumnsFor(KINDS), galleryViews.list.order);
    assert.deepEqual(
        ListColumnsFor(['deck', 'loadout']),
        ['name', 'class', 'effect'],
    );
});

test('a list row has text only in the columns its kind uses', () =>
{
    const columns = ListColumnsFor(KINDS);
    const cells = ListCellsOf(rowOf('item', 'sword'), columns);
    assert.deepEqual(cells.map(cell => cell.column), columns);
    assert.deepEqual(
        cells.map(cell => cell.text),
        ['', 'Vigil Blade', 'Weapon', 'Reaver', 'Rare', EFFECT_TEXT.sword],
    );
    const deckCells = ListCellsOf(rowOf('deck', 'deck-a'), columns);
    assert.deepEqual(
        deckCells.map(cell => cell.text),
        ['', 'Starseer List', '', 'Starseer', '', '1 card'],
    );
});

test('a card list row fills every column, and cost is the numeric one', () =>
{
    const cells = ListCellsOf(rowOf('card', 'bolt'), ListColumnsFor(['card']));
    assert.deepEqual(
        cells.map(cell => cell.text),
        [`2 SP${SEPARATOR}1 MP`, 'Astral Bolt', 'Attack', 'Starseer', 'Common', 'Deal 7 damage.'],
    );
    assert.deepEqual(galleryViews.list.numeric, ['cost']);
});

test('every column in config has a width and a head word', () =>
{
    for (const column of galleryViews.list.order)
    {
        assert.ok(galleryViews.list.widths[column], column);
        const head = StudioText(`workspaceGallery.listHead.${column}`);
        assert.ok(head && !head.includes('listHead'), column);
    }
});
