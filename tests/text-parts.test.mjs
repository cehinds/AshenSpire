import test from 'node:test';
import assert from 'node:assert/strict';
import {
    GoverningRuleIndex,
    RuleForSections,
    TextPartsOf,
} from '../src/ui/components/textParts.js';
import fixture from './fixtures/text-parts.json' with { type: 'json' };

const [partsTitle, governingTitle, globalTitle, buildTitle] = fixture.titles;
const textRules = {
    parts: fixture.parts,
    targets: fixture.targets,
    sections: fixture.sections,
    rules: fixture.rules,
};

test(partsTitle, () =>
{
    assert.deepEqual(TextPartsOf(textRules), fixture.expectedParts);
});

test(governingTitle, () =>
{
    for (const { section, cardType, index } of fixture.governing)
    {
        assert.equal(GoverningRuleIndex(textRules, section, cardType), index, section + cardType);
    }
});

test(globalTitle, () =>
{
    const { section, cardType, index } = fixture.ungoverned;

    assert.equal(GoverningRuleIndex(textRules, section, cardType), index);
});

test(buildTitle, () =>
{
    const { sections, cardTypes, rule } = fixture.build;

    assert.deepEqual(RuleForSections(textRules, sections, cardTypes), rule);
});
