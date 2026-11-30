// The Weights tab categories and defaults: create, rename, delete, move rows, fall back, defaults.
// Cases come from tests/fixtures/score-studio-weight-settings.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    AssignCategory,
    CategoryOf,
    CountInCategory,
    CreateCategory,
    DefaultOf,
    DeleteCategory,
    FallbackCategoryId,
    MergeWeightSettings,
    NormalizeWeightSettings,
    RenameCategory,
    SetDefaults,
    StartingWeightSettings,
} from '../tools/score-studio/studio/weightSettings.js';

const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/score-studio-weight-settings.json', import.meta.url), 'utf8'),
);

function starting()
{
    return StartingWeightSettings(fixture.groups, fixture.fallbackLabel);
}

function categoryIds(settings)
{
    return settings.categories.map((category) => category.id);
}

function categoryOfKey(settings, key)
{
    const row = fixture.rows.find((entry) => entry.key === key);
    return CategoryOf(
        settings,
        row.groupKey,
        key,
    );
}

test('weight settings start with one category per group and the fallback', () =>
{
    const settings = starting();
    assert.deepEqual(categoryIds(settings), [
        ...fixture.groups.map((group) => group.id),
        FallbackCategoryId,
    ]);
    for (const [key, expected] of Object.entries(fixture.expectedCategories))
    {
        assert.equal(categoryOfKey(settings, key), expected, key);
    }
});

test('weight settings create unique ids from labels', () =>
{
    const first = CreateCategory(starting(), fixture.create.label);
    assert.equal(first.id, fixture.create.id);
    const second = CreateCategory(first.settings, fixture.create.label);
    assert.equal(second.id, fixture.create.duplicateId);
    const blank = CreateCategory(starting(), fixture.create.blankLabel);
    assert.equal(blank.id, fixture.create.blankId);
});

test('weight settings rename a category and leave the old settings alone', () =>
{
    const before = starting();
    const after = RenameCategory(
        before,
        fixture.rename.id,
        fixture.rename.label,
    );
    const renamed = after.categories.find((category) => category.id === fixture.rename.id);
    assert.equal(renamed.label, fixture.rename.label);
    assert.notEqual(before.categories[0].label, fixture.rename.label);
});

test('weight settings move rows, and deleting their category sends them back', () =>
{
    const { settings, id } = CreateCategory(starting(), fixture.create.label);
    const moved = AssignCategory(
        settings,
        fixture.assign.keys,
        id,
    );
    for (const key of fixture.assign.keys)
    {
        assert.equal(categoryOfKey(moved, key), id, key);
    }
    assert.equal(CountInCategory(
        moved,
        fixture.rows,
        id,
    ), fixture.assign.keys.length);
    const deleted = DeleteCategory(moved, id);
    assert.equal(categoryIds(deleted).includes(id), false);
    for (const [key, expected] of Object.entries(fixture.expectedCategories))
    {
        assert.equal(categoryOfKey(deleted, key), expected, key);
    }
});

test('weight settings fall back when a group category is deleted, never the fallback', () =>
{
    const withoutCosts = DeleteCategory(starting(), fixture.rename.id);
    assert.equal(categoryOfKey(withoutCosts, fixture.assign.keys[0]), FallbackCategoryId);
    const kept = DeleteCategory(starting(), FallbackCategoryId);
    assert.equal(categoryIds(kept).includes(FallbackCategoryId), true);
    const nowhere = AssignCategory(
        starting(),
        fixture.assign.keys,
        fixture.create.id,
    );
    assert.deepEqual(nowhere.assignments, {});
});

test('weight settings keep only number defaults, else the game value', () =>
{
    const settings = SetDefaults(starting(), fixture.defaults);
    for (const [key, expected] of Object.entries(fixture.expectedDefaults))
    {
        const row = fixture.rows.find((entry) => entry.key === key);
        assert.equal(DefaultOf(
            settings,
            row,
            key,
        ), expected, key);
    }
});

test('weight settings normalize stored settings and merge imported ones', () =>
{
    assert.deepEqual(NormalizeWeightSettings(null, starting()), starting());
    const stored = {
        categories: fixture.importDocument.categories,
        assignments: fixture.importDocument.assignments,
        defaults: fixture.defaults,
    };
    const normalized = NormalizeWeightSettings(stored, starting());
    assert.deepEqual(categoryIds(normalized), [
        ...fixture.importDocument.categories.map((category) => category.id),
        FallbackCategoryId,
    ]);
    assert.equal(Object.keys(normalized.defaults).length, 1);
    const merged = MergeWeightSettings(starting(), fixture.importDocument);
    assert.equal(categoryIds(merged).length, categoryIds(starting()).length + 1);
    assert.deepEqual(merged.assignments, fixture.importDocument.assignments);
    assert.deepEqual(merged.defaults, fixture.importDocument.defaults);
});
