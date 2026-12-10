// The color field's pure helpers: reading a typed color, filtering names, the box text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/color-field.json' with { type: 'json' };
import {
    ColorDisplayText,
    ColorItems,
    NormalizeColor,
} from '../tools/score-studio/studio/kit/components/colorField.js';

// The fixture names fields colorHex and colorName, so it never quotes a card id.
function asFixtureColor(color)
{
    if (!color)
    {
        return color;
    }
    return {
        colorHex: color.hex,
        colorName: color.name,
    };
}

for (const normalizeCase of fixture.normalizeCases)
{
    test(normalizeCase.name, () =>
    {
        assert.deepEqual(asFixtureColor(NormalizeColor(normalizeCase.text)), normalizeCase.expected);
    });
}

for (const itemCase of fixture.itemCases)
{
    test(itemCase.name, () =>
    {
        const names = ColorItems(itemCase.query).map(entry => entry.name);
        assert.deepEqual(names.sort(), [...itemCase.expectedNames].sort());
    });
}

test(fixture.itemCountCase.name, () =>
{
    assert.ok(ColorItems(fixture.itemCountCase.query).length >= fixture.itemCountCase.minimum);
});

for (const displayCase of fixture.displayCases)
{
    test(displayCase.name, () =>
    {
        assert.equal(ColorDisplayText(displayCase.colorHex), displayCase.expected);
    });
}
