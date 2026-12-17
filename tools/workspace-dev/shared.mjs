// Shared helpers for the workspace developer scripts: settings, running commands, finding Chrome
// and Playwright, expanding test patterns and starting a Studio server on a free port.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import settings from './workspaceDev.json' with { type: 'json' };

export const Settings = settings;
export const RepoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const WILDCARD = '*';
const PATH_SEPARATOR = '/';
const NODE_PATH_KEY = 'NODE_PATH';
const OK_EXIT = 0;

/** Runs a command in the repo; resolves { code, output } with stdout and stderr together. */
export function Run(command, args, options = {})
{
    return new Promise((resolve) =>
    {
        const child = spawn(command, args, {
            cwd: RepoRoot,
            env: {
                ...process.env,
                ...options.env,
            },
            shell: false,
        });
        let output = '';
        const keep = (chunk) =>
        {
            output += chunk;
            if (options.echo)
            {
                process.stdout.write(chunk);
            }
        };
        child.stdout.on('data', keep);
        child.stderr.on('data', keep);
        child.on('close', (code) => resolve({
            code,
            output,
        }));
    });
}

/** True when a Run result exited cleanly. */
export function Succeeded(result)
{
    return result.code === OK_EXIT;
}

function matchesPattern(name, pattern)
{
    const [head, tail] = pattern.split(WILDCARD);
    return tail === undefined
        ? name === head
        : name.startsWith(head) && name.endsWith(tail) && name.length >= head.length + tail.length;
}

/** The repo files the patterns name, each pattern relative to the repo root. */
export function ExpandPatterns(patterns)
{
    const files = new Set();
    for (const pattern of patterns)
    {
        const folder = path.dirname(pattern);
        const namePattern = path.basename(pattern);
        const names = readdirSync(path.join(RepoRoot, folder));
        names
            .filter((name) => matchesPattern(name, namePattern))
            .forEach((name) => files.add([folder, name].join(PATH_SEPARATOR)));
    }
    return [...files].sort();
}

function firstExisting(candidates)
{
    return candidates
        .map((candidate) => path.resolve(RepoRoot, candidate))
        .find((candidate) => existsSync(candidate)) ?? null;
}

/** The Chrome to drive and the env that lets Node find Playwright, or null parts when missing. */
export function BrowserSetup()
{
    const { chromeCandidates, playwrightCandidates, playwrightPackage } = settings.browser;
    const withPlaywright = playwrightCandidates
        .map((candidate) => path.resolve(RepoRoot, candidate))
        .find((folder) => existsSync(path.join(folder, playwrightPackage)));
    return {
        chrome: firstExisting(chromeCandidates),
        env: withPlaywright
            ? { [NODE_PATH_KEY]: withPlaywright }
            : {},
    };
}

function portIsFree(port)
{
    return new Promise((resolve) =>
    {
        const probe = net.createServer();
        probe.once('error', () => resolve(false));
        probe.once('listening', () => probe.close(() => resolve(true)));
        probe.listen(port);
    });
}

async function freePort()
{
    const { firstPort, lastPort } = settings.server;
    for (let port = firstPort; port <= lastPort; port += 1)
    {
        if (await portIsFree(port))
        {
            return port;
        }
    }
    throw new Error(`No free port between ${firstPort} and ${lastPort}`);
}

async function waitUntilServing(url)
{
    const { startTimeoutMs, pollMs } = settings.server;
    const deadline = Date.now() + startTimeoutMs;
    while (Date.now() < deadline)
    {
        const ok = await fetch(url).then((response) => response.ok).catch(() => false);
        if (ok)
        {
            return true;
        }
        await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
    return false;
}

/** Starts the Studio server on a free port; resolves { origin, stop }. */
export async function StartServer()
{
    const { script, args, host, readyPath } = settings.server;
    const port = await freePort();
    const child = spawn(process.execPath, [script, ...args, String(port)], {
        cwd: RepoRoot,
        stdio: 'ignore',
    });
    const origin = `${host}:${port}`;
    if (!(await waitUntilServing(`${origin}${readyPath}`)))
    {
        child.kill();
        throw new Error(`The Studio server did not start on ${origin}`);
    }
    return {
        origin,
        stop: () => child.kill(),
    };
}
