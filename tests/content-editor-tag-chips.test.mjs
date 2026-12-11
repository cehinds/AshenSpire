// Tag fields draw the card inspector's chips. The cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-tag-chips.json' with { type: 'json' };
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= fixture.location;
const { IsTagsField, TagChipsControl } = await import(fixture.lightModule);
const { AddTagOnce, RegisterStudioTagChips } = await import(fixture.module);
RegisterStudioTagChips();

test(fixture.titles.marked, () =>
{
    const sections = ResolveSections(EDITOR_CONFIG);
    for (const id of fixture.sections)
    {
        const section = sections.find((entry) => entry.id === id);
        const field = section.fields.find((candidate) => candidate.path === fixture.path);
        assert.equal(IsTagsField(field), true, id);
        assert.equal(field.kind, fixture.kind, id);
    }
});

test(fixture.titles.chips, () =>
{
    const restore = installDom();
    try
    {
        const items = [...fixture.items];
        const control = TagChipsControl(items, (mutate) => mutate());
        const chips = control.querySelectorAll(fixture.selectors.chip);
        assert.equal(chips.length, fixture.items.length);
        assert.equal(control.querySelectorAll(fixture.selectors.add).length > 0, true);
        const remove = chips[fixture.removeAt].querySelector(fixture.selectors.remove);
        remove.dispatchEvent({ type: fixture.clickEvent, stopPropagation() {} });
        assert.deepEqual(items, fixture.left);
    }
    finally
    {
        restore();
    }
});

test(fixture.titles.once, () =>
{
    const items = [...fixture.items];
    assert.equal(AddTagOnce(items, fixture.items[0], (mutate) => mutate()), false);
    assert.equal(AddTagOnce(items, fixture.fresh, (mutate) => mutate()), true);
    assert.deepEqual(items, [...fixture.items, fixture.fresh]);
});
