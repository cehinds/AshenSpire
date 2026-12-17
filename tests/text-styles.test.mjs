import test from 'node:test';
import assert from 'node:assert/strict';
import { StyleFromPart, StyleName, StyleSummary } from '../src/model/textStyles.js';
import { GoverningRuleIndex } from '../src/ui/components/textParts.js';
import { MatchingRules } from '../src/ui/components/textRules.js';
import fixture from './fixtures/text-styles.json' with { type: 'json' };

const [nameTitle, summaryTitle, fromTitle, specificityTitle, missTitle] = fixture.titles;
const { specificity } = fixture;

test(nameTitle, () =>
{
    assert.equal(StyleName(fixture.unnamed, 0, fixture.context), fixture.unnamedName);
    assert.equal(StyleName(fixture.empty, fixture.emptyIndex, fixture.context), fixture.emptyName);
    assert.equal(StyleName(fixture.named, 0, fixture.context), fixture.namedName);
});

test(summaryTitle, () =>
{
    const { parts, words, rule, text, nothing } = fixture.summary;

    assert.equal(StyleSummary(rule, parts, words), text);
    assert.equal(StyleSummary(fixture.empty, parts, words), nothing);
});

test(fromTitle, () =>
{
    assert.deepEqual(StyleFromPart(fixture.fromPart), fixture.fromPart.expected);
});

test(specificityTitle, () =>
{
    const { textRules, section, cardType, cardId } = specificity;
    const matching = MatchingRules(section, cardType, textRules, cardId).map((rule) => rule.label);

    assert.deepEqual(matching, specificity.matching);
    assert.equal(GoverningRuleIndex(textRules, section, cardType, cardId), specificity.governing);
    assert.equal(GoverningRuleIndex(textRules, section, cardType), specificity.withoutId);
    assert.equal(GoverningRuleIndex(textRules, section, specificity.unmatchedType), specificity.withoutType);
});

test(missTitle, () =>
{
    const { textRules, section, unmatchedType, unmatchedId } = specificity;
    const labels = MatchingRules(section, unmatchedType, textRules, unmatchedId)
        .map((rule) => rule.label);

    assert.deepEqual(labels, [textRules.rules[0].label]);
});
