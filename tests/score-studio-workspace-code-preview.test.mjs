// The Code view's preview tab: following opens one tab in italics that the next follow replaces,
// and an edit or a pin keeps it (like Visual Studio's preview tab). Made-up files only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ActivePath,
    CloseTab,
    IsPreview,
    OpenTab,
    OpenTabs,
    PinTab,
    PreviewPath,
    ResetCodeState,
    SetDraft,
} from '../tools/score-studio/studio/workspace/code/codeState.js';

const file = (name) => (
    {
        path: `sample/${name}.json`,
        name: `${name}.json`,
    }
);

test('a preview replaces the previous preview tab', () =>
{
    ResetCodeState();
    OpenTab(file('one'), { preview: true });
    OpenTab(file('two'), { preview: true });
    assert.deepEqual(OpenTabs().map((tab) => tab.name), ['two.json']);
    assert.equal(PreviewPath(), 'sample/two.json');
    assert.equal(ActivePath(), 'sample/two.json');
});

test('a pinned tab stays and the next preview opens beside it', () =>
{
    ResetCodeState();
    OpenTab(file('one'));
    OpenTab(file('two'), { preview: true });
    OpenTab(file('three'), { preview: true });
    assert.deepEqual(OpenTabs().map((tab) => tab.name), ['one.json', 'three.json']);
});

test('pinning the preview keeps it and frees the preview slot', () =>
{
    ResetCodeState();
    OpenTab(file('one'), { preview: true });
    PinTab('sample/one.json');
    OpenTab(file('two'), { preview: true });
    assert.deepEqual(OpenTabs().map((tab) => tab.name), ['one.json', 'two.json']);
    assert.equal(IsPreview('sample/one.json'), false);
    assert.equal(IsPreview('sample/two.json'), true);
});

test('editing the preview pins it', () =>
{
    ResetCodeState();
    OpenTab(file('one'), { preview: true });
    SetDraft('sample/one.json', '{}');
    assert.equal(PreviewPath(), null);
    OpenTab(file('two'), { preview: true });
    assert.equal(OpenTabs().length, 2);
});

test('opening an open file as a preview does not turn it into the preview', () =>
{
    ResetCodeState();
    OpenTab(file('one'));
    OpenTab(file('one'), { preview: true });
    assert.equal(PreviewPath(), null);
    assert.equal(OpenTabs().length, 1);
});

test('closing the preview clears it', () =>
{
    ResetCodeState();
    OpenTab(file('one'), { preview: true });
    CloseTab('sample/one.json');
    assert.equal(PreviewPath(), null);
});
