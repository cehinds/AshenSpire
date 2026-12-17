// A folder lists the files drafted in the workspace beside the ones the game has.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-drafted-folder.json' with { type: 'json' };
import {
    DraftedNamesIn,
    WithDraftedNames,
} from '../tools/score-studio/contentEditor/draftedFolder.js';

const drafts = { Paths: () => fixture.draftedPaths };

test(fixture.titles.names, () =>
{
    assert.deepEqual(DraftedNamesIn(drafts, fixture.folder), fixture.drafted);
});

test(fixture.titles.once, () =>
{
    const names = WithDraftedNames(
        fixture.listed,
        drafts,
        fixture.folder,
    );
    assert.deepEqual(names, fixture.merged);
});
