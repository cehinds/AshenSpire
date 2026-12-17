// Auto name history and candidate builder for the Master tags dialog.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/studio-auto-field.json' with { type: 'json' };
import { FieldHistory } from '../tools/score-studio/contentEditor/autoFieldHistory.js';
import {
    CandidateSource,
    HumanizeId,
    TagTokens,
} from '../tools/score-studio/contentEditor/autoCandidates.js';

const { history: historyData, candidates: candidateData, titles } = fixture;

function filledHistory()
{
    const history = new FieldHistory(historyData.initial);
    historyData.values.forEach((value) => history.Push(value));
    return history;
}

test(titles.aSingleEntryOffersNoStepping, () =>
{
    const history = new FieldHistory(historyData.initial);
    assert.equal(history.canStep, false);
});

test(titles.arrowsBecomeAvailableAtTwoEntries, () =>
{
    const history = new FieldHistory(historyData.initial);
    history.Push(historyData.values[0]);
    assert.equal(history.canStep, true);
    assert.equal(history.canBack, true);
    assert.equal(history.canForward, false);
});

test(titles.backAndForwardWalkTheEntriesAndStopAtThe, () =>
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

test(titles.typingAfterSteppingBackDropsTheForwardEn, () =>
{
    const history = filledHistory();
    for (let step = 0; step < historyData.backSteps; step += 1)
    {
        history.Back();
    }
    history.Push(historyData.typedAfterBack);
    assert.equal(history.canForward, false);
    assert.equal(history.value, historyData.typedAfterBack);
    assert.equal(history.count, historyData.values.length - historyData.backSteps + historyData.extraEntries);
});

test(titles.anEditNotYetRecordedSurvivesSteppingBack, () =>
{
    const { typedFirst, auto, typedLast } = historyData.unblurred;
    const history = new FieldHistory(historyData.initial);
    history.Push(typedFirst);
    history.Push(auto);
    assert.equal(history.BackFrom(typedLast), auto);
    assert.equal(history.ForwardFrom(auto), typedLast);
});

test(titles.idsAreTurnedIntoReadableWords, () =>
{
    assert.equal(
        HumanizeId(candidateData.humanized.id),
        candidateData.humanized.expected,
    );
});

test(titles.successiveAutoPressesGiveDifferentValues, () =>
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
