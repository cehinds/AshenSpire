// StorageKeys and StorageKey read every localStorage key by name from config/storage.json and
// throw on an unknown name.
import test from 'node:test';
import assert from 'node:assert/strict';
import storageConfig from '../tools/score-studio/studio/config/storage.json' with { type: 'json' };
import {
    StorageKey,
    StorageKeys,
} from '../tools/score-studio/studio/kit/storage.js';
import { WorkingContextKey } from '../tools/score-studio/workingContext.js';
import { GALLERY_ZOOM_KEYS } from '../tools/score-studio/galleryZoom.js';
import { CARD_EDITOR_DOCK_KEY } from '../tools/score-studio/cardEditorDock.js';

const fixture = {
    noteKey: '$note',
    unknownKey: 'noSuchStorageKey',
};

test('StorageKeys and StorageKey expose every key named in config/storage.json', () =>
{
    const names = Object.keys(storageConfig.keys).filter(key => key !== fixture.noteKey);
    assert.ok(names.length >= 10, 'config/storage.json lists the Studio storage keys');
    for (const name of names)
    {
        const expected = storageConfig.prefix + storageConfig.keys[name];
        assert.equal(StorageKeys[name], expected);
        assert.equal(StorageKey(name), expected);
    }
});

test('StorageKeys and StorageKey throw on an unknown key name', () =>
{
    assert.throws(() => StorageKeys[fixture.unknownKey], /noSuchStorageKey/);
    assert.throws(() => StorageKey(fixture.unknownKey), /noSuchStorageKey/);
});

test('Studio modules read their exported storage keys from config/storage.json', () =>
{
    assert.equal(WorkingContextKey, StorageKeys.workingContext);
    assert.equal(CARD_EDITOR_DOCK_KEY, StorageKeys.editorDocked);
    assert.equal(GALLERY_ZOOM_KEYS.cards, StorageKeys.galleryZoomCards);
    assert.equal(GALLERY_ZOOM_KEYS.items, StorageKeys.galleryZoomItems);
});
