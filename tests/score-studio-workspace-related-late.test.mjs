// A related file that loads late opens in the background and only for the selection that asked
// for it: it never takes the editor, and a stale load is dropped.
import test from 'node:test';
import assert from 'node:assert/strict';

const STORE = new Map();
globalThis.localStorage ??= {
    getItem: key => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: key => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
const ROOT = '../tools/score-studio/studio/';
await import(`${ROOT}cardEdit.js`);
const { state } = await import(`${ROOT}studioState.js`);
const { RelatedCodeFiles } = await import(`${ROOT}workspace/code/codeRelated.js`);
const { FollowModes, SetFollowMode } = await import(`${ROOT}workspace/code/codeFollowMode.js`);
const {
    ActivePath,
    OpenTab,
    OpenTabs,
    ResetCodeState,
} = await import(`${ROOT}workspace/code/codeState.js`);
const { InstallRelatedCode } = await import(`${ROOT}workspace/nav/relatedCode.js`);

const FIRST = {
    id: 'fixture.first',
    name: 'First',
    effects: [{ op: 'damage' }],
};
const SECOND = {
    id: 'fixture.second',
    name: 'Second',
    effects: [{ op: 'block' }],
};
const JSON_FILE = { path: 'fixture/shown.json' };
const gates = [];

globalThis.fetch = () => new Promise((resolve) =>
{
    gates.push(() => resolve({
        ok: true,
        text: async () => 'one\ntwo\n',
    }));
});

async function settle()
{
    await new Promise(resolve => setTimeout(resolve, 20));
}

test('a late load opens in the background; a load for an older selection is dropped', async () =>
{
    state.cards = [FIRST, SECOND];
    ResetCodeState();
    SetFollowMode(FollowModes.related);
    InstallRelatedCode();
    OpenTab(JSON_FILE);
    RelatedCodeFiles({ kind: 'card', ref: FIRST.id });
    const firstLoads = gates.splice(0);
    assert.ok(firstLoads.length > 0);
    RelatedCodeFiles({ kind: 'card', ref: SECOND.id });
    firstLoads.forEach(release => release());
    await settle();
    assert.equal(OpenTabs().length, 1);
    gates.splice(0).forEach(release => release());
    await settle();
    assert.ok(OpenTabs().length > 1);
    assert.equal(ActivePath(), JSON_FILE.path);
});
