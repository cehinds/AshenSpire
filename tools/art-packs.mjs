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
const ONE_ITEM = 1;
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

/** The pinned release and one state row (verified, missing or stale) for each pack. */
export function PackStates(root)
{
    const pin = readPin(root);
    return {
        repo: pin.repo,
        tag: pin.tag,
        packs: packIds.map((pack) => stateOf(pin, pack, root)),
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

function checkedZipPath(zipPath)
{
    const text = typeof zipPath === sources.types.string
        ? zipPath
        : '';
    const shaped = text.length > 0
        && text.length <= limits.maxPathLength
        && !nulPattern.test(text)
        && isAbsolute(text)
        && text.toLowerCase().endsWith(limits.zipExtension);
    if (!shaped || !existsSync(text) || !statSync(text).isFile())
    {
        throw ArtPackError(keys.zipPathInvalid);
    }
    return text;
}

function pinnedArgs(request, packs)
{
    return [
        flags.packFlag,
        packs.join(limits.packSeparator),
    ];
}

function localZipArgs(request, packs)
{
    if (packs.length !== ONE_ITEM)
    {
        throw ArtPackError(keys.zipNeedsOnePack);
    }
    return [
        flags.fromFlag,
        checkedZipPath(request.zipPath),
        flags.packFlag,
        packs[0],
    ];
}

function otherReleaseArgs(request, packs, root)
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
    return pinnedArgs(request, packs);
}

const ArgumentBuilders = Object.freeze({
    pinned: pinnedArgs,
    localZip: localZipArgs,
    otherRelease: otherReleaseArgs,
});

/**
 * The argument list for fetch-art (never a shell string), or an ArtPackError naming what is wrong.
 * request is { source, packs, zipPath?, repo?, tag? }.
 */
export function BuildFetchArgs(request, { root })
{
    const source = request?.source;
    const known = sources.kinds.some((kind) => kind.id === source);
    if (!known || !Object.hasOwn(ArgumentBuilders, source))
    {
        throw ArtPackError(keys.unknownSource, { source: String(source) });
    }
    const packs = checkedPacks(request.packs);
    return [
        join(root, ...sources.fetchTool.split(posixSeparator)),
        ...ArgumentBuilders[source](request, packs, root),
    ];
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
    const args = BuildFetchArgs(request, context);
    if (running)
    {
        throw ArtPackError(keys.busy, {}, CONFLICT_STATUS);
    }
    running = true;
    try
    {
        const run = context.run ?? RunFetchTool;
        const result = await run(args, context);
        return {
            ok: result.code === 0,
            code: result.code,
            lines: result.lines,
        };
    }
    finally
    {
        running = false;
    }
}
