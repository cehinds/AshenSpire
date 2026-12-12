// The folder chooser route: opens the host's folder dialog for a Studio path field and answers
// with the chosen path. Loopback, same-origin JSON POST, on an --editor-write server, one dialog
// at a time. The command is an argument list; the start folder travels in the environment.
import { spawn as spawnProcess } from 'node:child_process';
import {
    existsSync,
    statSync,
} from 'node:fs';
import { isAbsolute } from 'node:path';
import config from './score-studio/studio/chooseFolder.json' with { type: 'json' };
import { IsLocalEditorRequest } from './studio-deploy-routes.mjs';

const {
    events,
    http,
    keys,
    limits,
    messages,
    picker,
    reply: replyKeys,
    request: requestKeys,
} = config;
const jsonPattern = new RegExp(http.jsonPattern, http.jsonPatternFlags);
const nulPattern = new RegExp(limits.nulCharacter);
const jsonHeaders = {
    [http.typeHeader]: http.jsonType,
    [http.cacheHeader]: http.noStore,
};
const NO_PATH = '';
const NORMAL_EXIT = 0;
let dialogOpen = false;

/** The route's path. */
export const ChooseFolderEndpoint = config.endpoint;

function PickerError(key, status = http.badRequest)
{
    const error = new Error(messages[key]);
    error.status = status;
    return error;
}

/** The folder when it is an absolute existing directory, else an empty string. */
export function InitialFolder(value)
{
    const text = typeof value === typeof NO_PATH
        ? value
        : NO_PATH;
    const usable = text.length > 0
        && text.length <= limits.maxPathLength
        && !nulPattern.test(text)
        && isAbsolute(text)
        && existsSync(text)
        && statSync(text).isDirectory();
    return usable
        ? text
        : NO_PATH;
}

/** The command, argument list and environment that open the dialog; nothing goes through a shell. */
export function BuildPickerCommand(initial, env = process.env)
{
    return {
        command: picker.command,
        args: [
            ...picker.args,
            picker.script,
        ],
        env: {
            ...env,
            [picker.startVariable]: initial,
            [picker.titleVariable]: picker.title,
        },
    };
}

function settle(code, signal, output)
{
    if (signal)
    {
        throw PickerError(keys.timedOut, http.timedOut);
    }
    if (code !== NORMAL_EXIT)
    {
        throw PickerError(keys.failed, http.serverError);
    }
    const path = output.trim();
    return path === NO_PATH
        ? {
            [replyKeys.ok]: false,
            [replyKeys.cancelled]: true,
        }
        : {
            [replyKeys.ok]: true,
            [replyKeys.path]: path,
        };
}

/**
 * Opens the dialog and resolves with { ok, path } or { ok: false, cancelled: true }.
 * options: { spawn, platform } replace the real ones (tests).
 */
export function RunPicker(initial, options = {})
{
    const spawn = options.spawn ?? spawnProcess;
    const platform = options.platform ?? process.platform;
    if (platform !== picker.platform)
    {
        return Promise.reject(PickerError(keys.notSupported, http.notSupported));
    }
    const { command, args, env } = BuildPickerCommand(initial);
    return new Promise((resolveRun, rejectRun) =>
    {
        const chunks = [];
        const child = spawn(command, args, {
            env,
            shell: false,
            windowsHide: true,
            timeout: picker.timeoutMs,
        });
        child.stdout.on(events.data, (chunk) => chunks.push(chunk));
        child.on(events.error, () => rejectRun(PickerError(keys.failed, http.serverError)));
        child.on(events.close, (code, signal) =>
        {
            try
            {
                resolveRun(settle(code, signal, Buffer.concat(chunks).toString(http.encoding)));
            }
            catch (error)
            {
                rejectRun(error);
            }
        });
    });
}

function reply(res, status, body)
{
    res.writeHead(status, jsonHeaders);
    res.end(JSON.stringify(body));
}

function replyError(res, error)
{
    reply(res, error.status ?? http.badRequest, {
        [replyKeys.ok]: false,
        [replyKeys.error]: error.message,
    });
}

async function readJsonBody(req)
{
    const chunks = [];
    let size = 0;
    for await (const chunk of req)
    {
        size += chunk.length;
        if (size > limits.bodyBytes)
        {
            throw PickerError(keys.bodyTooLarge, http.tooLarge);
        }
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString(http.encoding) || http.emptyBody);
}

function isLocalJsonPost(req)
{
    const origin = `${http.originScheme}${req.headers.host}`;
    return req.method === http.post
        && req.headers[http.originHeader] === origin
        && jsonPattern.test(req.headers[http.contentTypeHeader] ?? NO_PATH);
}

async function answer(req, res, context)
{
    if (!isLocalJsonPost(req))
    {
        throw PickerError(keys.sendJsonPost, http.methodNotAllowed);
    }
    const body = await readJsonBody(req);
    if (dialogOpen)
    {
        throw PickerError(keys.busy, http.conflict);
    }
    dialogOpen = true;
    try
    {
        const pick = context.pick ?? RunPicker;
        reply(res, http.ok, await pick(InitialFolder(body[requestKeys.initial]), context));
    }
    finally
    {
        dialogOpen = false;
    }
}

/**
 * Answers a request on the folder chooser path. context is { editorWrite } plus, for tests,
 * pick (replaces RunPicker) or spawn and platform (passed to RunPicker).
 */
export async function HandleChooseFolderRequest(req, res, context)
{
    if (!IsLocalEditorRequest(req, context.editorWrite))
    {
        replyError(res, PickerError(keys.needsEditorWrite, http.forbidden));
        return;
    }
    try
    {
        await answer(req, res, context);
    }
    catch (error)
    {
        replyError(res, error);
    }
}
