// Counter stacks per card type: the card's own entry wins, then its type's, then stacksPerCard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CounterStacksForCard, validateFixCoreRules } from '../src/model/fixCoreMechanics.js';
import { fixCoreMechanics as shipped } from '../src/content/generated/fixCoreMechanics.js';

const FIXTURE_URL = new URL('./fixtures/counter-stacks-by-type.json', import.meta.url);
const fixture = JSON.parse(readFileSync(FIXTURE_URL, 'utf8'));

test('a card gets its own stacks, else its card type stacks, else stacksPerCard', () =>
{
    for (const row of fixture.cases)
    {
        const stacks = CounterStacksForCard(
            fixture.rules,
            row.cardId,
            row.upgraded,
            row.cardType,
        );
        assert.equal(stacks, row.stacks, `${row.cardId} as ${row.cardType}`);
    }
});

test('the shipped rules validate; a stacks-by-type value outside 1..stacksMax fails', () =>
{
    assert.doesNotThrow(() => validateFixCoreRules(shipped));
    for (const table of fixture.badTables)
    {
        const counter = {
            ...shipped.counter,
            stacksByType: table,
        };
        const rules = {
            ...shipped,
            counter,
        };
        assert.throws(() => validateFixCoreRules(rules), /stacksByType/);
    }
});
