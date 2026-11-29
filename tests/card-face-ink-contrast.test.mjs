import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CARD_COMPONENTS } from '../src/content/cardComponents.generated.js';

const TOKENS_PATH = fileURLToPath(new URL('../content/config/ui/tokens.json', import.meta.url));
const CARD_CSS_PATH = fileURLToPath(new URL('../styles/illustrated-cards.css', import.meta.url));
const WCAG_BODY_TEXT_MIN = 4.5;
const RULES_BINDING = 'rules';
const PANEL_LAYER_ID = 'panel';
const INK_TOKEN = 'cardInk';
const PANEL_TOKEN = 'cardPanel';
const INK_REFERENCE = 'var(--card-ink)';
const PANEL_FILL_RULE = /\[data-component='panel'\]\s*\{[^}]*background:\s*var\(--card-panel\)/;
const VAR_REFERENCE = /^var\(--([a-z0-9-]+)\)$/;
const HEX_COLOUR = /^#([0-9a-f]{6})$/i;
const LINEAR_THRESHOLD = 0.03928;
const LUMINANCE_WEIGHTS = [
    0.2126,
    0.7152,
    0.0722,
];

const tokens = JSON.parse(readFileSync(TOKENS_PATH, 'utf8'));

function camelName(kebabName)
{
    return kebabName.replace(/-([a-z0-9])/g, (_match, letter) => letter.toUpperCase());
}

function resolveColour(colours, key)
{
    const value = colours[key];
    const reference = VAR_REFERENCE.exec(value);
    if (!reference)
    {
        return value;
    }
    return resolveColour(colours, camelName(reference[1]));
}

function channelLuminance(byte)
{
    const unit = byte / 255;
    return unit <= LINEAR_THRESHOLD
        ? unit / 12.92
        : ((unit + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex)
{
    const digits = HEX_COLOUR.exec(hex)[1];
    const channels = [0, 2, 4].map((start) => parseInt(digits.slice(start, start + 2), 16));
    return channels.reduce(
        (sum, byte, index) => sum + channelLuminance(byte) * LUMINANCE_WEIGHTS[index],
        0,
    );
}

function contrastRatio(first, second)
{
    const luminances = [
        relativeLuminance(first),
        relativeLuminance(second),
    ];
    const [light, dark] = luminances.sort((high, low) => low - high);
    return (light + 0.05) / (dark + 0.05);
}

function paletteVariants()
{
    const palette = tokens.color.palette;
    const themes = Object.entries(tokens.color.themes ?? {}).map(([name, theme]) => [
        name,
        { ...palette, ...theme.colors },
    ]);
    return [['palette', palette], ...themes];
}

function rulesLayers()
{
    const docs = [CARD_COMPONENTS.template, ...Object.values(CARD_COMPONENTS.cards)];
    return docs.flatMap((doc) => doc.layers.filter((layer) => layer.bind === RULES_BINDING));
}

test('card body ink is readable on the card panel fill in every palette', () =>
{
    for (const [name, colours] of paletteVariants())
    {
        const ink = resolveColour(colours, INK_TOKEN);
        const panel = resolveColour(colours, PANEL_TOKEN);
        const ratio = contrastRatio(ink, panel);
        assert.ok(
            ratio >= WCAG_BODY_TEXT_MIN,
            `${name}: card ink ${ink} on panel ${panel} is ${ratio.toFixed(2)}:1`,
        );
    }
});

test('every card face prints its rules text in the card ink token over a filled panel', () =>
{
    const layers = rulesLayers();
    assert.ok(layers.length > 0);
    for (const layer of layers)
    {
        assert.equal(layer.color, INK_REFERENCE);
    }
    const templateLayers = CARD_COMPONENTS.template.layers;
    const panelLayers = templateLayers.filter((layer) => layer.id === PANEL_LAYER_ID);
    assert.equal(panelLayers.length, 1);
    assert.match(readFileSync(CARD_CSS_PATH, 'utf8'), PANEL_FILL_RULE);
});
