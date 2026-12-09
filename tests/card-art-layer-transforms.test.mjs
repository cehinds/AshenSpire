import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AllCardArtAssets } from '../src/content/cardArtAssets.js';
import {
    proceduralDefinitionArt,
    simpleCardArt,
} from '../src/ui/cardArtComposition.js';
import { cardArtLayersHtml } from '../src/ui/cardArtLayers.js';

function readFixture(relativePath)
{
    return JSON.parse(
        readFileSync(
            new URL(relativePath, import.meta.url),
            'utf8',
        ),
    );
}

const cardFixture = readFixture('./fixtures/card-art-overrides.json');
const cases = readFixture('./fixtures/card-art-layer-transforms.json');

function spriteOf(art, id)
{
    return art.componentArt.sprites.find((sprite) => sprite.id === id);
}

function fillValue(template, value)
{
    return template.replace('{value}', String(value));
}

test('per-layer transform overrides adjust opacity, rotation, scale and offset', () =>
{
    const transform = cases.objectTransform;
    const card = {
        ...cardFixture.card,
        art: {
            layers: {
                transforms: {
                    [cases.objectLayer]: transform,
                },
            },
        },
    };
    const baseArt = simpleCardArt(cardFixture.card);
    const baseObject = spriteOf(baseArt, cases.objectLayer);
    const art = simpleCardArt(card);
    const objectSprite = spriteOf(art, cases.objectLayer);
    assert.equal(objectSprite.css.opacity, String(transform.opacity));
    assert.ok(
        objectSprite.css.transform.includes(
            fillValue(cases.rotateTemplate, transform.rotation),
        ),
    );
    assert.ok(
        objectSprite.css.transform.includes(
            fillValue(cases.scaleTemplate, transform.scale),
        ),
    );
    assert.equal(
        Number.parseFloat(objectSprite.css.left),
        Number.parseFloat(baseObject.css.left) + transform.x,
    );
    assert.equal(
        Number.parseFloat(objectSprite.css.top),
        Number.parseFloat(baseObject.css.top) + transform.y,
    );
});

test('appearance overrides apply flip, split scale, blend mode, filters and glow into rendered HTML', () =>
{
    const appearance = cases.appearanceTransform;
    const art = simpleCardArt({
        ...cardFixture.card,
        art: {
            layers: {
                transforms: {
                    [cases.objectLayer]: appearance,
                },
            },
        },
    });
    const sprite = spriteOf(art, cases.objectLayer);
    const expectedScale = cases.scalePairTemplate
        .replace('{x}', String(-appearance.scaleX))
        .replace('{y}', String(appearance.scaleY));
    const expectedGlow = cases.glowTemplate
        .replace('{radius}', String(appearance.glowRadius))
        .replace('{color}', appearance.glowColor);
    assert.ok(sprite.css.transform.includes(expectedScale));
    assert.equal(sprite.css.mixBlendMode, appearance.blendMode);
    assert.ok(sprite.css.filter.includes(fillValue(cases.hueTemplate, appearance.hue)));
    assert.ok(sprite.css.filter.includes(fillValue(cases.saturateTemplate, appearance.saturate)));
    assert.ok(
        sprite.css.filter.includes(fillValue(cases.brightnessTemplate, appearance.brightness)),
    );
    assert.ok(sprite.css.filter.includes(fillValue(cases.contrastTemplate, appearance.contrast)));
    assert.ok(sprite.css.filter.includes(expectedGlow));

    const html = cardArtLayersHtml(art);
    assert.ok(html.includes(`${cases.blendCssPrefix}${appearance.blendMode}`));
    assert.ok(html.includes(expectedGlow));
});

test('user-added custom layers appear in rendered sprites and can be hidden cleanly', () =>
{
    const added = cases.addedLayer;
    const withCustom = simpleCardArt({
        ...cardFixture.card,
        art: {
            layers: {
                added: [added],
            },
        },
    });
    const customSprite = spriteOf(withCustom, added.id);
    assert.ok(customSprite);
    assert.equal(customSprite.assetId, added.assetId);
    assert.ok(cardArtLayersHtml(withCustom).includes(`${cases.layerAttrPrefix}${added.id}"`));

    const hiddenCustom = simpleCardArt({
        ...cardFixture.card,
        art: {
            layers: {
                added: [added],
                hidden: [added.id],
            },
        },
    });
    assert.equal(spriteOf(hiddenCustom, added.id), undefined);
});

test('backgroundColor override removes procedural tint with none or applies a custom hex color', () =>
{
    const baseArt = proceduralDefinitionArt(cardFixture.card);
    assert.ok(baseArt.componentArt.backgroundColor);

    const cleared = proceduralDefinitionArt({
        ...cardFixture.card,
        art: {
            layers: {
                backgroundColor: cases.backgroundNone,
            },
        },
    });
    assert.equal(cleared.componentArt.backgroundColor, null);

    const tinted = proceduralDefinitionArt({
        ...cardFixture.card,
        art: {
            layers: {
                backgroundColor: cases.customTintHex,
            },
        },
    });
    assert.deepEqual(
        tinted.componentArt.backgroundColor,
        {
            id: cases.customTintId,
            color: cases.customTintHex,
        },
    );
});

test('background layer transforms emit backgroundStyle with opacity, transform and filter', () =>
{
    const transform = cases.backgroundTransform;
    const art = proceduralDefinitionArt({
        ...cardFixture.card,
        art: {
            layers: {
                transforms: {
                    [cases.backgroundLayer]: transform,
                },
            },
        },
    });
    assert.equal(art.componentArt.backgroundStyle.opacity, String(transform.opacity));
    assert.ok(
        art.componentArt.backgroundStyle.transform.includes(
            fillValue(cases.rotateTemplate, transform.rotation),
        ),
    );
    assert.ok(
        art.componentArt.backgroundStyle.transform.includes(
            fillValue(cases.scaleTemplate, transform.scale),
        ),
    );
    assert.ok(
        art.componentArt.backgroundStyle.filter.includes(
            fillValue(cases.hueTemplate, transform.hue),
        ),
    );
});

test('AllCardArtAssets spans every configured visual asset category across both catalogs', () =>
{
    const all = AllCardArtAssets();
    const kinds = new Set(all.map((entry) => entry.kind));
    for (const expected of cases.expectedCategories)
    {
        assert.ok(kinds.has(expected), expected);
    }
});

test('per-layer tintColor override attaches layerTint and emits data-art-tint HTML', () =>
{
    const art = simpleCardArt({
        ...cardFixture.card,
        art: {
            layers: {
                transforms: {
                    [cases.objectLayer]: {
                        tintColor: cases.customTintHex,
                    },
                },
            },
        },
    });
    const sprite = spriteOf(art, cases.objectLayer);
    assert.ok(sprite.layerTint);
    assert.equal(sprite.layerTint.color, cases.customTintHex);
    assert.equal(sprite.etherealTint, undefined);
    const html = cardArtLayersHtml(art);
    assert.ok(html.includes(fillValue(cases.tintAttrTemplate, cases.customTintHex)));
});
