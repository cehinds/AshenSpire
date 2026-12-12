// A project overlay's saves are kept under their own keys, so a run saved under one set of rules
// is never resumed under another.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/save-namespace.json' with { type: 'json' };
import overlayRegistry from '../tools/score-studio/projects/overlay/overlay.json' with { type: 'json' };
import { createMemoryStorage } from '../src/engine/save.js';
import {
    CreateNamespacedStorage,
    SaveNamespaceParam,
    IsStorageBackedBy,
    SaveNamespaceFrom,
    StorageForSearch,
} from '../src/engine/saveNamespace.js';

test(fixture.names.from, () =>
{
    assert.equal(SaveNamespaceFrom(fixture.searches.named), fixture.namespaceId);
    assert.equal(SaveNamespaceFrom(fixture.searches.none), null);
    assert.equal(SaveNamespaceFrom(fixture.searches.empty), null);
    assert.equal(SaveNamespaceFrom(fixture.searches.bad), null);
    assert.equal(SaveNamespaceFrom(fixture.searches.slash), null);
});

test(fixture.names.apart, () =>
{
    const backing = createMemoryStorage();
    backing.setItem(fixture.runKey, fixture.stockValue);
    const project = CreateNamespacedStorage(backing, fixture.namespaceId);
    const other = CreateNamespacedStorage(backing, fixture.otherId);
    assert.equal(project.getItem(fixture.runKey), null);
    project.setItem(fixture.runKey, fixture.projectValue);
    other.setItem(fixture.runKey, fixture.otherValue);
    assert.equal(backing.getItem(fixture.runKey), fixture.stockValue);
    assert.equal(project.getItem(fixture.runKey), fixture.projectValue);
    assert.equal(other.getItem(fixture.runKey), fixture.otherValue);
    assert.equal(project.length, 1);
    assert.equal(project.key(0), fixture.runKey);
    project.removeItem(fixture.runKey);
    assert.equal(project.getItem(fixture.runKey), null);
    assert.equal(other.getItem(fixture.runKey), fixture.otherValue);
});

test(fixture.names.backed, () =>
{
    const backing = createMemoryStorage();
    const project = CreateNamespacedStorage(backing, fixture.namespaceId);
    assert.equal(IsStorageBackedBy(project, backing), true);
    assert.equal(IsStorageBackedBy(backing, backing), true);
    assert.equal(IsStorageBackedBy(project, createMemoryStorage()), false);
});

test(fixture.names.search, () =>
{
    const backing = createMemoryStorage();
    assert.equal(StorageForSearch(backing, fixture.searches.none), backing);
    const project = StorageForSearch(backing, fixture.searches.named);
    assert.notEqual(project, backing);
    assert.equal(IsStorageBackedBy(project, backing), true);
});

test(fixture.names.registry, () =>
{
    assert.equal(overlayRegistry.words.saveNamespaceParam, SaveNamespaceParam);
});
