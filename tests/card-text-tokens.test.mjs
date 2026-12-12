import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/fixtureChainTag.mjs';
import { FillTemplate } from '../src/model/textTemplate.js';
import { nodes } from '../src/model/effectConfig.js';
import { TextTokenEntry } from '../src/model/cardTextTokens.js';
import { checkTemplate } from '../src/model/validate/templates.js';
import { CardTextChips } from '../src/ui/components/cardTextChips.js';
import fixture from './fixtures/card-text-tokens.json' with { type: 'json' };

const [
    tagTitle,
    stanceTitle,
    numbersTitle,
    unknownTitle,
    editTitle,
] = fixture.titles;

function chainNode()
{
    return nodes.find((node) => node.id === fixture.tag.chainId);
}

test(tagTitle, () =>
{
    const html = CardTextChips(fixture.tag.text);

    assert.ok(html.includes(fixture.tag.chipClass));
    assert.ok(html.includes(fixture.tag.name));
    assert.ok(!html.includes(fixture.tag.glyph), fixture.tag.plainMessage);
    assert.ok(!html.includes(fixture.tag.colorAttribute), fixture.tag.plainMessage);
    assert.ok(html.includes(fixture.tag.tipAttribute));
    assert.ok(html.includes(fixture.tag.encodedSpace));
    assert.ok(!html.includes(chainNode().blurb), fixture.tag.bareSpaceMessage);
});

test(stanceTitle, () =>
{
    const html = CardTextChips(fixture.stance.text);

    assert.ok(html.includes(fixture.stance.chipClass));
    assert.ok(html.includes(fixture.stance.sigilMarker));
    assert.ok(html.includes(fixture.stance.name));
});

test(numbersTitle, () =>
{
    const filled = FillTemplate(fixture.numbers.text, fixture.numbers.values);
    const html = CardTextChips(filled);

    assert.ok(html.includes(fixture.numbers.contains));
    assert.ok(html.includes(fixture.tag.chipClass));
});

test(unknownTitle, () =>
{
    const html = CardTextChips(fixture.unknown.text);
    const errors = [];
    checkTemplate(fixture.unknown.text, [], fixture.unknown.path, (path, message) => errors.push(message));

    assert.ok(html.includes(fixture.unknown.token));
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes(fixture.unknown.errorPart));
});

test(editTitle, () =>
{
    const node = chainNode();
    const original = node.blurb;
    try
    {
        node.blurb = fixture.edit.description;
        assert.equal(TextTokenEntry(fixture.tag.name.toLowerCase()).tip, fixture.edit.description);
        const encoded = fixture.edit.description.replaceAll(fixture.tag.space, fixture.tag.encodedSpace);
        assert.ok(CardTextChips(fixture.tag.text).includes(encoded));
    }
    finally
    {
        node.blurb = original;
    }
});
