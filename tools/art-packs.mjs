// What Score Studio's Art packs dialog needs from the server: each pack's state, and a fetch-art
// run built from a validated request. The source kinds and words are in
// tools/score-studio/studio/artSources.json; nothing here builds a shell string.
import { spawn } from 'node:child_process';
import {
    existsSync,
    statSync,
} from 'node:fs';
import {
    isAbsolute,
    join,
    relative,
    sep,
} from 'node:path';
import { FillTemplate } from '../src/model/textTemplate.js';
import sources from './score-studio/studio/artSources.json' with { type: 'json' };
import {
    packDirFor,
    readPin,
    verifiedPackDir,
} from './fetch-art.mjs';

const {
    args: flags,
    events,
    keys,
    limits,
    messages,
    patterns,
} = sources;
const repoPattern = new RegExp(patterns.repo);
const tagPattern = new RegExp(patterns.tag);
const nulPattern = new RegExp(patterns.nulCharacter);
const { posixSeparator } = limits;
const packIds = sources.packs.map((pack) => pack.id);
// The states config lists them in this order.
const [verifiedState, missingState, staleState] = Object.keys(sources.states);
const NO_ITEMS = 0;
const DEFAULT_STATUS = sources.http.badRequest;
const CONFLICT_STATUS = sources.http.conflict;
let running = false;

/** An error carrying the HTTP status to answer with. */
export function ArtPackError(key, tokens = {}, status = DEFAULT_STATUS)
{
    const error = new Error(FillTemplate(messages[key], tokens));
    error.status = status;
    return error;
}

/** The pinned release's repo and tag, read from art-release.json. */
export function PinnedRelease(root)
{
    const pin = readPin(root);
    return {
        repo: pin.repo,
        tag: pin.tag,
    };
}

function stateOf(pin, pack, root)
{
    const dir = packDirFor(pin, pack, root);
    const rows = {
        id: pack,
        tag: pin.tag,
        dir: relative(root, dir).split(sep).join(posixSeparator),
    };
    try
    {
        verifiedPackDir(pack, { root });
        return {
            ...rows,
            state: verifiedState,
        };
    }
    catch
    {
        return {
            ...rows,
            state: existsSync(dir)
                ? staleState
                : missingState,
        };
    }
}

function checkedFolder(folder)
{
    const text = typeof folder === sources.types.string
        ? folder
        : '';
    const shaped = text.length > 0
        && text.length <= limits.maxPathLength
        && !nulPattern.test(text)
        && isAbsolute(text);
    if (!shaped || !existsSync(text) || !statSync(text).isDirectory())
    {
        throw ArtPackError(keys.folderInvalid);
    }
    return text;
}

// The zip the pin names for the pack, inside the folder.
function zipInFolder(pin, pack, folder)
{
    return join(folder, pin.packs[pack].zip);
}

function isFile(path)
{
    return existsSync(path) && statSync(path).isFile();
}

/**
 * The pinned release and one state row (verified, missing or stale) for each pack. With a folder,
 * each row also says whether the folder holds the pack's pinned zip (`inFolder`) and its name.
 */
export function PackStates(root, folder = undefined)
{
    const pin = readPin(root);
    const where = folder === undefined
        ? undefined
        : checkedFolder(folder);
    return {
        repo: pin.repo,
        tag: pin.tag,
        packs: packIds.map((pack) =>
        {
            const row = stateOf(pin, pack, root);
            if (where === undefined)
            {
                return row;
            }
            return {
                ...row,
                zip: pin.packs[pack].zip,
                inFolder: isFile(zipInFolder(pin, pack, where)),
            };
        }),
    };
}

function checkedPacks(asked)
{
    const list = Array.isArray(asked)
        ? [...new Set(asked)]
        : [];
    if (list.length === NO_ITEMS)
    {
        throw ArtPackError(keys.noPacks);
    }
    const unknown = list.find((pack) => !packIds.includes(pack));
    if (unknown !== undefined)
    {
        throw ArtPackError(keys.unknownPack, { pack: String(unknown) });
    }
    return packIds.filter((pack) => list.includes(pack));
}

// Each builder returns the argument lists of the fetch-art runs to make, one list per run.
function pinnedRuns(request, packs)
{
    return [
        [
            flags.packFlag,
            packs.join(limits.packSeparator),
        ],
    ];
}

// fetch-art verifies one zip per run, against the sha256 the pin names for that pack.
function folderRuns(request, packs, root)
{
    const folder = checkedFolder(request.folder);
    const pin = readPin(root);
    return packs.map((pack) =>
    {
        const zip = zipInFolder(pin, pack, folder);
        if (!isFile(zip))
        {
            throw ArtPackError(keys.zipMissing, {
                pack,
                zip: pin.packs[pack].zip,
                folder,
            });
        }
        return [
            flags.fromFlag,
            zip,
            flags.packFlag,
            pack,
        ];
    });
}

function otherReleaseRuns(request, packs, root)
{
    if (!repoPattern.test(request.repo ?? ''))
    {
        throw ArtPackError(keys.repoInvalid);
    }
    if (!tagPattern.test(request.tag ?? ''))
    {
        throw ArtPackError(keys.tagInvalid);
    }
    const pin = PinnedRelease(root);
    if (request.repo !== pin.repo || request.tag !== pin.tag)
    {
        throw ArtPackError(keys.unpinnedRelease, {
            repo: request.repo,
            tag: request.tag,
            pinRepo: pin.repo,
            pinTag: pin.tag,
        });
    }
    return pinnedRuns(request, packs);
}

const RunBuilders = Object.freeze({
    pinned: pinnedRuns,
    folder: folderRuns,
    otherRelease: otherReleaseRuns,
});

/**
 * The fetch-art runs to make, each an argument list (never a shell string), or an ArtPackError
 * naming what is wrong. request is { source, packs, folder?, repo?, tag? }.
 */
export function BuildFetchRuns(request, { root })
{
    const source = request?.source;
    const known = sources.kinds.some((kind) => kind.id === source);
    if (!known || !Object.hasOwn(RunBuilders, source))
    {
        throw ArtPackError(keys.unknownSource, { source: String(source) });
    }
    const packs = checkedPacks(request.packs);
    const tool = join(root, ...sources.fetchTool.split(posixSeparator));
    return RunBuilders[source](request, packs, root).map((args) => [tool, ...args]);
}

/** Runs node on the arguments with no shell; resolves with the exit code and the output lines. */
export function RunFetchTool(args, { root })
{
    return new Promise((resolveRun) =>
    {
        const lines = [];
        const child = spawn(process.execPath, args, {
            cwd: root,
            shell: false,
            windowsHide: true,
            timeout: limits.fetchTimeoutMs,
        });
        const collect = (chunk) =>
        {
            lines.push(...chunk.toString(sources.http.encoding)
                .split(sources.http.newline)
                .filter(Boolean));
        };
        child.stdout.on(events.data, collect);
        child.stderr.on(events.data, collect);
        child.on(events.error, (error) =>
        {
            lines.push(error.message);
            resolveRun({
                code: -1,
                lines,
            });
        });
        child.on(events.close, (code) => resolveRun({
            code: code ?? -1,
            lines,
        }));
    });
}

/**
 * Validates the request and runs the fetch; one at a time. context is { root, run? } where run
 * replaces RunFetchTool (tests). Resolves with { ok, code, lines }.
 */
export async function FetchArtPacks(request, context)
{
    const runs = BuildFetchRuns(request, context);
    if (running)
    {
        throw ArtPackError(keys.busy, {}, CONFLICT_STATUS);
    }
    running = true;
    try
    {
        const run = context.run ?? RunFetchTool;
        const results = [];
        for (const args of runs)
        {
            results.push(await run(args, context));
        }
        const failed = results.find((result) => result.code !== 0);
        const code = failed?.code ?? 0;
        return {
            ok: failed === undefined,
            code,
            lines: results.flatMap((result) => result.lines),
        };
    }
    finally
    {
        running = false;
    }
}
