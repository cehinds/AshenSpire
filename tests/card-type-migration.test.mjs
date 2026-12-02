// Verifies tag-filtered Card Type preview and bulk migration with tag preservation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { combatCardType } from '../src/model/playingCard.js';
import {
    ApplyCardTypeMigration,
    CollectCardTags,
    PreviewCardTypeMigration,
} from '../tools/score-studio/studio/cardTypeMigrationModel.js';

const fixture = JSON.parse(
    readFileSync(
        fileURLToPath(new URL('./fixtures/card-type-migration.json', import.meta.url)),
        'utf8',
    ),
);

test('CollectCardTags returns sorted unique tags across cards', () =>
{
    const tags = CollectCardTags(fixture.cards);
    assert.ok(tags.includes(fixture.smashTag));
    assert.deepEqual(tags, [...tags].sort((a, b) => a.localeCompare(b)));
});

test('PreviewCardTypeMigration skips spells when requested and predicts new footer', () =>
{
    const rows = PreviewCardTypeMigration(fixture.cards, {
        tag: fixture.smashTag,
        targetCardType: fixture.attackType,
        skipSpells: true,
        resolveFooter: combatCardType,
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].beforeFooter, fixture.footers.smash);
    assert.equal(rows[0].afterFooter, fixture.footers.attack);
});

test('ApplyCardTypeMigration sets cardType while preserving existing tags', () =>
{
    const cards = structuredClone(fixture.cards);
    const updated = ApplyCardTypeMigration(cards, {
        tag: fixture.smashTag,
        targetCardType: fixture.attackType,
        keepTags: true,
        skipSpells: true,
    });
    assert.equal(updated, 1);
    assert.equal(cards[0].cardType, fixture.attackType);
    assert.equal(cards[0]._edited, true);
    assert.ok(cards[0].tags.includes(fixture.smashTag));
    assert.equal(combatCardType(cards[0]), fixture.footers.attack);
    assert.equal(cards[1].cardType, undefined);
});
