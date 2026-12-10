// How the Studio reads the save server's answer when the rebuild after a write fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-save-reply.json' with { type: 'json' };
import { RebuildReply } from '../tools/attribute-migrate.mjs';
import {
    RebuildErrorMessage,
    SavedButNotRebuilt,
} from '../tools/score-studio/studio/attributeSaveReply.js';
import { SystemsText } from '../tools/score-studio/studio/kit/systemsText.js';

test(fixture.names.message, () =>
{
    const [firstError] = fixture.failedRebuild.errors;
    assert.equal(RebuildErrorMessage(fixture.failedRebuild), firstError.message);
    assert.equal(RebuildErrorMessage(fixture.cleanReply), null);
    assert.equal(RebuildErrorMessage(undefined), null);
});

test(fixture.names.saved, () =>
{
    assert.equal(SavedButNotRebuilt(true, fixture.failedRebuild), true);
    assert.equal(SavedButNotRebuilt(true, fixture.cleanReply), false);
});

test(fixture.names.notSaved, () =>
{
    assert.equal(SavedButNotRebuilt(true, fixture.refused), false);
    assert.equal(SavedButNotRebuilt(false, fixture.failedRebuild), false);
});

test(fixture.names.reply, () =>
{
    const { ok, error, ...rest } = fixture.failedRebuild;
    const reply = RebuildReply(rest);
    assert.equal(reply.ok, false);
    assert.equal(reply.backupId, fixture.failedRebuild.backupId);
    assert.ok(error);
});

test(fixture.names.text, () =>
{
    assert.notEqual(SystemsText(fixture.text), fixture.text);
});
