// The Card preview's Before side renders under the saved texts and then restores the draft ones.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import cases from './fixtures/card-preview-snapshot.json' with { type: 'json' };
import sync from '../tools/score-studio/studio/cardTextBoxSync.json' with { type: 'json' };
import {
    DraftTexts,
    FollowContentTexts,
    RunUnderTexts,
    SavedTexts,
} from '../tools/score-studio/studio/workspace/cardPreview/configSnapshotTexts.js';

const { titles, path } = cases;
const target = new EventTarget();
FollowContentTexts(target);
const detail = { files: [{ path, baseline: cases.savedText, text: cases.draftText }] };
target.dispatchEvent(new CustomEvent(sync.syncEvent, { detail }));

test(titles.saved, () =>
{
    assert.equal(SavedTexts()[path], cases.savedText);
    assert.equal(DraftTexts()[path], cases.draftText);
});

test(titles.swap, () =>
{
    const applied = [];
    const result = RunUnderTexts(SavedTexts(), () => cases.rendered, (texts) => applied.push(texts));
    assert.equal(result, cases.rendered);
    assert.deepEqual(applied, [SavedTexts(), DraftTexts()]);
});

test(titles.throws, () =>
{
    const applied = [];
    assert.throws(() => RunUnderTexts(SavedTexts(), () =>
    {
        throw new Error(cases.failure);
    }, (texts) => applied.push(texts)));
    assert.deepEqual(applied.at(-1), DraftTexts());
});
