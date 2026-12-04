// One check for workspace work: register new files, run the focused tests, start a server (or use
// --url), compare with the mockup and take a 1280x800 screenshot. Exit 1 when any step fails.
// Usage: node tools/workspace-dev/ws-check.mjs [--areas a,b] [--url http://localhost:4210] [--full]
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
    BrowserSetup,
    RepoRoot,
    Run,
    Settings,
    StartServer,
    Succeeded,
} from './shared.mjs';
import { RegisterWorkspaceFiles } from './ws-register.mjs';
import { RunWorkspaceTests } from './ws-test.mjs';

const PARITY_TOOL = 'tools/studio-mockup-parity.mjs';
const SCREENSHOT_TOOL = 'tools/workspace-dev/ws-screenshot.mjs';
const AREAS_FLAG = '--areas';
const URL_FLAG = '--url';
const FULL_FLAG = '--full';
const FAIL_EXIT = 1;
const LAST_LINES = 3;

function flagValue(args, flag)
{
    const at = args.indexOf(flag);
    return at < 0
        ? null
        : args[at + 1];
}

function parityArgs(origin, chrome, areas)
{
    const { studio, mockup } = Settings.pages;
    const args = [
        PARITY_TOOL,
        '--browser',
        chrome,
        '--studio',
        `${origin}${studio}`,
        '--mockup',
        `${origin}${mockup}`,
    ];
    return areas
        ? [...args, AREAS_FLAG, areas]
        : args;
}

function tail(output)
{
    return output.trim().split(/\r?\n/).slice(-LAST_LINES).join('\n');
}

async function browserSteps(origin, areas)
{
    const { chrome, env } = BrowserSetup();
    if (!chrome)
    {
        console.log('parity: skipped (no Chrome found)');
        return false;
    }
    const parity = await Run(process.execPath, parityArgs(origin, chrome, areas), { env });
    console.log(`parity: ${tail(parity.output)}`);
    const outDir = path.join(RepoRoot, Settings.screenshot.outDir);
    mkdirSync(outDir, { recursive: true });
    const shot = await Run(process.execPath, [SCREENSHOT_TOOL, origin, chrome, outDir], { env });
    console.log(`screenshot: ${tail(shot.output)}`);
    return Succeeded(parity) && Succeeded(shot);
}

async function startServerWithRetry()
{
    try
    {
        return await StartServer();
    }
    catch (error)
    {
        console.log(`server: ${error.message}; trying another port`);
        return StartServer();
    }
}

async function withServer(url, steps)
{
    if (url)
    {
        return steps(url);
    }
    const server = await startServerWithRetry();
    try
    {
        return await steps(server.origin);
    }
    finally
    {
        server.stop();
    }
}

async function safely(steps)
{
    try
    {
        return await steps();
    }
    catch (error)
    {
        console.log(`browser steps failed: ${error.stack || error}`);
        return false;
    }
}

async function main()
{
    const args = process.argv.slice(2);
    const registered = await RegisterWorkspaceFiles();
    console.log(`register: ${registered ? 'ok' : 'FAILED'}`);
    const tests = await RunWorkspaceTests({ full: args.includes(FULL_FLAG) });
    tests.summary.forEach((line) => console.log(`tests: ${line}`));
    tests.unexpected.forEach((name) => console.log(`tests: FAIL ${name}`));
    const areas = flagValue(args, AREAS_FLAG);
    const givenUrl = flagValue(args, URL_FLAG);
    const checkPages = (origin) => browserSteps(origin, areas);
    const browserOk = await safely(() => withServer(givenUrl, checkPages));
    const ok = registered && tests.ok && browserOk;
    console.log(ok ? 'ws:check OK' : 'ws:check FAILED');
    if (!ok)
    {
        process.exitCode = FAIL_EXIT;
    }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href)
{
    await main();
}
