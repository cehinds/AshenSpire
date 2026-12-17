// The Playtest toolbar opens the game through its own ?shot=combat entry with the deployed class.
import test from 'node:test';
import assert from 'node:assert/strict';
import fightConfig from '../tools/score-studio/studio/playFight.json' with { type: 'json' };
import {
    DeployedFightClass,
    FightUrl,
} from '../tools/score-studio/studio/playFight.js';

const BASE_PAGE = 'index.html';
const CLASS_ID = 'herald';
const FALLBACK_CLASS_ID = 'reaver';
const DECK_ENTRY = { id: 'deck-a', kind: fightConfig.deckKind };

function paramsOf(url)
{
    return new URLSearchParams(url.slice(url.indexOf(fightConfig.queryJoin) + 1));
}

test('the fight address keeps the page and adds the fight entry and the class', () =>
{
    const url = FightUrl(BASE_PAGE, CLASS_ID);
    assert.ok(url.startsWith(`${BASE_PAGE}${fightConfig.queryJoin}`));
    const params = paramsOf(url);
    for (const [key, value] of Object.entries(fightConfig.params))
    {
        assert.equal(params.get(key), value);
    }
    assert.equal(params.get(fightConfig.classParam), CLASS_ID);
});

test('the game page the fight entry opens is the one the game boots with ?shot=combat', () =>
{
    assert.equal(fightConfig.params.shot, 'combat');
    assert.equal(fightConfig.classParam, 'shotClass');
});

test('an address with a query or a hash is rebuilt, not appended to', () =>
{
    const url = FightUrl(`${BASE_PAGE}?studioReload=1#top`, CLASS_ID);
    assert.equal(url.split(fightConfig.queryJoin).length, 2);
    assert.ok(!url.includes('studioReload'));
    assert.ok(!url.includes(fightConfig.hashJoin));
});

test('without a class the fight address leaves the class to the game', () =>
{
    assert.ok(!paramsOf(FightUrl(BASE_PAGE, '')).has(fightConfig.classParam));
});

test('the fight uses the class of the first deployed deck that names one', () =>
{
    const lists = [
        { id: 'deck-none', kind: fightConfig.deckKind },
        DECK_ENTRY,
    ];
    const decks = [
        { id: 'deck-none' },
        { id: 'deck-a', assignedClassId: CLASS_ID },
    ];
    assert.equal(DeployedFightClass(lists, decks, FALLBACK_CLASS_ID), CLASS_ID);
});

test('with no deployed deck naming a class the fight uses the fallback class', () =>
{
    const lists = [{ id: 'loadout-a', kind: 'loadout' }];
    assert.equal(DeployedFightClass(lists, [], FALLBACK_CLASS_ID), FALLBACK_CLASS_ID);
    assert.equal(DeployedFightClass([], [], FALLBACK_CLASS_ID), FALLBACK_CLASS_ID);
});
