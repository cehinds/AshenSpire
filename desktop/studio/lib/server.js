'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');

const RUN_AS_NODE_ENV = 'ELECTRON_RUN_AS_NODE';
const STDIO = ['ignore', 'pipe', 'pipe'];

let activeServer = null;
let restartQueue = Promise.resolve();

function Sleep(milliseconds)
{
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function ServerArguments(root, config)
{
    return [
        path.join(root, config.server.script),
        '--host',
        'localhost',
        '--port',
        String(config.server.port),
        '--no-open',
        '--editor-write',
    ];
}

function WatchForPort(child, config, onPort)
{
    const pattern = new RegExp(config.desktop.serverUrlPattern);
    child.stdout.on('data', (chunk) =>
    {
        const match = pattern.exec(String(chunk));
        if (match)
        {
            onPort(Number(match[1]));
        }
    });
    child.stderr.on('data', (chunk) => console.error(`[studio server] ${String(chunk).trim()}`));
}

async function Answers(url)
{
    try
    {
        const response = await fetch(url);
        return response.ok;
    }
    catch
    {
        return false;
    }
}

async function WaitUntilReady(state, config)
{
    const started = Date.now();
    const deadline = started + config.server.readyTimeoutMs;
    const probeFallbackAt = started + config.server.readyTimeoutMs / 2;
    while (Date.now() < deadline && !state.exited)
    {
        const port = state.port || (Date.now() > probeFallbackAt ? config.server.port : 0);
        const url = `http://localhost:${port}${config.studioPath}`;
        if (port && await Answers(url))
        {
            return url;
        }
        await Sleep(config.desktop.readyPollMs);
    }
    throw new Error('Score Studio server did not start in time.');
}

async function StartOne(root, config)
{
    await StopServer();
    const child = spawn(process.execPath, ServerArguments(root, config), {
        cwd: root,
        env: { ...process.env, [RUN_AS_NODE_ENV]: '1' },
        stdio: STDIO,
        windowsHide: true,
    });
    const state = { child, port: 0, exited: false };
    child.on('exit', () =>
    {
        state.exited = true;
    });
    WatchForPort(child, config, (port) =>
    {
        state.port = port;
    });
    activeServer = state;
    try
    {
        return { url: await WaitUntilReady(state, config), root };
    }
    catch (error)
    {
        await StopState(state);
        throw error;
    }
}

function IgnoreFailure()
{
    return undefined;
}

// Starts run one after another, so a slow or failing start never touches a newer one.
function StartServer(root, config)
{
    const run = restartQueue.then(() => StartOne(root, config));
    restartQueue = run.catch(IgnoreFailure);
    return run;
}

function StopState(state)
{
    if (activeServer === state)
    {
        activeServer = null;
    }
    if (state.exited)
    {
        return Promise.resolve();
    }
    return new Promise((resolve) =>
    {
        state.child.once('exit', resolve);
        state.child.kill();
    });
}

function StopServer()
{
    return activeServer ? StopState(activeServer) : Promise.resolve();
}

// fetch-art.mjs verifies the cache for the current pin and does nothing when it is good.
// Resolves { downloaded } once the fetch ends, so the Studio can reload onto new art.
function FetchArtInBackground(root, config)
{
    return new Promise((resolve) =>
    {
        const child = SpawnArtFetch(root, config);
        let output = '';
        child.stdout.on('data', (chunk) =>
        {
            output += String(chunk);
        });
        child.on('error', (error) =>
        {
            console.error(`[art fetch] ${error.message}`);
            resolve({ downloaded: false });
        });
        child.on('exit', (code) =>
        {
            if (code !== 0)
            {
                console.error(`[art fetch] exited with code ${code}`);
            }
            const downloaded = code === 0 && output.includes(config.desktop.artFetchDownloadedText);
            resolve({ downloaded });
        });
    });
}

function SpawnArtFetch(root, config)
{
    const child = spawn(process.execPath, [
        path.join(root, config.desktop.artFetchScript),
        '--pack',
        config.artPacks.join(','),
    ], {
        cwd: root,
        env: { ...process.env, [RUN_AS_NODE_ENV]: '1' },
        stdio: STDIO,
        windowsHide: true,
    });
    child.stderr.on('data', (chunk) => console.error(`[art fetch] ${String(chunk).trim()}`));
    return child;
}

module.exports = { FetchArtInBackground, StartServer, StopServer };
