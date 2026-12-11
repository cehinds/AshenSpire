// The Items gallery lists the equipment the project's own game content holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectOwnedItemEntries } from '../tools/score-studio/studio/projectOwnedItems.js';
import fixture from './fixtures/project-owned-items.json' with { type: 'json' };

function keysOf(entries)
{
    return entries.map((entry) => entry.key);
}

test(fixture.titles.listed, () =>
{
    const keys = keysOf(ProjectOwnedItemEntries(fixture.content));

    assert.ok(keys.includes(fixture.keys.weapon));
    assert.ok(keys.includes(fixture.keys.armour));
});

test(fixture.titles.stock, () =>
{
    const keys = keysOf(ProjectOwnedItemEntries(fixture.content));

    assert.ok(!keys.includes(fixture.keys.stock));
});

test(fixture.titles.triggers, () =>
{
    const entries = ProjectOwnedItemEntries(fixture.content);
    const weapon = entries.find((entry) => entry.key === fixture.keys.weapon);

    assert.equal(weapon.raw.triggers[0].name, fixture.triggerName);
});

test(fixture.titles.none, () =>
{
    assert.deepEqual(ProjectOwnedItemEntries({}), []);
});

test(fixture.titles.flag, () =>
{
    const entries = ProjectOwnedItemEntries(fixture.content);

    assert.ok(entries.every((entry) => entry[fixture.flag] === true));
});
