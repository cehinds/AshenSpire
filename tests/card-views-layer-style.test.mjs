// A card view part can carry its own opacity, blend mode and stacking number.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import cases from './fixtures/card-views-layer-style.json' with { type: 'json' };
import { balance } from '../src/content/balance.js';
import { CardViewsCss } from '../src/model/cardViewsCss.js';

const { sections } = balance.illustratedCard.textRules;
const { titles } = cases;

function rulesWith(change)
{
    const config = structuredClone(balance.cardViews);
    change(config.parts.find((part) => part.id === cases.partId));
    return CardViewsCss(config, sections).split(cases.ruleSeparator);
}

test(titles.none, () =>
{
    const rules = CardViewsCss(balance.cardViews, sections);
    assert.ok(!rules.includes(cases.opacityText));
    assert.ok(!rules.includes(cases.zText));
});

test(titles.styled, () =>
{
    const rules = rulesWith((part) =>
    {
        part.opacity = cases.opacity;
        part.blend = cases.blend;
        part.z = cases.z;
    });
    const styled = rules.filter((rule) => rule.includes(cases.zText));
    assert.equal(styled.length, cases.rulesPerStyledPart);
    styled.forEach((rule) =>
    {
        assert.ok(rule.includes(cases.opacityText));
        assert.ok(rule.includes(cases.blendText));
    });
    assert.ok(styled.some((rule) => rule.includes(cases.planeText)));
});

test(titles.defaults, () =>
{
    const rules = rulesWith((part) =>
    {
        part.z = null;
    });
    assert.ok(!rules.join(cases.ruleSeparator).includes(cases.zText));
});
