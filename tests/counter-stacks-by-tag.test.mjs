// Counter stacks per counter tag: the card's own entry wins, then its tag's, then stacksPerCard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CounterStacksForCard, validateFixCoreRules } from '../src/model/fixCoreMechanics.js';
import { fixCoreMechanics as shipped } from '../src/content/generated/fixCoreMechanics.js';

const FIXTURE_PATH = fileURLToPath(
    new URL('./fixtures/counter-stacks-by-tag.json', import.meta.url),
);
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

test('a card gets its own stacks, else its counter tag stacks, else stacksPerCard', () =>
{
    for (const row of fixture.cases)
    {
        const stacks = CounterStacksForCard(
            fixture.rules,
            row.cardId,
            row.upgraded,
            row.cardTags,
        );
        assert.equal(stacks, row.stacks, `${row.cardId} with ${row.cardTags}`);
    }
});

test('the shipped rules validate; a stacks-by-tag value outside 1..stacksMax fails', () =>
{
    assert.doesNotThrow(() => validateFixCoreRules(shipped));
    for (const table of fixture.badTables)
    {
        const counter = {
            ...shipped.counter,
            stacksByTag: table,
        };
        const rules = {
            ...shipped,
            counter,
        };
        assert.throws(() => validateFixCoreRules(rules), /stacksByTag/);
    }
});
