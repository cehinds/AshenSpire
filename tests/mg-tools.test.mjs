// tests/mg-tools.test.mjs — the MG slice queue: seeding from the epic, reading and writing.
// Every value is data in tests/fixtures/mg-tools.json and tools/mg/mgConfig.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../tools/mg/mgConfig.json' with { type: 'json' };
import epic from '../docs/architecture/epic-mg.json' with { type: 'json' };
import fixture from './fixtures/mg-tools.json' with { type: 'json' };
import { ReadQueue, SeedQueue, WriteQueue } from '../tools/mg/mgQueue.js';
import { DescribeSlice, PickNextSlice } from '../tools/mg/mgNext.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTools,
);

function queueAtSession(queue, session)
{
    return {
        ...queue,
        session,
    };
}

function withSliceStatus(
    queue,
    sliceId,
    status,
)
{
    return {
        ...queue,
        slices: queue.slices.map((slice) =>
        {
            return slice.id === sliceId
                ? {
                    ...slice,
                    status,
                }
                : slice;
        }),
    };
}

function syntheticQueue(createdSession)
{
    const queue = SeedQueue(fixture.syntheticEpic, null);
    return {
        session: fixture.syntheticSession,
        slices: queue.slices.map((slice) =>
        {
            return slice.id === fixture.cleanupSlice
                ? {
                    ...slice,
                    kind: config.kind.cleanup,
                    createdSession,
                }
                : slice;
        }),
    };
}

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

test(fixture.name.maintenance, () =>
{
    const seeded = SeedQueue(epic, null);

    fixture.maintenanceSessions.forEach((session) =>
    {
        const slice = PickNextSlice(queueAtSession(seeded, session), epic);

        assert.equal(slice.kind, config.kind.maintenance);
        assert.equal(slice.story, null);
    });
    assert.notEqual(
        PickNextSlice(queueAtSession(seeded, fixture.plainSession), epic).kind,
        config.kind.maintenance,
    );
});

test(fixture.name.doingWins, () =>
{
    const queue = withSliceStatus(
        SeedQueue(epic, null),
        fixture.doingSlice,
        config.status.doing,
    );

    assert.equal(PickNextSlice(queue, epic).id, fixture.doingSlice);
});

test(fixture.name.criticalFirst, () =>
{
    const slice = PickNextSlice(SeedQueue(epic, null), epic);

    assert.equal(slice.id, fixture.firstCriticalSlice);
});

test(fixture.name.startedFirst, () =>
{
    const queue = withSliceStatus(
        SeedQueue(epic, null),
        fixture.startedSlice,
        config.status.done,
    );

    assert.equal(PickNextSlice(queue, epic).id, fixture.afterStartedSlice);
});

test(fixture.name.smallest, () =>
{
    const queue = SeedQueue(fixture.syntheticEpic, null);

    assert.equal(PickNextSlice(queue, fixture.syntheticEpic).id, fixture.smallestSlice);
});

test(fixture.name.oldCleanup, () =>
{
    const queue = syntheticQueue(fixture.oldCleanupCreated);

    assert.equal(PickNextSlice(queue, fixture.syntheticEpic).id, fixture.cleanupSlice);
});

test(fixture.name.youngCleanup, () =>
{
    const queue = syntheticQueue(fixture.youngCleanupCreated);

    assert.equal(PickNextSlice(queue, fixture.syntheticEpic).id, fixture.smallestSlice);
});

test(fixture.name.describe, () =>
{
    const slice = SeedQueue(epic, null).slices.find((candidate) =>
    {
        return candidate.id === fixture.describedSlice;
    });
    const lines = DescribeSlice(
        slice,
        epic,
        ROOT,
    );

    assert.ok(lines.length <= config.nextMaxLines);
    assert.ok(lines.some((line) =>
    {
        return line.includes(fixture.describedPath);
    }));
    assert.ok(lines.some((line) =>
    {
        return line.includes(fixture.describedCommand);
    }));
    assert.ok(lines.some((line) =>
    {
        return line.includes(fixture.describedNewFile);
    }));
});

test(fixture.name.pickPure, () =>
{
    const queue = withSliceStatus(
        SeedQueue(epic, null),
        fixture.startedSlice,
        config.status.done,
    );
    const queueBefore = structuredClone(queue);
    const epicBefore = structuredClone(epic);

    PickNextSlice(queue, epic);

    assert.deepEqual(queue, queueBefore);
    assert.deepEqual(epic, epicBefore);
});

test(fixture.name.extraKept, () =>
{
    const seeded = SeedQueue(fixture.syntheticEpic, null);
    const queue = {
        session: fixture.syntheticSession,
        slices: [
            ...seeded.slices,
            fixture.extraCleanupSlice,
        ],
    };

    const reseeded = SeedQueue(fixture.syntheticEpic, queue);

    assert.deepEqual(reseeded.slices.at(-1), fixture.extraCleanupSlice);
    assert.equal(PickNextSlice(queue, fixture.syntheticEpic).id, fixture.extraCleanupSlice.id);
});
