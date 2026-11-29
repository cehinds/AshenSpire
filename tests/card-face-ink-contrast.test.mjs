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
const PARCHMENT_TOKEN = 'parchment';
const INK_REFERENCE = 'var(--card-ink)';
const PANEL_FILL_RULE = /\[data-component='panel'\]\s*\{[^}]*background:\s*var\(--card-panel\)/;
const VAR_REFERENCE = /^var\(--([a-z0-9-]+)\)$/;
const HEX_COLOUR = /^#([0-9a-f]{6})$/i;
const BYTE_MAX = 255;
const LINEAR_THRESHOLD = 0.03928;
const LINEAR_DIVISOR = 12.92;
const GAMMA_OFFSET = 0.055;
const GAMMA_SCALE = 1.055;
const GAMMA_EXPONENT = 2.4;
const CONTRAST_FLARE = 0.05;
const HEX_PAIR_LENGTH = 2;
const HEX_RADIX = 16;
const CHANNEL_OFFSETS = [
    0,
    2,
    4,
];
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

// Mirrors CSS: a custom property's var() resolves where it is declared, so a :root
// value never sees a theme's redeclarations made lower on body.
function resolveColour(palette, theme, key)
{
    const declaredByTheme = Object.hasOwn(theme, key);
    const scopeTheme = declaredByTheme
        ? theme
        : {};
    const value = declaredByTheme
        ? theme[key]
        : palette[key];
    const reference = VAR_REFERENCE.exec(value);
    if (!reference)
    {
        return value;
    }
    return resolveColour(palette, scopeTheme, camelName(reference[1]));
}

function channelLuminance(byte)
{
    const unit = byte / BYTE_MAX;
    return unit <= LINEAR_THRESHOLD
        ? unit / LINEAR_DIVISOR
        : ((unit + GAMMA_OFFSET) / GAMMA_SCALE) ** GAMMA_EXPONENT;
}

function relativeLuminance(hex)
{
    const digits = HEX_COLOUR.exec(hex)[1];
    const channels = CHANNEL_OFFSETS.map(
        (start) => parseInt(digits.slice(start, start + HEX_PAIR_LENGTH), HEX_RADIX),
    );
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
    return (light + CONTRAST_FLARE) / (dark + CONTRAST_FLARE);
}

function themeVariants()
{
    const themes = Object.entries(tokens.color.themes ?? {}).map(([name, theme]) => [
        name,
        theme.colors ?? {},
    ]);
    return [['palette', {}], ...themes];
}

function rulesLayers()
{
    const docs = [CARD_COMPONENTS.template, ...Object.values(CARD_COMPONENTS.cards)];
    return docs.flatMap((doc) => doc.layers.filter((layer) => layer.bind === RULES_BINDING));
}

test('card body ink is readable on the card panel fill in every palette', () =>
{
    const palette = tokens.color.palette;
    for (const [name, theme] of themeVariants())
    {
        const ink = resolveColour(palette, theme, INK_TOKEN);
        const panel = resolveColour(palette, theme, PANEL_TOKEN);
        const parchment = resolveColour(palette, theme, PARCHMENT_TOKEN);
        assert.equal(panel, parchment, `${name}: the panel fill does not follow its parchment`);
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
