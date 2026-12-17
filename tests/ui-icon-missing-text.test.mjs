// An icon id with no icon never shows as text. Values are in the fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/ui-icon-missing-text.json' with { type: 'json' };
import { uiIconText } from '../src/content/uiIcons.js';

const { testNames } = cases;

test(testNames.missingShowsNothing, () =>
{
    assert.equal(uiIconText(cases.missingId), cases.empty);
});

test(testNames.knownShowsLabel, () =>
{
    assert.equal(uiIconText(cases.knownId), cases.knownLabel);
});

test(testNames.literalShowsAsWritten, () =>
{
    assert.equal(uiIconText(cases.literal), cases.literal);
});

test(testNames.freeTextShowsAsWritten, () =>
{
    assert.equal(uiIconText(cases.freeText), cases.freeText);
});

test(testNames.emptyShowsNothing, () =>
{
    assert.equal(uiIconText(cases.empty), cases.empty);
    assert.equal(uiIconText(undefined), cases.empty);
});
