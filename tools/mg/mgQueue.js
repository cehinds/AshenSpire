// tools/mg/mgQueue.js - the MG slice queue: seed it from the epic, read it, write it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import config from './mgConfig.json' with { type: 'json' };

const KEPT_STATUSES = [
    config.status.done,
    config.status.doing,
];

function readJson(relativePath, root)
{
    const text = readFileSync(resolve(root, relativePath), config.encoding);
    return JSON.parse(text);
}

function sliceForTask(
    task,
    story,
    previousById,
)
{
    const previous = previousById.get(task.id);
    return {
        ...previous,
        id: task.id,
        story: story.id,
        status: previous?.status ?? config.status.ready,
        commit: previous?.commit ?? null,
        evidence: previous?.evidence ?? null,
        kind: previous?.kind ?? config.kind.task,
    };
}

function extraSlices(previousQueue, seeded)
{
    const seededIds = new Set(seeded.map((slice) =>
    {
        return slice.id;
    }));
    return (previousQueue?.slices ?? []).filter((slice) =>
    {
        return !seededIds.has(slice.id);
    });
}

function isStoryDone(slices, storyId)
{
    return slices
        .filter((slice) =>
        {
            return slice.story === storyId;
        })
        .every((slice) =>
        {
            return slice.status === config.status.done;
        });
}

function waitsOnFor(slice, dependenciesByStory)
{
    const storyDependencies = dependenciesByStory.get(slice.story) ?? [];
    const sliceDependencies = slice[config.sliceKey.blockedBy] ?? [];
    return [
        ...storyDependencies,
        ...sliceDependencies,
    ];
}

function withBlockedStatus(
    slice,
    slices,
    dependenciesByStory,
)
{
    if (KEPT_STATUSES.includes(slice.status))
    {
        return slice;
    }
    const dependencies = waitsOnFor(slice, dependenciesByStory);
    const isHeld = Boolean(slice[config.sliceKey.hold]);
    const isBlocked = isHeld || dependencies.some((storyId) =>
    {
        return !isStoryDone(slices, storyId);
    });
    return {
        ...slice,
        status: isBlocked
            ? config.status.blocked
            : config.status.ready,
    };
}

function slicesFromEpic(epic, previousQueue)
{
    const previousById = new Map((previousQueue?.slices ?? []).map((slice) =>
    {
        return [
            slice.id,
            slice,
        ];
    }));
    return epic.stories.flatMap((story) =>
    {
        return story.tasks.map((task) =>
        {
            return sliceForTask(
                task,
                story,
                previousById,
            );
        });
    });
}

/**
 * Seed the queue from the epic, keeping progress and non-epic slices.
 * @param {object} epic The parsed epic.
 * @param {object|null} previousQueue The existing queue, or null.
 * @returns {{session: number, slices: object[]}} A new queue.
 */
export function SeedQueue(epic, previousQueue)
{
    const dependenciesByStory = new Map(epic.stories.map((story) =>
    {
        return [
            story.id,
            story.depends_on ?? [],
        ];
    }));
    const fromEpic = slicesFromEpic(epic, previousQueue);
    const seeded = [
        ...fromEpic,
        ...extraSlices(previousQueue, fromEpic),
    ];
    return {
        session: previousQueue?.session ?? config.defaultSession,
        slices: seeded.map((slice) =>
        {
            return withBlockedStatus(
                slice,
                seeded,
                dependenciesByStory,
            );
        }),
    };
}

/**
 * Read the queue file under root.
 * @param {string} root Repo root folder.
 * @returns {object|null} The queue, or null when missing.
 */
export function ReadQueue(root)
{
    if (!existsSync(resolve(root, config.queuePath)))
    {
        return null;
    }
    return readJson(config.queuePath, root);
}

/**
 * Write the queue file under root.
 * @param {object} queue The queue to write.
 * @param {string} root Repo root folder.
 */
export function WriteQueue(queue, root)
{
    const queueFile = resolve(root, config.queuePath);
    const text = JSON.stringify(
        queue,
        null,
        config.jsonIndent,
    ) + config.lineBreak;
    mkdirSync(dirname(queueFile), { recursive: true });
    writeFileSync(
        queueFile,
        text,
        config.encoding,
    );
}

/**
 * Read the epic file under root.
 * @param {string} root Repo root folder.
 * @returns {object} The parsed epic.
 */
export function ReadEpic(root)
{
    return readJson(config.epicPath, root);
}

/**
 * Replace each token in a message template with its value.
 * @param {string} template Message from config.message.
 * @param {Object<string, string>} values Token to replacement.
 * @returns {string} The filled message.
 */
export function FillMessage(template, values)
{
    return Object.entries(values).reduce((message, [token, value]) =>
    {
        return message.replaceAll(token, value);
    }, template);
}

/**
 * One line counting the slices of each status.
 * @param {object} queue The queue.
 * @returns {string} The status counts on one line.
 */
export function SummariseQueue(queue)
{
    const counts = Object.values(config.status).map((status) =>
    {
        const count = queue.slices.filter((slice) =>
        {
            return slice.status === status;
        }).length;
        return FillMessage(config.message.statusCount, {
            [config.token.status]: status,
            [config.token.count]: String(count),
        });
    });
    return counts.join(config.message.statusSeparator);
}
