// The Output pane's collector: from page load it copies the console, uncaught errors, unhandled
// promise rejections, failed requests (fetch and image, script or style loads) and Studio's toasts
// into the Output log, and still calls everything it wraps.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { DescribeValue } from './describeValue.js';
import { OnConsoleLine } from './toastLog.js';
import { OutputLog } from './outputLog.js';
import { IsGateStub } from '../../imageGate.js';

const { output } = hosted;
const { sources } = output;
const levels = output.levelIds;
const MESSAGES_ROOT = 'workspaceHosted.output.messages';
const ABORT_ERROR = 'AbortError';
const SKIP_HEADER = 1;
const installedTargets = new WeakSet();

function words(name, tokens)
{
    return StudioText(`${MESSAGES_ROOT}.${name}`, tokens);
}

function record(log, entry)
{
    try
    {
        log.Add(entry);
    }
    catch
    {
        // The collector must never break the page it watches.
    }
}

function callerStack()
{
    return (new Error().stack ?? '')
        .split(output.stack.lineBreak)
        .slice(SKIP_HEADER + output.stack.skipFrames)
        .join(output.stack.lineBreak);
}

function consoleEntry(method, args)
{
    const level = output.consoleLevels[method];
    const error = args.find((arg) => arg instanceof Error);
    const withStack = output.stackLevels.includes(level);
    return {
        level,
        source: sources.console,
        message: args.map(DescribeValue).join(output.messageJoin),
        stack: withStack
            ? (error?.stack ?? callerStack())
            : '',
    };
}

function wrapConsole(target, log)
{
    Object.keys(output.consoleLevels).forEach((method) =>
    {
        const original = target.console[method];
        target.console[method] = function wrapped(...args)
        {
            record(log, consoleEntry(method, args));
            return original.apply(target.console, args);
        };
    });
}

function requestUrl(input)
{
    return typeof input === 'string'
        ? input
        : (input?.url ?? String(input));
}

// Failures of the same kind in one folder share a group, so a missing-art flood is one row.
export function FailureGroup(wordName, url, tokens)
{
    const path = url.split(output.group.queryMark)[output.group.pathPart];
    const folder = path.slice(0, path.lastIndexOf(output.group.pathSeparator) + 1);
    const pattern = `${folder}${output.group.wildcard}`;
    const label = words(wordName, { ...tokens, pattern });
    // The query can name the file (Studio's content API), so a member keeps the whole URL.
    return {
        key: label,
        member: url,
        label,
    };
}

function failedRequest(input, init, status)
{
    const tokens = {
        status,
        method: init?.method ?? input?.method ?? output.defaultMethod,
    };
    const url = requestUrl(input);
    return {
        level: levels.network,
        source: sources.fetch,
        message: words('failedRequest', { ...tokens, url }),
        group: FailureGroup(output.group.words.failedRequest, url, tokens),
    };
}

function rejectedRequest(input, init, error)
{
    return {
        level: levels.network,
        source: sources.fetch,
        message: words('requestRejected', {
            method: init?.method ?? input?.method ?? output.defaultMethod,
            url: requestUrl(input),
            reason: error?.message ?? String(error),
        }),
        stack: error?.stack,
    };
}

function wrapFetch(target, log)
{
    const original = target.fetch;
    if (typeof original !== 'function')
    {
        return;
    }
    target.fetch = async function wrapped(input, init)
    {
        try
        {
            const response = await original.call(target, input, init);
            if (response.status >= output.failedStatus)
            {
                record(log, failedRequest(input, init, response.status));
            }
            return response;
        }
        catch (error)
        {
            if (error?.name !== ABORT_ERROR)
            {
                record(log, rejectedRequest(input, init, error));
            }
            throw error;
        }
    };
}

function resourceUrl(element)
{
    return element.currentSrc || element.src || element.href || element.getAttribute?.('src');
}

function resourceEntry(element)
{
    const url = resourceUrl(element);
    return {
        level: levels.network,
        source: sources.resource,
        message: words('resourceFailed', { url }),
        group: FailureGroup(output.group.words.resource, url, {}),
    };
}

function uncaughtEntry(event)
{
    return {
        level: levels.error,
        source: sources.window,
        message: words('uncaught', {
            message: event.message,
            file: event.filename,
            line: event.lineno,
            column: event.colno,
        }),
        stack: event.error?.stack,
    };
}

function onError(log, target)
{
    return (event) =>
    {
        const origin = event.target;
        if (origin && origin !== target && output.resourceTags.includes(origin.tagName))
        {
            if (IsGateStub(origin))
            {
                return;
            }
            record(log, resourceEntry(origin));
            return;
        }
        if (origin === target)
        {
            record(log, uncaughtEntry(event));
        }
    };
}

function onRejection(log)
{
    return (event) =>
    {
        const reason = event.reason;
        const reasonText = DescribeValue(reason?.message ?? reason);
        record(log, {
            level: levels.error,
            source: sources.promise,
            message: words('unhandledRejection', { reason: reasonText }),
            stack: reason?.stack,
        });
    };
}

function listen(target, log)
{
    const capture = true;
    target.addEventListener(DomEvent.Error, onError(log, target), capture);
    target.addEventListener(DomEvent.UnhandledRejection, onRejection(log));
}

function copyToasts(log)
{
    OnConsoleLine((line, text) =>
    {
        if (text)
        {
            record(log, {
                level: levels.toast,
                source: sources.toast,
                message: text,
            });
        }
    });
}

/**
 * Starts copying the page's output into the log (the page's own by default). Safe to call twice:
 * a target is wrapped once. Returns false when it was already installed.
 */
export function InstallOutputCollector(target = globalThis, log = OutputLog)
{
    if (!target.console || installedTargets.has(target))
    {
        return false;
    }
    installedTargets.add(target);
    wrapConsole(target, log);
    wrapFetch(target, log);
    if (typeof target.addEventListener === 'function')
    {
        listen(target, log);
    }
    copyToasts(log);
    return true;
}
