import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const KIT_CSS = '../styles/kit.css';
const UI_CSS = '../styles/ui.css';
const RULES = [
    {
        file: UI_CSS,
        label: 'armament row body lays the name and actions out on one wrapping line',
        pattern: /\.armament-compact-body, \.armament-vacant-row\.is-empty\)\s*\{\s*display: flex;\s*flex-wrap: wrap;/,
    },
    {
        file: UI_CSS,
        label: 'Replace and Unequip sit beside the name, not under it',
        pattern: /\.armament-compact-row \.armament-position-actions\s*\{\s*flex: 0 0 auto;[\s\S]{0,40}padding-top: 0;/,
    },
    {
        file: KIT_CSS,
        label: 'a hidden portrait takes its column with it',
        pattern: /\.armoury-character:has\(> \.armoury-sprite-pane\[hidden\]\)\s*\{\s*grid-template-columns: minmax\(0, 1fr\);\s*grid-template-rows: auto;/,
    },
    {
        file: KIT_CSS,
        label: 'Character and Armoury list tabs size to their content',
        pattern: /\.armoury\[data-size='xl'\]:is\(\[data-pane='character'\], \[data-page='rack'\]\)\s*\{\s*height: auto;/,
    },
];

function readText(relativePath)
{
    return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

for (const rule of RULES)
{
    test(rule.label, () =>
    {
        assert.match(readText(rule.file), rule.pattern);
    });
}

test('a portrait image that fails to load hides its pane', () =>
{
    const source = readText('../src/ui/screens/equipment.js');
    assert.match(source, /addEventListener\('error'[\s\S]{0,200}pane\.hidden = true/);
});
