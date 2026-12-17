// tools/readme-counts/readmeCounts.js - generate the counts that README files state inline.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FillTemplate } from '../mechanics/readmeCounts.js';
import config from './readmeCountsConfig.json' with { type: 'json' };

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromModule,
);

function filesUnder(counter, files)
{
    return files.filter((file) =>
    {
        return file.startsWith(counter.folder);
    }).map((file) =>
    {
        return file.slice(counter.folder.length);
    });
}

function hasExtension(counter, relativePath)
{
    if (!counter.extensions)
    {
        return true;
    }
    return counter.extensions.includes(extname(relativePath));
}

function countTrackedFiles(counter, files)
{
    return filesUnder(counter, files).filter((relativePath) =>
    {
        const isNested = relativePath.includes(config.pathSeparator);
        if (counter.topLevelOnly && isNested)
        {
            return false;
        }
        return hasExtension(counter, relativePath);
    }).length;
}

function countTrackedFolders(counter, files)
{
    const exclude = counter.exclude ?? [];
    const folders = new Set();
    for (const relativePath of filesUnder(counter, files))
    {
        const [first, ...rest] = relativePath.split(config.pathSeparator);
        if (rest.length > 0 && !exclude.includes(first))
        {
            folders.add(first);
        }
    }
    return folders.size;
}

const HANDLERS = {
    trackedFiles: countTrackedFiles,
    trackedFolders: countTrackedFolders,
};

function renderValue(counter, count)
{
    if (!counter.unit)
    {
        return String(count);
    }
    const noun = config.unit[counter.unit];
    const word = count === 1
        ? noun.one
        : noun.many;
    return FillTemplate(config.unitTemplate, {
        count,
        word,
    });
}

function markerOf(template, id)
{
    return FillTemplate(template, { id });
}

/**
 * Count one configured counter over a list of tracked files.
 * @param {string} id The counter id.
 * @param {string[]} files Repository-relative tracked paths, forward slashes.
 * @returns {string} The text that sits between the markers.
 */
export function RenderCounter(id, files)
{
    const counter = config.counters[id];
    const handler = HANDLERS[counter?.kind];
    if (!counter || !handler)
    {
        throw new Error(FillTemplate(config.message.unknownKind, {
            id,
            kind: counter?.kind,
        }));
    }
    return renderValue(counter, handler(counter, files));
}

/**
 * Replace the text between every count marker pair with its generated value.
 * @param {string} text The README text.
 * @param {string[]} files Repository-relative tracked paths.
 * @param {string} path The README path, for error messages.
 * @returns {{ text: string, total: number }} The new text and the markers filled.
 */
export function ReplaceCounts(
    text,
    files,
    path,
)
{
    let total = 0;
    const pattern = new RegExp(config.marker.pattern, config.marker.flags);
    const replaced = text.replace(pattern, (whole, id) =>
    {
        if (!(id in config.counters))
        {
            throw new Error(FillTemplate(config.message.unknownCounter, {
                path,
                id,
            }));
        }
        total += 1;
        return [
            markerOf(config.marker.open, id),
            RenderCounter(id, files),
            config.marker.close,
        ].join('');
    });
    return {
        text: replaced,
        total,
    };
}

/**
 * List the tracked files of a repository.
 * @param {string} root Repository root.
 * @returns {string[]} Repository-relative paths.
 */
export function ListTrackedFiles(root = ROOT)
{
    const output = execFileSync(
        config.git.executable,
        config.git.args,
        {
            cwd: root,
            encoding: config.encoding,
            maxBuffer: config.git.maxBuffer,
        },
    );
    return output.split(config.git.separator).filter(Boolean);
}

/**
 * Build every README's wanted text next to the text on disk.
 * @param {string} root Repository root.
 * @param {string[]} files Tracked paths.
 * @returns {{ path: string, current: string, wanted: string, total: number }[]} One per README.
 */
export function PlanReadmes(root = ROOT, files = ListTrackedFiles(root))
{
    return config.readmes.map((path) =>
    {
        const current = readFileSync(resolve(root, path), config.encoding);
        const filled = ReplaceCounts(
            current,
            files,
            path,
        );
        return {
            path,
            current,
            wanted: filled.text,
            total: filled.total,
        };
    });
}

/**
 * Compare every README with its generated counts without writing anything.
 * @param {string} root Repository root.
 * @param {string[]} files Tracked paths.
 * @returns {{ ok: boolean, line: string }} The verdict and its PASS or FAIL line.
 */
export function CheckReadmeCounts(root = ROOT, files = undefined)
{
    const readmes = config.readmes.join(config.listSeparator);
    try
    {
        const plans = PlanReadmes(root, files);
        const ok = plans.every((plan) =>
        {
            return plan.current === plan.wanted;
        });
        const total = plans.reduce((sum, plan) =>
        {
            return sum + plan.total;
        }, 0);
        const template = ok
            ? config.message.current
            : config.message.drift;
        return {
            ok,
            line: FillTemplate(template, {
                readmes,
                total,
            }),
        };
    }
    catch (error)
    {
        return {
            ok: false,
            line: FillTemplate(config.message.error, {
                readmes,
                reason: error.message,
            }),
        };
    }
}

/**
 * Write every README that differs from its generated counts.
 * @param {string} root Repository root.
 * @param {string[]} files Tracked paths.
 * @returns {{ path: string, total: number }[]} One entry per README written.
 */
export function WriteReadmeCounts(root = ROOT, files = undefined)
{
    return PlanReadmes(root, files).map((plan) =>
    {
        writeFileSync(
            resolve(root, plan.path),
            plan.wanted,
            config.encoding,
        );
        return {
            path: plan.path,
            total: plan.total,
        };
    });
}
