import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../tools/score-studio/studio/playDebug/playDebugInspect.json' with {
    type: 'json',
};
import {
    FileOf,
    InspectMenuModel,
    ReferencesTo,
    StudioKindOf,
    WhyNot,
} from '../tools/score-studio/studio/playDebug/playDebugInspectModel.js';

const RECORD_KIND = 'card';
const NO_RECORD_KIND = 'hud';

function recordHit(id = 'recordOne')
{
    return {
        kind: RECORD_KIND,
        id,
        instance: 'instanceOne',
    };
}

function fileOf(ref, kind = RECORD_KIND)
{
    return {
        kind,
        ref,
        path: `${kind}/${ref}.json`,
    };
}

function whyOf(menu, id)
{
    return menu.find((entry) => entry.id === id).why;
}

test('a kind with a Studio record maps to it, and one without maps to none', () =>
{
    assert.equal(StudioKindOf(recordHit()), config.kinds[RECORD_KIND].studioKind);
    assert.equal(StudioKindOf({ kind: NO_RECORD_KIND }), null);
    assert.equal(StudioKindOf({ kind: 'unheardOf' }), null);
    assert.equal(StudioKindOf(null), null);
});

test('the record is found by kind and id, never by instance', () =>
{
    const files = [fileOf('recordTwo'), fileOf('recordOne'), fileOf('recordOne', 'deck')];
    assert.equal(FileOf(recordHit(), files), files[1]);
    assert.equal(FileOf(recordHit('missing'), files), null);
    assert.equal(FileOf({ kind: NO_RECORD_KIND, id: 'recordOne' }, files), null);
});

test('the menu follows the config and says why an entry cannot run', () =>
{
    const files = [fileOf('recordOne')];
    const menu = InspectMenuModel(recordHit(), files);
    assert.deepEqual(
        menu.map((entry) => entry.id ?? config.separator),
        config.menu,
    );
    assert.equal(whyOf(menu, 'openInspector'), null);
    assert.equal(whyOf(menu, 'openCode'), null);
    const missing = InspectMenuModel(recordHit('missing'), files);
    assert.equal(whyOf(missing, 'openCode'), WhyNot.notFound);
    const none = InspectMenuModel({ kind: NO_RECORD_KIND, id: 'part' }, files);
    assert.equal(whyOf(none, 'openInspector'), WhyNot.noRecord);
    assert.equal(whyOf(none, 'findReferences'), null);
    assert.equal(whyOf(none, 'copyLabel'), null);
    const noId = InspectMenuModel({ kind: NO_RECORD_KIND }, files);
    assert.equal(whyOf(noId, 'findReferences'), WhyNot.noId);
});

test('references are the other records whose JSON names the id', () =>
{
    const files = [
        fileOf('recordOne'),
        fileOf('listOne', 'deck'),
        fileOf('listTwo', 'deck'),
        fileOf('saved', 'save'),
    ];
    const texts = {
        'card/recordOne.json': '{"id": "recordOne"}',
        'deck/listOne.json': '{"cardIds": ["recordOne"]}',
        'deck/listTwo.json': '{"cardIds": ["recordOneMore"]}',
        'save/saved.json': '{"cards": ["recordOne"]}',
    };
    const found = ReferencesTo(recordHit(), files, (file) => texts[file.path]);
    assert.deepEqual(found.rows.map((file) => file.path), ['deck/listOne.json']);
    assert.equal(found.total, 1);
});

test('references are capped at maxRows but still counted', () =>
{
    const files = Array.from(
        { length: config.references.maxRows + 3 },
        (unused, index) => fileOf(`list${index}`, 'deck'),
    );
    const found = ReferencesTo(recordHit(), files, () => '"recordOne"');
    assert.equal(found.rows.length, config.references.maxRows);
    assert.equal(found.total, files.length);
});
