// StorageKeys and StorageKey read every localStorage key by name from config/storage.json.
// Unknown names, note fields and prototype properties throw instead of returning undefined.
import test from 'node:test';
import assert from 'node:assert/strict';
import storageConfig from '../tools/score-studio/studio/config/storage.json' with { type: 'json' };
import inspectorConfig from '../tools/score-studio/studio/cardInspectorEdits.json' with {
    type: 'json',
};
import {
    StorageKey,
    StorageKeys,
} from '../tools/score-studio/studio/kit/storage.js';
import { WorkingContextKey } from '../tools/score-studio/workingContext.js';
import { GALLERY_ZOOM_KEYS } from '../tools/score-studio/galleryZoom.js';
import { CARD_EDITOR_DOCK_KEY } from '../tools/score-studio/cardEditorDock.js';

const fixture = {
    notePrefix: '$note',
    unknownKey: 'noSuchStorageKey',
    prototypeKey: 'constructor',
    minKeyCount: 10,
};

test('StorageKeys and StorageKey expose every key named in config/storage.json', () =>
{
    const names = Object.keys(storageConfig.keys)
        .filter(key => !key.startsWith(fixture.notePrefix));
    assert.ok(names.length >= fixture.minKeyCount, 'config/storage.json lists the Studio keys');
    assert.deepEqual(Object.keys(StorageKeys), names);
    assert.equal(Object.isFrozen(StorageKeys), true);
    for (const name of names)
    {
        const expected = storageConfig.prefix + storageConfig.keys[name];
        assert.equal(StorageKeys[name], expected);
        assert.equal(StorageKey(name), expected);
    }
});

test('StorageKeys and StorageKey reject unknown names, note keys and prototype names', () =>
{
    const unknownPattern = new RegExp(fixture.unknownKey);
    assert.throws(() => StorageKeys[fixture.unknownKey], unknownPattern);
    assert.throws(() => StorageKey(fixture.unknownKey), unknownPattern);
    assert.equal(fixture.notePrefix in StorageKeys, false);
    assert.throws(() => StorageKeys[fixture.notePrefix], /\$note/);
    assert.throws(() => StorageKey(fixture.notePrefix), /\$note/);
    assert.throws(() => StorageKeys[fixture.prototypeKey], /constructor/);
    assert.throws(() => StorageKey(fixture.prototypeKey), /constructor/);
    assert.throws(() => StorageKey(Symbol(fixture.unknownKey)), /Symbol/);
    assert.doesNotThrow(() => StorageKeys[Symbol.toStringTag]);
});

test('Studio modules read their exported storage keys from config/storage.json', () =>
{
    assert.equal(WorkingContextKey, StorageKeys.workingContext);
    assert.equal(CARD_EDITOR_DOCK_KEY, StorageKeys.editorDocked);
    assert.equal(GALLERY_ZOOM_KEYS.cards, StorageKeys.galleryZoomCards);
    assert.equal(GALLERY_ZOOM_KEYS.items, StorageKeys.galleryZoomItems);
    assert.equal(
        StorageKey(inspectorConfig.inspectorWidth.storageName),
        StorageKeys.inspectorWidth,
    );
});
