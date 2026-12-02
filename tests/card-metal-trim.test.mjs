import assert from 'node:assert/strict';
import test from 'node:test';
import { CardTrimCatalog, CardTrimFor, CardTrimHtml } from '../src/ui/components/cardTrim.js';

function materialSvg(design)
{
    const html = CardTrimHtml(design, 1);
    const image = html.match(/src="data:image\/svg\+xml,([^"]+)"/);
    assert.ok(image, 'The trim carries its own SVG image document');
    return decodeURIComponent(image[1]);
}

test('each metal trim resolves its paint and ornament references inside its own image', () =>
{
    for (const design of Object.values(CardTrimCatalog()))
    {
        const svg = materialSvg(design);
        const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
        const localIds = new Set(ids);
        assert.equal(localIds.size, ids.length, design.name);

        const paint = [...svg.matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1]);
        const motifs = [...svg.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
        assert.ok(paint.length && motifs.length, design.name);
        for (const reference of [...paint, ...motifs])
        {
            assert.ok(localIds.has(reference), `${design.name}: ${reference}`);
        }
        assert.ok(svg.includes(`stop-color="${design.metal}"`), design.name);
        assert.ok(svg.includes(`stop-color="${design.shadow}"`), design.name);
        assert.ok(svg.includes(`fill="${design.enamel}"`), design.name);
    }
});

test('a studio palette override affects only images produced with that registry', () =>
{
    const [id, design] = Object.entries(CardTrimCatalog())[0];
    const baseline = materialSvg(design);
    const custom = { ...design, metal: '#123456', enamel: '#1cfe3b' };
    const registries = { balance: { illustratedCard: { trims: { [id]: custom } } } };
    const def = { art: { trim: id } };
    const override = materialSvg(CardTrimFor(def, registries));
    assert.ok(override.includes(`stop-color="${custom.metal}"`));
    assert.ok(override.includes(`fill="${custom.enamel}"`));
    assert.notEqual(override, baseline);
    assert.equal(materialSvg(CardTrimFor(def)), baseline);
});
