import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { UiPaint, InstallStylePalette } from '../src/ui/uiPaint.js';
import { ValidPaint } from '../engine/runtime/validPaint.js';
import { mapFogDefs } from '../src/ui/components/mapFog.js';
import {
    PaletteProblems,
} from '../tools/score-studio/studio/workspace/settingsLibrary/paletteValidation.js';
import {
    SettingsDocument,
} from '../tools/score-studio/studio/workspace/settingsLibrary/document.js';
import { PaletteFallback } from './helpers/paletteFallback.mjs';
import sample from './fixtures/score-studio-palette.json' with { type: 'json' };

const [sheetTest, graphicsTest, changeTest, markupTest, validateTest] = sample.names;
const read = file => readFileSync(new URL(file, import.meta.url), sample.encoding);
const swatches = palette => Object.values(palette).flatMap(table => Object.keys(table));
const files = (folder, ext) => readdirSync(new URL(folder, import.meta.url), { recursive: true })
    .filter(item => item.endsWith(ext))
    .map(item => folder + item.replaceAll(/\\/g, sample.root.at(-1)));

test(sheetTest, () =>
{
    const keys = new Set();
    for (const file of files(sample.sheetFolder, sample.css))
    {
        const text = read(file);
        for (const match of text.matchAll(/var\((--paint-[\w-]+),/g))
        {
            keys.add(match[1]);
        }
        assert.doesNotMatch(PaletteFallback(text), /var\(--paint-/);
    }
    const sheets = JSON.parse(read(sample.root + sample.styles));
    assert.deepEqual([...keys].sort(), swatches(sheets).sort());
    assert.deepEqual(PaletteProblems(sample.styles, sheets), []);
});

test(graphicsTest, () =>
{
    const code = files(sample.rendererFolder, sample.js).map(read);
    for (const [group, table] of Object.entries(UiPaint))
    {
        const ref = sample.ref + group;
        const source = code.filter(text => text.includes(ref)).join();
        for (const key of Object.keys(table))
        {
            const variable = ref + sample.dot + key;
            const markers = Array.from(source.matchAll(/@paint\((\w+)\)/g), m => m[1]);
            assert.ok(source.includes(variable) || markers.includes(key), variable);
        }
    }
    assert.deepEqual(PaletteProblems(sample.ui, UiPaint), []);
});

test(changeTest, () =>
{
    const input = read(sample.root + sample.styles);
    const doc = new SettingsDocument(sample.styles, input);
    const out = new Map();
    const target = { setProperty: (key, color) => out.set(key, color) };
    InstallStylePalette(target);
    const before = new Map(out);
    const value = out.get(sample.property) === sample.alternate
        ? sample.second
        : sample.alternate;
    doc.Set([sample.name, sample.property], value);
    InstallStylePalette(target, JSON.parse(doc.text));
    assert.deepEqual(out, new Map(before).set(sample.property, value));
    doc.Step(doc.undo, doc.redo);
    assert.equal(doc.text, input);
});

test(markupTest, t =>
{
    const before = UiPaint.mapFog.fill3;
    t.after(() => { UiPaint.mapFog.fill3 = before; });
    UiPaint.mapFog.fill3 = sample.alternate;
    const markup = mapFogDefs(sample.label);
    assert.ok(markup.includes(sample.alternate));
    assert.ok(markup.includes(sample.label));
});

test(validateTest, () =>
{
    for (const value of sample.values)
    {
        assert.ok(ValidPaint(value), value);
    }
    for (const value of sample.invalid)
    {
        assert.equal(ValidPaint(value), false, value);
        assert.ok(PaletteProblems(sample.styles, { group: { [sample.property]: value } }).length);
    }
    assert.ok(PaletteProblems(sample.styles, { group: { [sample.invalidKey]: sample.second } }).length);
});
