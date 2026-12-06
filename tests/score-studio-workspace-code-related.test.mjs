// The hook part B of Code navigation uses: related code providers, and the kind file fields the
// follow reads. Fixture kinds only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    RegisterRelatedCodeProvider,
    RelatedCodeFiles,
} from '../tools/score-studio/studio/workspace/code/codeRelated.js';
import { KindOfGallery } from '../tools/score-studio/studio/workspace/kinds/kindCode.js';

const RECORD = {
    kind: 'sample',
    ref: 'one',
};

test('with no provider there is no related code', () =>
{
    assert.deepEqual(RelatedCodeFiles(RECORD), []);
});

test('providers add files once each, and a remover takes a provider away', () =>
{
    const file = (name) => ({ path: `src/${name}.js` });
    const removeFirst = RegisterRelatedCodeProvider(() => [file('a'), file('b')]);
    const removeSecond = RegisterRelatedCodeProvider((record) => [file('b'), file(record.ref)]);
    assert.deepEqual(RelatedCodeFiles(RECORD).map((found) => found.path), [
        'src/a.js',
        'src/b.js',
        'src/one.js',
    ]);
    removeFirst();
    assert.deepEqual(RelatedCodeFiles(RECORD).map((found) => found.path), [
        'src/b.js',
        'src/one.js',
    ]);
    removeSecond();
    assert.deepEqual(RelatedCodeFiles(RECORD), []);
});

test('a provider that answers nothing is skipped', () =>
{
    const remove = RegisterRelatedCodeProvider(() => undefined);
    assert.deepEqual(RelatedCodeFiles(RECORD), []);
    remove();
});

test('the kind a gallery lists comes from the kind tiles', () =>
{
    const kinds = [
        { id: 'first', tile: { gallery: 'firsts' } },
        { id: 'second', tile: { gallery: null } },
    ];
    assert.equal(KindOfGallery('firsts', kinds).id, 'first');
    assert.equal(KindOfGallery('missing', kinds), undefined);
});

test('every kind file says where its record sits and how its selection is held', async () =>
{
    const { Kinds } = await import(
        '../tools/score-studio/studio/workspace/kinds/kindRegistry.js'
    );
    for (const kind of Kinds())
    {
        assert.ok(Array.isArray(kind.code?.recordPath), `${kind.id} has no code.recordPath`);
        const field = kind.code.selectionState;
        assert.ok(field === undefined || typeof field === 'string', `${kind.id} selectionState`);
    }
});
