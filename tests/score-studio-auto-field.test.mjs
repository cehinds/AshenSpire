// Auto name history and candidate builder for the Master tags dialog.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadTestFixture } from './helpers/test-fixture.mjs';
import { FieldHistory } from '../tools/score-studio/contentEditor/autoFieldHistory.js';
import {
    CandidateSource,
    HumanizeId,
    TagTokens,
} from '../tools/score-studio/contentEditor/autoCandidates.js';

const fixture = ReadTestFixture('studio-auto-field.json');
const { history: historyData, candidates: candidateData } = fixture;

function filledHistory()
{
    const history = new FieldHistory(historyData.initial);
    historyData.values.forEach((value) => history.Push(value));
    return history;
}

test('a single entry offers no stepping', () =>
{
    const history = new FieldHistory(historyData.initial);
    assert.equal(history.canStep, false);
});

test('arrows become available at two entries', () =>
{
    const history = new FieldHistory(historyData.initial);
    history.Push(historyData.values[0]);
    assert.equal(history.canStep, true);
    assert.equal(history.canBack, true);
    assert.equal(history.canForward, false);
});

test('back and forward walk the entries and stop at the ends', () =>
{
    const history = filledHistory();
    for (let step = 0; step < historyData.values.length + historyData.backSteps; step += 1)
    {
        history.Back();
    }
    assert.equal(history.value, historyData.initial);
    assert.equal(history.canBack, false);
    history.Forward();
    assert.equal(history.value, historyData.values[0]);
});

test('typing after stepping back drops the forward entries', () =>
{
    const history = filledHistory();
    for (let step = 0; step < historyData.backSteps; step += 1)
    {
        history.Back();
    }
    history.Push(historyData.typedAfterBack);
    assert.equal(history.canForward, false);
    assert.equal(history.value, historyData.typedAfterBack);
    assert.equal(history.count, historyData.values.length - historyData.backSteps + 2);
});

test('an edit not yet recorded survives stepping back and forward', () =>
{
    const { typedFirst, auto, typedLast } = historyData.unblurred;
    const history = new FieldHistory(historyData.initial);
    history.Push(typedFirst);
    history.Push(auto);
    assert.equal(history.BackFrom(typedLast), auto);
    assert.equal(history.ForwardFrom(auto), typedLast);
});

test('ids are turned into readable words', () =>
{
    assert.equal(
        HumanizeId(candidateData.humanized.id),
        candidateData.humanized.expected,
    );
});

test('successive Auto presses give different values', () =>
{
    const source = new CandidateSource({
        templates: candidateData.templates,
        maxTries: candidateData.maxTries,
        tokensAt: (roll) => TagTokens({
            draft: candidateData.draft,
            category: candidateData.category,
            settings: candidateData.settings,
            roll,
            seedId: candidateData.seedId,
        }),
    });
    const given = [];
    for (let press = 0; press < candidateData.presses; press += 1)
    {
        given.push(source.Next());
    }
    assert.equal(new Set(given).size, given.length);
    assert.ok(given.every(Boolean));
});
