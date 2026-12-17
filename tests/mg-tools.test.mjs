// tests/mg-tools.test.mjs — the MG slice queue and its next and done tools.
// Every value is data in tests/fixtures/mg-tools.json and tools/mg/mgConfig.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    realpathSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../tools/mg/mgConfig.json' with { type: 'json' };
import epic from '../docs/architecture/epic-mg.json' with { type: 'json' };
import fixture from './fixtures/mg-tools.json' with { type: 'json' };
import { FillMessage, ReadQueue, SeedQueue, WriteQueue } from '../tools/mg/mgQueue.js';
import { DescribeSlice, PickNextSlice } from '../tools/mg/mgNext.js';
import { ApplyCleanup, FormatListing, ListCleanup } from '../tools/mg/mgClean.js';
import { CheckHandoff, CheckRatchetCommands, MarkDone, ParseDoneArgs } from '../tools/mg/mgDone.js';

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

function sliceStatus(queue, sliceId)
{
    return queue.slices.find((slice) =>
    {
        return slice.id === sliceId;
    }).status;
}

test(fixture.name.sliceWaits, () =>
{
    const seeded = SeedQueue(fixture.syntheticEpic, null);
    const queue = {
        session: fixture.syntheticSession,
        slices: [
            ...seeded.slices,
            fixture.waitingSlice,
            fixture.heldSlice,
        ],
    };
    const waiting = SeedQueue(fixture.syntheticEpic, queue);
    const storyDone = SeedQueue(
        fixture.syntheticEpic,
        markStoryDone(waiting, fixture.waitedStory),
    );

    assert.equal(sliceStatus(waiting, fixture.waitingSlice.id), config.status.blocked);
    assert.equal(sliceStatus(storyDone, fixture.waitingSlice.id), config.status.ready);
    assert.equal(sliceStatus(storyDone, fixture.heldSlice.id), config.status.blocked);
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

function storySliceIds(storyId)
{
    return slicesOfStory(SeedQueue(epic, null), storyId).map((slice) =>
    {
        return slice.id;
    });
}

function sliceById(queue, sliceId)
{
    return queue.slices.find((slice) =>
    {
        return slice.id === sliceId;
    });
}

function seededAtPreviousSession()
{
    return queueAtSession(SeedQueue(epic, null), fixture.previousSession);
}

function runGit(root, args)
{
    execFileSync(
        config.gitCommand,
        args,
        {
            cwd: root,
            stdio: config.gitStdio,
        },
    );
}

function writeHandoff(root, text)
{
    const handoffFile = resolve(root, config.handoffPath);
    mkdirSync(dirname(handoffFile), { recursive: true });
    writeFileSync(
        handoffFile,
        text,
        config.encoding,
    );
}

function withHandoffRepo(action)
{
    withTempRoot((root) =>
    {
        runGit(root, fixture.git.init);
        writeHandoff(root, fixture.handoffOriginal);
        runGit(root, [...fixture.git.identity, ...fixture.git.add]);
        runGit(root, [...fixture.git.identity, ...fixture.git.commit]);
        action(root);
    });
}

test(fixture.name.doneMarks, () =>
{
    const [sliceId] = storySliceIds(fixture.readyStory);
    const done = MarkDone(
        seededAtPreviousSession(),
        epic,
        [sliceId],
        fixture.doneDetails,
    );
    const slice = sliceById(done, sliceId);

    assert.equal(slice.status, config.status.done);
    assert.equal(slice.commit, fixture.doneDetails.commit);
    assert.equal(slice.evidence, fixture.doneDetails.evidence);
    assert.equal(slice.doneSession, fixture.previousSession + 1);
});

test(fixture.name.doneSessionOnce, () =>
{
    const done = MarkDone(
        seededAtPreviousSession(),
        epic,
        storySliceIds(fixture.readyStory).slice(0, fixture.severalCount),
        fixture.doneDetails,
    );

    assert.equal(done.session, fixture.previousSession + 1);
});

test(fixture.name.doneSessionGiven, () =>
{
    const [sliceId] = storySliceIds(fixture.readyStory);
    const done = MarkDone(
        seededAtPreviousSession(),
        epic,
        [sliceId],
        {
            ...fixture.doneDetails,
            session: fixture.sessionGiven,
        },
    );

    assert.equal(done.session, fixture.sessionGiven);
    assert.equal(sliceById(done, sliceId).doneSession, fixture.sessionGiven);
});

test(fixture.name.doneUnblocks, () =>
{
    const done = MarkDone(
        seededAtPreviousSession(),
        epic,
        storySliceIds(fixture.readyStory),
        fixture.doneDetails,
    );

    assert.ok(everySliceHasStatus(
        slicesOfStory(done, fixture.blockedStory),
        config.status.ready,
    ));
});

test(fixture.name.doneUnknown, () =>
{
    assert.throws(
        () =>
        {
            MarkDone(
                seededAtPreviousSession(),
                epic,
                [fixture.unknownSlice],
                fixture.doneDetails,
            );
        },
        (error) =>
        {
            return error.message.includes(fixture.unknownSlice);
        },
    );
});

test(fixture.name.doneMaintenance, () =>
{
    const maintenanceId = FillMessage(config.maintenanceIdTemplate, {
        [config.token.session]: String(fixture.previousSession + 1),
    });
    const done = MarkDone(
        seededAtPreviousSession(),
        epic,
        [maintenanceId],
        fixture.doneDetails,
    );
    const slice = sliceById(done, maintenanceId);

    assert.equal(slice.kind, config.kind.maintenance);
    assert.equal(slice.status, config.status.done);
    assert.equal(slice.commit, fixture.doneDetails.commit);
    assert.equal(done.slices.at(-1).id, maintenanceId);
});

test(fixture.name.donePure, () =>
{
    const queue = seededAtPreviousSession();
    const queueBefore = structuredClone(queue);
    const epicBefore = structuredClone(epic);

    MarkDone(
        queue,
        epic,
        storySliceIds(fixture.readyStory),
        fixture.doneDetails,
    );

    assert.deepEqual(queue, queueBefore);
    assert.deepEqual(epic, epicBefore);
});

test(fixture.name.handoffUnchanged, () =>
{
    withHandoffRepo((root) =>
    {
        const check = CheckHandoff(root);

        assert.equal(check.ok, false);
        assert.ok(check.reason.includes(config.handoffPath));
    });
});

test(fixture.name.handoffRewritten, () =>
{
    withHandoffRepo((root) =>
    {
        writeHandoff(root, fixture.handoffRewritten);

        assert.equal(CheckHandoff(root).ok, true);
    });
});

test(fixture.name.handoffLong, () =>
{
    withHandoffRepo((root) =>
    {
        const longText = Array.from(
            { length: config.handoffMaxLines + 1 },
            () =>
            {
                return fixture.handoffLine;
            },
        ).join(config.lineBreak);
        writeHandoff(root, longText);

        assert.equal(CheckHandoff(root).ok, false);
    });
});

test(fixture.name.handoffMissing, () =>
{
    withTempRoot((root) =>
    {
        assert.equal(CheckHandoff(root).ok, false);
    });
});

test(fixture.name.ratchetForbidden, () =>
{
    assert.throws(() =>
    {
        CheckRatchetCommands([[...fixture.raiseBase, config.forbiddenRatchetFlag]]);
    });
});

test(fixture.name.ratchetConfigured, () =>
{
    assert.deepEqual(CheckRatchetCommands(config.ratchetCommands), config.ratchetCommands);
});

test(fixture.name.parseArgs, () =>
{
    const parsed = ParseDoneArgs(fixture.parse.argv);

    assert.deepEqual(parsed.sliceIds, fixture.parse.sliceIds);
    assert.deepEqual(parsed.details, fixture.parse.details);
    assert.equal(parsed.skipRatchets, fixture.parse.skipRatchets);
});

test(fixture.name.doneBadSession, () =>
{
    fixture.badSessions.forEach((badSession) =>
    {
        assert.throws(() =>
        {
            MarkDone(
                seededAtPreviousSession(),
                epic,
                storySliceIds(fixture.readyStory),
                {
                    ...fixture.doneDetails,
                    session: Number(badSession),
                },
            );
        }, (error) =>
        {
            return error.message.includes(String(Number(badSession)));
        });
    });
});

const cleanFixture = fixture.clean;

function gitOutput(folder, args)
{
    return execFileSync(
        config.gitCommand,
        args,
        {
            cwd: folder,
            encoding: config.encoding,
        },
    );
}

function writeRepoFile(
    root,
    relativePath,
    text,
)
{
    const filePath = resolve(root, relativePath);
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(
        filePath,
        text,
        config.encoding,
    );
}

function commitAll(folder)
{
    runGit(folder, [...fixture.git.identity, ...fixture.git.add]);
    runGit(folder, [...fixture.git.identity, ...fixture.git.commit]);
}

function addWorktree(root, branch)
{
    const worktreePath = root + cleanFixture.worktreeSuffix + branch;
    runGit(
        root,
        [
            ...cleanFixture.worktreeAddArgs,
            branch,
            worktreePath,
        ],
    );
    return worktreePath;
}

function removeTestWorktrees(root)
{
    [
        cleanFixture.mergedBranch,
        cleanFixture.dirtyBranch,
        cleanFixture.unmergedBranch,
        cleanFixture.protectedBranch,
        cleanFixture.untrackedBranch,
    ].forEach((branch) =>
    {
        rmSync(
            root + cleanFixture.worktreeSuffix + branch,
            {
                recursive: true,
                force: true,
            },
        );
    });
}

function withCleanRepo(action)
{
    withTempRoot((root) =>
    {
        runGit(root, cleanFixture.initArgs);
        writeRepoFile(
            root,
            cleanFixture.gitignore,
            cleanFixture.gitignoreText,
        );
        writeRepoFile(
            root,
            cleanFixture.seedFile,
            cleanFixture.seedText,
        );
        commitAll(root);
        try
        {
            action(root);
        }
        finally
        {
            removeTestWorktrees(root);
        }
    });
}

function cleanOptions(minWorktreeAgeHours)
{
    return {
        baseRef: cleanFixture.branch,
        minWorktreeAgeHours,
    };
}

function isSamePath(first, second)
{
    return realpathSync.native(first) === realpathSync.native(second);
}

function listsWorktree(listing, worktreePath)
{
    return listing.worktrees.some((item) =>
    {
        return isSamePath(item.path, worktreePath);
    });
}

function branchNames(root)
{
    return gitOutput(root, cleanFixture.branchListArgs);
}

test(fixture.name.cleanNeverDeletes, () =>
{
    withCleanRepo((root) =>
    {
        writeRepoFile(
            root,
            cleanFixture.untrackedFile,
            cleanFixture.untrackedText,
        );
        const listing = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));

        assert.ok(listing.unknownUntracked.includes(cleanFixture.untrackedFile));
        assert.ok(
            !listing.scratch.some((item) =>
            {
                return item.path === cleanFixture.untrackedFile;
            }),
        );
        ApplyCleanup(root, listing);
        assert.ok(existsSync(resolve(root, cleanFixture.untrackedFile)));
    });
});

test(fixture.name.cleanScratch, () =>
{
    withCleanRepo((root) =>
    {
        writeRepoFile(
            root,
            cleanFixture.scratchFile,
            cleanFixture.scratchText,
        );
        const listing = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));
        const result = ApplyCleanup(root, listing);

        assert.deepEqual(
            listing.scratch.map((item) =>
            {
                return item.path;
            }),
            [cleanFixture.scratchFile],
        );
        assert.deepEqual(result.removedFiles, [cleanFixture.scratchFile]);
        assert.ok(!existsSync(resolve(root, cleanFixture.scratchFile)));
    });
});

test(fixture.name.cleanScratchAge, () =>
{
    withCleanRepo((root) =>
    {
        writeRepoFile(
            root,
            cleanFixture.youngScratchFile,
            cleanFixture.scratchText,
        );
        const young = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));
        const old = ListCleanup(
            root,
            {
                ...cleanOptions(cleanFixture.noAgeHours),
                now: cleanFixture.farFutureMs,
            },
        );

        assert.equal(young.scratch.length, 0);
        assert.equal(old.scratch.length, 1);
    });
});

test(fixture.name.cleanWorktree, () =>
{
    withCleanRepo((root) =>
    {
        const worktreePath = addWorktree(root, cleanFixture.mergedBranch);
        const listing = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));

        assert.ok(listsWorktree(listing, worktreePath));
        const result = ApplyCleanup(root, listing);

        assert.deepEqual(result.deletedBranches, [cleanFixture.mergedBranch]);
        assert.equal(result.failures.length, 0);
        assert.ok(!existsSync(worktreePath));
        assert.ok(!branchNames(root).includes(cleanFixture.mergedBranch));
    });
});

test(fixture.name.cleanWorktreeYoung, () =>
{
    withCleanRepo((root) =>
    {
        const worktreePath = addWorktree(root, cleanFixture.mergedBranch);
        const listing = ListCleanup(root, cleanOptions(cleanFixture.hugeAgeHours));

        assert.ok(!listsWorktree(listing, worktreePath));
    });
});

test(fixture.name.cleanWorktreeDirty, () =>
{
    withCleanRepo((root) =>
    {
        const worktreePath = addWorktree(root, cleanFixture.dirtyBranch);
        writeRepoFile(
            worktreePath,
            cleanFixture.seedFile,
            cleanFixture.changedText,
        );
        const listing = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));

        assert.ok(!listsWorktree(listing, worktreePath));
    });
});

test(fixture.name.cleanWorktreeUnmerged, () =>
{
    withCleanRepo((root) =>
    {
        const worktreePath = addWorktree(root, cleanFixture.unmergedBranch);
        runGit(worktreePath, [...fixture.git.identity, ...cleanFixture.emptyCommitArgs]);
        const listing = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));

        assert.ok(!listsWorktree(listing, worktreePath));
    });
});

test(fixture.name.cleanListingGuard, () =>
{
    withCleanRepo((root) =>
    {
        writeRepoFile(
            root,
            cleanFixture.untrackedFile,
            cleanFixture.untrackedText,
        );
        const result = ApplyCleanup(
            root,
            {
                scratch: [
                    {
                        path: cleanFixture.untrackedFile,
                        glob: cleanFixture.untrackedFile,
                    },
                    {
                        path: cleanFixture.seedFile,
                        glob: cleanFixture.seedFile,
                    },
                ],
                worktrees: [],
            },
        );

        assert.equal(result.removedFiles.length, 0);
        assert.ok(existsSync(resolve(root, cleanFixture.untrackedFile)));
        assert.ok(existsSync(resolve(root, cleanFixture.seedFile)));
    });
});

test(fixture.name.cleanFormat, () =>
{
    const lines = FormatListing({
        scratch: [],
        worktrees: [],
        unknownUntracked: [cleanFixture.untrackedFile],
    });

    assert.ok(lines.some((line) =>
    {
        return line.includes(cleanFixture.flagLabel);
    }));
});

test(fixture.name.cleanWorktreeProtected, () =>
{
    withCleanRepo((root) =>
    {
        const worktreePath = addWorktree(root, cleanFixture.protectedBranch);

        const listing = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));

        assert.equal(listsWorktree(listing, worktreePath), false);
    });
});

test(fixture.name.startHereOrder, () =>
{
    const queue = markStoryDone(SeedQueue(epic, null), fixture.finishedStory);

    assert.equal(PickNextSlice(queue, epic).id, fixture.nextStartHereSlice);
});

function scratchPaths(listing)
{
    return listing.scratch.map((item) =>
    {
        return item.path;
    });
}

test(fixture.name.cleanAccentPath, () =>
{
    withCleanRepo((root) =>
    {
        writeRepoFile(
            root,
            cleanFixture.accentScratchFile,
            cleanFixture.scratchText,
        );
        const listing = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));
        const result = ApplyCleanup(root, listing);

        assert.deepEqual(scratchPaths(listing), [cleanFixture.accentScratchFile]);
        assert.deepEqual(result.removedFiles, [cleanFixture.accentScratchFile]);
    });
});

test(fixture.name.cleanDanglingLink, (context) =>
{
    withCleanRepo((root) =>
    {
        writeRepoFile(
            root,
            cleanFixture.scratchFile,
            cleanFixture.scratchText,
        );
        try
        {
            symlinkSync(cleanFixture.danglingTarget, resolve(root, cleanFixture.danglingLink));
        }
        catch (error)
        {
            context.skip(error.code);
            return;
        }
        const listing = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));

        assert.deepEqual(scratchPaths(listing), [cleanFixture.scratchFile]);
    });
});

test(fixture.name.cleanWorktreeUntracked, () =>
{
    withCleanRepo((root) =>
    {
        runGit(root, cleanFixture.hideUntrackedArgs);
        const worktreePath = addWorktree(root, cleanFixture.untrackedBranch);
        writeRepoFile(
            worktreePath,
            cleanFixture.worktreeUntrackedFile,
            cleanFixture.untrackedText,
        );
        const listing = ListCleanup(root, cleanOptions(cleanFixture.noAgeHours));
        ApplyCleanup(root, listing);

        assert.ok(!listsWorktree(listing, worktreePath));
        assert.ok(existsSync(resolve(worktreePath, cleanFixture.worktreeUntrackedFile)));
    });
});
