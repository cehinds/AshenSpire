// tools/mg/mgQueue.js - the MG slice queue: seed it from the epic, read it, write it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import config from './mgConfig.json' with { type: 'json' };

const KEPT_STATUSES = [
    config.status.done,
    config.status.doing,
];

/**
 * Parse a JSON file under the repo root.
 * @param {string} relativePath Path relative to root.
 * @param {string} root Repo root folder.
 * @returns {object} The parsed JSON.
 */
function readJson(relativePath, root)
{
    const text = readFileSync(resolve(root, relativePath), config.encoding);
    return JSON.parse(text);
}

/**
 * Build the slice for one epic task, keeping the previous slice's progress when it has one.
 * @param {object} task Epic task with an id.
 * @param {object} story Epic story that owns the task.
 * @param {Map<string, object>} previousById Previous slices by id.
 * @returns {object} The slice.
 */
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

/**
 * The previous slices that no epic task produces, such as cleanup and maintenance slices.
 * @param {object|null} previousQueue The existing queue, or null.
 * @param {object[]} seeded Slices seeded from the epic.
 * @returns {object[]} The extra slices, in their previous order.
 */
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

/**
 * Whether every slice of the story is done (a story with no slices counts as done).
 * @param {object[]} slices All seeded slices.
 * @param {string} storyId Story to check.
 * @returns {boolean} True when nothing in the story is left.
 */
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

/**
 * Give a slice that is not done or doing its ready or blocked status.
 * @param {object} slice Seeded slice.
 * @param {object[]} slices All seeded slices.
 * @param {Map<string, string[]>} dependenciesByStory Story ids a story waits on.
 * @returns {object} A new slice.
 */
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
    const dependencies = dependenciesByStory.get(slice.story) ?? [];
    const isBlocked = dependencies.some((storyId) =>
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

/**
 * One slice per epic task, in epic order, each keeping its previous progress.
 * @param {object} epic The parsed epic.
 * @param {object|null} previousQueue The existing queue, or null.
 * @returns {object[]} The slices.
 */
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
 * Seed the queue from the epic: one slice per task, progress kept from a previous queue.
 * Slices no epic task makes (cleanup, maintenance) are kept after the epic's slices.
 * @param {object} epic The parsed epic.
 * @param {object|null} previousQueue The existing queue, or null.
 * @returns {{session: number, slices: object[]}} A new queue; inputs are not changed.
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
 * @returns {object|null} The queue, or null when the file is missing.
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
 * Write the queue file under root, creating its folder.
 * @param {object} queue The queue to write.
 * @param {string} root Repo root folder.
 * @returns {void}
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
 * @param {Object<string, string>} values Token (from config.token) to replacement.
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
 * @returns {string} The status counts joined by the configured separator.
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
