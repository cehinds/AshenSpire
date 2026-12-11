// Game rules entry header: every action is a row of one ⋮ menu built from config, and the entry
// name shows once.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import cases from './fixtures/content-editor-entry-menu.json' with { type: 'json' };
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';

const { titles } = cases;

function sourceOf(path)
{
    return readFileSync(join(REPO_ROOT, path), cases.encoding);
}

test(titles.menuItems, () =>
{
    const ids = UI_CONFIG.formKit.entryMenu.items.map((item) => item.id);
    assert.deepEqual(ids, cases.items);
    for (const item of UI_CONFIG.formKit.entryMenu.items.filter((row) => row.text))
    {
        assert.ok(UI_CONFIG.text[item.text], item.id);
        assert.ok(UI_CONFIG.glyphs[item.glyph], item.id);
    }
});

test(titles.noInlineButtons, () =>
{
    const source = sourceOf(cases.sectionFile);
    for (const name of cases.removedMethods)
    {
        assert.ok(!source.includes(name), name);
    }
});

test(titles.nameOnce, () =>
{
    assert.ok(sourceOf(cases.listFile).includes(cases.caseFold));
});
