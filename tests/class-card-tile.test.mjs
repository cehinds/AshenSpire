// The class card tile beside the relics: the card's art, its name, and its text on hover.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { classCardTile } from '../src/ui/components/classCardTile.js';
import fixture from './fixtures/class-card-tile.json' with { type: 'json' };

function registriesFor(classRow)
{
    return {
        classes: new Map([[fixture.classId, classRow]]),
        cards: new Map([[fixture.card.id, fixture.card]]),
    };
}

test(fixture.titles.art, () => withKitDom(() =>
{
    const tile = classCardTile(registriesFor(fixture.classRow), fixture.classId);

    assert.ok(tile.className.includes(fixture.expected.tileClass));
    assert.ok(tile.querySelector(fixture.expected.imageSelector));
    assert.equal(tile.getAttribute(fixture.expected.labelAttribute), fixture.expected.label);
}));

test(fixture.titles.none, () => withKitDom(() =>
{
    const tile = classCardTile(registriesFor(fixture.plainClassRow), fixture.classId);

    assert.equal(tile, null);
}));
