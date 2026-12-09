// tests/mg-tools.test.mjs — the MG slice queue: seeding from the epic, reading and writing.
// Every value is data in tests/fixtures/mg-tools.json and tools/mg/mgConfig.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import config from '../tools/mg/mgConfig.json' with { type: 'json' };
import epic from '../docs/architecture/epic-mg.json' with { type: 'json' };
import fixture from './fixtures/mg-tools.json' with { type: 'json' };
import { ReadQueue, SeedQueue, WriteQueue } from '../tools/mg/mgQueue.js';

function slicesOfStory(queue, storyId)
{
    return queue.slices.filter((slice) =>
    {
        return slice.story === storyId;
    });
}

function everySliceHasStatus(slices, status)
{
    return slices.length > 0 && slices.every((slice) =>
    {
        return slice.status === status;
    });
}

function markStoryDone(queue, storyId)
{
    const slices = queue.slices.map((slice) =>
    {
        if (slice.story !== storyId)
        {
            return slice;
        }
        return {
            ...slice,
            status: config.status.done,
            commit: fixture.doneCommit,
            evidence: fixture.doneEvidence,
        };
    });
    return {
        session: fixture.previousSession,
        slices,
    };
}

function withTempRoot(action)
{
    const root = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    try
    {
        action(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

test(fixture.name.onePerTask, () =>
{
    const queue = SeedQueue(epic, null);
    const taskIds = epic.stories.flatMap((story) =>
    {
        return story.tasks.map((task) =>
        {
            return task.id;
        });
    });

    assert.deepEqual(
        queue.slices.map((slice) =>
        {
            return slice.id;
        }),
        taskIds,
    );
    assert.equal(queue.session, config.defaultSession);
    assert.ok(queue.slices.every((slice) =>
    {
        return slice.kind === config.kind.task && slice.commit === null && slice.evidence === null;
    }));
});

test(fixture.name.dependencies, () =>
{
    const queue = SeedQueue(epic, null);

    assert.ok(everySliceHasStatus(
        slicesOfStory(queue, fixture.readyStory),
        config.status.ready,
    ));
    assert.ok(everySliceHasStatus(
        slicesOfStory(queue, fixture.blockedStory),
        config.status.blocked,
    ));
});

test(fixture.name.unblocks, () =>
{
    const previous = markStoryDone(SeedQueue(epic, null), fixture.readyStory);
    const queue = SeedQueue(epic, previous);
    const doneSlices = slicesOfStory(queue, fixture.readyStory);

    assert.ok(everySliceHasStatus(doneSlices, config.status.done));
    assert.ok(doneSlices.every((slice) =>
    {
        return slice.commit === fixture.doneCommit && slice.evidence === fixture.doneEvidence;
    }));
    assert.ok(everySliceHasStatus(
        slicesOfStory(queue, fixture.blockedStory),
        config.status.ready,
    ));
    assert.equal(queue.session, fixture.previousSession);
});

test(fixture.name.pure, () =>
{
    const previous = markStoryDone(SeedQueue(epic, null), fixture.readyStory);
    const epicBefore = structuredClone(epic);
    const previousBefore = structuredClone(previous);

    SeedQueue(epic, previous);

    assert.deepEqual(epic, epicBefore);
    assert.deepEqual(previous, previousBefore);
});

test(fixture.name.roundTrip, () =>
{
    withTempRoot((root) =>
    {
        WriteQueue(fixture.sampleQueue, root);
        const text = readFileSync(resolve(root, config.queuePath), config.encoding);
        const expectedText = JSON.stringify(
            fixture.sampleQueue,
            null,
            config.jsonIndent,
        ) + config.lineBreak;

        assert.equal(text, expectedText);
        assert.deepEqual(ReadQueue(root), fixture.sampleQueue);
    });
});

test(fixture.name.missing, () =>
{
    withTempRoot((root) =>
    {
        assert.equal(ReadQueue(root), null);
    });
});
