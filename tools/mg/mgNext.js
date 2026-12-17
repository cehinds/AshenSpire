// tools/mg/mgNext.js - pick the next MG slice and describe it in a few lines.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import config from './mgConfig.json' with { type: 'json' };
import { FillMessage, SeedQueue } from './mgQueue.js';

function buildPattern(source, flags)
{
    return new RegExp(source, flags);
}

function splitLines(text)
{
    return text.split(buildPattern(config.pattern.lineBreaks));
}

function findStory(epic, storyId)
{
    return epic.stories.find((story) =>
    {
        return story.id === storyId;
    });
}

function sizeRankOfStory(story)
{
    const sizeWord = story?.size?.match(buildPattern(config.pattern.sizeWord))?.[0];
    return config.sizeRank[sizeWord] ?? config.unknownSizeRank;
}

function storyRankIn(storyIds, slice)
{
    const index = storyIds.indexOf(slice.story);
    return index === -1
        ? storyIds.length
        : index;
}

function isOldCleanup(slice, sessionNumber)
{
    const age = sessionNumber - (slice.createdSession ?? sessionNumber);
    return slice.kind === config.kind.cleanup && age > config.cleanupDebtAgeSessions;
}

function compareKeys(left, right)
{
    const differing = left.findIndex((value, index) =>
    {
        return value !== right[index];
    });
    return differing === -1
        ? 0
        : left[differing] - right[differing];
}

/**
 * Build the maintenance slice of a session.
 * @param {number} sessionNumber The session the slice belongs to.
 * @returns {object} The maintenance slice.
 */
export function BuildMaintenanceSlice(sessionNumber)
{
    return {
        id: FillMessage(config.maintenanceIdTemplate, {
            [config.token.session]: String(sessionNumber),
        }),
        story: null,
        status: config.status.ready,
        commit: null,
        evidence: null,
        kind: config.kind.maintenance,
    };
}

function rankKeyFor(slice, context)
{
    const startedRank = context.startedStories.has(slice.story)
        ? 0
        : 1;
    const debtRank = isOldCleanup(slice, context.sessionNumber)
        ? 0
        : 1;
    return [
        startedRank,
        storyRankIn(config.startHere, slice),
        storyRankIn(config.criticalPath, slice),
        debtRank,
        sizeRankOfStory(findStory(context.epic, slice.story)),
    ];
}

function startedStoriesOf(slices)
{
    return new Set(
        slices
            .filter((slice) =>
            {
                return slice.status === config.status.done;
            })
            .map((slice) =>
            {
                return slice.story;
            }),
    );
}

function rankReadySlices(
    slices,
    sessionNumber,
    epic,
)
{
    const context = {
        epic,
        sessionNumber,
        startedStories: startedStoriesOf(slices),
    };
    const ranked = slices
        .filter((slice) =>
        {
            return slice.status === config.status.ready;
        })
        .map((slice) =>
        {
            return {
                slice,
                key: rankKeyFor(slice, context),
            };
        });
    ranked.sort((left, right) =>
    {
        return compareKeys(left.key, right.key);
    });
    return ranked.map((entry) =>
    {
        return entry.slice;
    });
}

/**
 * Pick the next slice: maintenance every Nth session, else doing, else the best ready slice.
 * @param {object} queue The queue.
 * @param {object} epic The parsed epic.
 * @returns {object|undefined} The slice to do next, or undefined when nothing is ready.
 */
export function PickNextSlice(queue, epic)
{
    const sessionNumber = queue.session + 1;
    if (sessionNumber % config.maintenanceEvery === 0)
    {
        return BuildMaintenanceSlice(sessionNumber);
    }
    const refreshed = SeedQueue(epic, queue).slices;
    const doing = refreshed.find((slice) =>
    {
        return slice.status === config.status.doing;
    });
    if (doing)
    {
        return doing;
    }
    return rankReadySlices(
        refreshed,
        sessionNumber,
        epic,
    )[0];
}

/**
 * Whether git tracks the file.
 * @param {string} filePath Path relative to root.
 * @param {string} root Repo root folder.
 * @returns {boolean} True when tracked.
 */
export function IsTracked(filePath, root)
{
    try
    {
        execFileSync(
            config.gitCommand,
            [
                ...config.gitFileCheckArgs,
                filePath,
            ],
            {
                cwd: root,
                stdio: config.gitStdio,
            },
        );
        return true;
    }
    catch
    {
        return false;
    }
}

/**
 * Count the lines of a file, ignoring trailing blank space.
 * @param {string} filePath Path relative to root.
 * @param {string} root Repo root folder.
 * @returns {number} The line count.
 */
export function LineCountOf(filePath, root)
{
    const text = readFileSync(resolve(root, filePath), config.encoding);
    return splitLines(text.trimEnd()).length;
}

function fileLine(filePath, root)
{
    if (!IsTracked(filePath, root))
    {
        return FillMessage(config.line.fileNew, { [config.token.path]: filePath });
    }
    return FillMessage(config.line.fileExisting, {
        [config.token.path]: filePath,
        [config.token.lines]: String(LineCountOf(filePath, root)),
    });
}

function fileLines(taskText, root)
{
    const tokens = [
        ...taskText.matchAll(buildPattern(config.pattern.backticked, config.pattern.flagsGlobal)),
    ]
        .map((match) =>
        {
            return match[1];
        })
        .filter((token) =>
        {
            return buildPattern(config.pattern.pathLike).test(token);
        });
    return [...new Set(tokens)].map((filePath) =>
    {
        return fileLine(filePath, root);
    });
}

function testCommandLines(promptPath, root)
{
    const promptFile = resolve(root, promptPath);
    if (!existsSync(promptFile))
    {
        return [config.line.noTests];
    }
    const lines = splitLines(readFileSync(promptFile, config.encoding));
    const headingIndex = lines.findIndex((line) =>
    {
        return buildPattern(config.pattern.acceptanceHeading).test(line);
    });
    const afterHeading = lines.slice(headingIndex + 1);
    const fenceStart = afterHeading.findIndex((line) =>
    {
        return buildPattern(config.pattern.fence).test(line);
    });
    const afterFence = afterHeading.slice(fenceStart + 1);
    const fenceEnd = afterFence.findIndex((line) =>
    {
        return buildPattern(config.pattern.fence).test(line);
    });
    if (headingIndex === -1 || fenceStart === -1 || fenceEnd < 1)
    {
        return [config.line.noTests];
    }
    return afterFence.slice(0, fenceEnd).map((command) =>
    {
        return FillMessage(config.line.test, { [config.token.command]: command });
    });
}

function limitLines(lines)
{
    if (lines.length <= config.nextMaxLines)
    {
        return lines;
    }
    return [
        ...lines.slice(0, config.nextMaxLines - 1),
        config.message.moreLines,
    ];
}

function taskTextOf(story, sliceId)
{
    return story?.tasks.find((task) =>
    {
        return task.id === sliceId;
    })?.text ?? config.emptyText;
}

function storyLines(
    slice,
    story,
    taskText,
)
{
    const promptPath = promptPathOf(slice);
    return [
        FillMessage(config.line.task, { [config.token.text]: taskText }),
        FillMessage(config.line.story, {
            [config.token.story]: slice.story,
            [config.token.title]: story?.title ?? config.emptyText,
        }),
        FillMessage(config.line.prompt, { [config.token.path]: promptPath }),
        config.line.acceptanceHeader,
        ...(story?.acceptance ?? []).map((text) =>
        {
            return FillMessage(config.line.acceptance, { [config.token.text]: text });
        }),
        FillMessage(config.line.switch, {
            [config.token.switch]: story?.rollout?.switch ?? config.emptyText,
        }),
        config.line.filesHeader,
    ];
}

function promptPathOf(slice)
{
    return FillMessage(config.promptPathTemplate, { [config.token.story]: slice.story });
}

/**
 * Describe a slice for the session: task, story, acceptance, switch, files and test commands.
 * @param {object} slice The slice to describe.
 * @param {object} epic The parsed epic.
 * @param {string} root Repo root folder.
 * @returns {string[]} At most config.nextMaxLines lines.
 */
export function DescribeSlice(
    slice,
    epic,
    root,
)
{
    const header = FillMessage(config.line.slice, {
        [config.token.id]: slice.id,
        [config.token.kind]: slice.kind,
    });
    if (slice.kind === config.kind.maintenance)
    {
        return [
            header,
            ...config.maintenanceLines,
        ];
    }
    const story = findStory(epic, slice.story);
    const sliceNote = slice[config.sliceKey.note] ?? config.emptyText;
    const taskText = taskTextOf(story, slice.id) || sliceNote;
    const promptPath = promptPathOf(slice);
    return limitLines([
        header,
        ...storyLines(
            slice,
            story,
            taskText,
        ),
        ...fileLines(taskText, root),
        config.line.testsHeader,
        ...testCommandLines(promptPath, root),
    ]);
}
