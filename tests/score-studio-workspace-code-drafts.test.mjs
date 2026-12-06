// An edit not applied yet (a Peek's draft) survives every tab swap: its file opens pinned, and a
// preview that has edits is never replaced.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ActivateTab,
    DraftOf,
    IsPreview,
    OpenTab,
    OpenTabs,
    ResetCodeState,
    SetDraft,
} from '../tools/score-studio/studio/workspace/code/codeState.js';

const PREVIEW = { preview: true };
const FIRST = { path: 'fixture/first.json' };
const PINNED = { path: 'fixture/pinned.json' };
const SECOND = { path: 'fixture/second.json' };
const DRAFT_TEXT = '{"edited": true}';

test('a draft made before its file opened keeps it through later previews', () =>
{
    ResetCodeState();
    OpenTab(PINNED);
    SetDraft(FIRST.path, DRAFT_TEXT);
    OpenTab(FIRST, PREVIEW);
    assert.equal(IsPreview(FIRST.path), false);
    ActivateTab(PINNED.path);
    OpenTab(SECOND, PREVIEW);
    assert.equal(DraftOf(FIRST.path), DRAFT_TEXT);
    assert.ok(OpenTabs().some(tab => tab.path === FIRST.path));
    assert.equal(IsPreview(SECOND.path), true);
});

test('a preview is never replaced while it has edits', () =>
{
    ResetCodeState();
    OpenTab(FIRST, PREVIEW);
    SetDraft(FIRST.path, DRAFT_TEXT);
    OpenTab(SECOND, PREVIEW);
    assert.equal(DraftOf(FIRST.path), DRAFT_TEXT);
    assert.deepEqual(OpenTabs().map(tab => tab.path), [FIRST.path, SECOND.path]);
});
