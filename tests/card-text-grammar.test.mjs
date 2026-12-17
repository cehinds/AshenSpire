import test from 'node:test';
import assert from 'node:assert/strict';
import {
    OnceSentence,
    QualifierPhrase,
    RecurringSentence,
    SplitPrefix,
    WithPrefix,
} from '../src/model/cardTextGrammar.js';
import cases from './fixtures/card-text-grammar.json' with { type: 'json' };

const [
    firstTitle,
    secondTitle,
    thirdTitle,
    fourthTitle,
] = cases.titles;

const builders = {
    recurring: RecurringSentence,
    once: OnceSentence,
};

test(firstTitle, () =>
{
    for (const entry of cases.sentences)
    {
        assert.equal(builders[entry.kind](entry.parts), entry.expected, entry.label);
    }
});

test(secondTitle, () =>
{
    for (const entry of cases.prefixes)
    {
        assert.equal(WithPrefix(entry.tags, entry.text), entry.expected, entry.label);
    }
});

test(thirdTitle, () =>
{
    for (const entry of cases.splits)
    {
        assert.deepEqual(
            SplitPrefix(entry.text),
            {
                prefix: entry.prefix,
                rest: entry.rest,
            },
            entry.label,
        );
    }
});

test(fourthTitle, () =>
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
