// The code index feeds Follow selection's related code: a selected card gives the source files
// that run it, once each, as read-only files for the Code view's tabs.
import test from 'node:test';
import assert from 'node:assert/strict';

const STORE = new Map();
globalThis.localStorage = {
    getItem: key => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: key => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
const ROOT = '../tools/score-studio/studio/';
await import(`${ROOT}cardEdit.js`);
const { state } = await import(`${ROOT}studioState.js`);
const { RelatedCodeFiles } = await import(`${ROOT}workspace/code/codeRelated.js`);
const { InstallRelatedCode } = await import(`${ROOT}workspace/nav/relatedCode.js`);
const { RelatedCodeLocations } = await import(`${ROOT}workspace/nav/navActions.js`);
const { KeepSourceText } = await import(`${ROOT}workspace/nav/sourceFiles.js`);

const FIXTURE_CARD = {
    id: 'fixture.card',
    name: 'Fixture',
    effects: [{ op: 'damage' }],
};
const SOURCE_TEXT = 'line one\nline two\n';

test('a card with an effect op relates to the files that handle it', () =>
{
    state.cards = [FIXTURE_CARD];
    const places = RelatedCodeLocations('card', FIXTURE_CARD.id);
    assert.ok(places.some(place => place.role === 'handler'));
    const remove = InstallRelatedCode();
    places.forEach(place => KeepSourceText(place.file, SOURCE_TEXT));
    const files = RelatedCodeFiles({
        kind: 'card',
        ref: FIXTURE_CARD.id,
    });
    assert.ok(files.length > 0);
    assert.equal(new Set(files.map(file => file.path)).size, files.length);
    assert.ok(files.every(file => file.kind === 'source'));
    remove();
    assert.deepEqual(RelatedCodeFiles({ kind: 'card', ref: FIXTURE_CARD.id }), []);
});

test('an unknown record relates to nothing', () =>
{
    assert.deepEqual(RelatedCodeLocations('card', 'fixture.missing'), []);
});
