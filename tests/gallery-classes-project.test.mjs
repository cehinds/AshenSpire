// The class pickers read the open project's class records by name: a dropped built-in class is
// not listed, and a class the project made shows by its name, not its id. Cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/gallery-classes-project.json' with { type: 'json' };

globalThis.localStorage = {
    getItem: () => null,
    setItem: () =>
    {},
    removeItem: () =>
    {},
};
const { paths } = fixture;
const { SetRemovedRecords } = await import(paths.removed);
const { RegisterBuiltinRecords } = await import(paths.kindRecords);
const { KindOf } = await import(paths.kindRegistry);
const { state } = await import(paths.state);
const { GalleryClasses, GalleryClassName, IsGameClassId } = await import(paths.galleryClasses);

const classSource = KindOf(fixture.kindId).source;

function listed()
{
    return GalleryClasses().map(({ id, name }) => (
        {
            id,
            name,
        }
    ));
}

test('a dropped built-in class is not listed and a made class shows its name', () =>
{
    RegisterBuiltinRecords(classSource.builtin, () => structuredClone(fixture.builtinRows));
    state[classSource.list] = structuredClone(fixture.customClasses);
    SetRemovedRecords(fixture.dropped);
    assert.deepEqual(listed(), fixture.expectedWhenDropped);
    assert.equal(GalleryClassName(fixture.customClasses[0].id), fixture.customClasses[0].name);
});

test('the game classes stay known after a project drops them', () =>
{
    assert.equal(IsGameClassId(fixture.builtinRows[1].id), true);
    assert.equal(IsGameClassId(fixture.customClasses[0].id), false);
});

test('a project that drops nothing lists every built-in class', () =>
{
    state[classSource.list] = [];
    SetRemovedRecords(undefined);
    assert.deepEqual(listed(), fixture.expectedUntouched);
});
