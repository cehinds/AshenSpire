import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    OnceSentence,
    QualifierPhrase,
    RecurringSentence,
    SplitPrefix,
    WithPrefix,
} from '../src/model/cardTextGrammar.js';

const cases = JSON.parse(
    readFileSync(new URL('./fixtures/card-text-grammar.json', import.meta.url)),
);
const builders = {
    recurring: RecurringSentence,
    once: OnceSentence,
};

test('each trigger sentence reads the way its fixture says', () =>
{
    for (const entry of cases.sentences)
    {
        assert.equal(builders[entry.kind](entry.parts), entry.expected, entry.label);
    }
});

test('a tag prefix leads the text only for the tags the grammar lists', () =>
{
    for (const entry of cases.prefixes)
    {
        assert.equal(WithPrefix(entry.tags, entry.text), entry.expected, entry.label);
    }
});

test('a prefix is split back off a line', () =>
{
    assert.deepEqual(
        SplitPrefix('Power: Gain 1 MP.'),
        {
            prefix: 'Power: ',
            rest: 'Gain 1 MP.',
        },
    );
    assert.equal(SplitPrefix('Gain 1 MP.').prefix, '');
});

test('a condition folds into an event only where the grammar has a phrase', () =>
{
    for (const entry of cases.qualifiers)
    {
        assert.equal(
            QualifierPhrase(entry.condition, entry.event, entry.tokens),
            entry.expected,
            entry.label,
        );
    }
});
