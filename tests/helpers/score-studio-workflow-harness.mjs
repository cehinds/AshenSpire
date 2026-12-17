import {
    cpSync,
    mkdtempSync,
    rmSync,
} from 'node:fs';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONTENT_API_PREFIX, HandleContentRequest } from '../../tools/content-editor-save.mjs';
import {
    ListStudioProjects,
    ReadStudioProject,
    SaveStudioProject,
} from '../../tools/score-studio-projects.mjs';
import {
    HandleProjectOverlayRequest,
    ProjectOverlayEndpoint,
    ServeProjectOverlay,
} from '../../tools/studio-project-overlay-routes.mjs';
import { serve } from '../../tools/serve.mjs';

const LOOPBACK_HOST = 'localhost';
const ANY_PORT = 0;
const HOST_HEADER = 'host';
const PROJECTS_ENDPOINT = '/__studio/projects';
const STUDIO_SAVE_ENDPOINT = '/__studio/studio-save';
const SCORING_ENDPOINT = '/__studio/scoring';
const DECKS_ENDPOINT = '/__studio/custom-decks';
const JSON_CONTENT_TYPE = 'application/json; charset=utf-8';
const CHROME_CANDIDATES = [
    process.env.CHROME,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
].filter(Boolean);

const requireModule = createRequire(import.meta.url);

function loadPlaywright()
{
    const candidates = [
        process.env.PLAYWRIGHT_MODULE,
        'playwright',
        'playwright-core',
        join(tmpdir(), 'ashenspire-playwright', 'node_modules', 'playwright-core'),
    ].filter(Boolean);
    for (const candidate of candidates)
    {
        try
        {
            return requireModule(candidate);
        }
        catch
        {
            // Try next candidate.
        }
    }
    throw new Error('Playwright not found; set PLAYWRIGHT_MODULE or install playwright-core.');
}

function readBody(req)
{
    return new Promise((resolve, reject) =>
    {
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}

function sendJson(
    res,
    status,
    payload,
)
{
    res.writeHead(status, { 'Content-Type': JSON_CONTENT_TYPE });
    res.end(JSON.stringify(payload));
}

function forward(
    req,
    res,
    target,
)
{
    const headers = {
        ...req.headers,
        [HOST_HEADER]: target.host,
    };
    const upstream = request(
        {
            host: target.hostname,
            port: target.port,
            path: req.url,
            method: req.method,
            headers,
        },
        (answer) =>
        {
            res.writeHead(answer.statusCode, answer.headers);
            answer.pipe(res);
        },
    );
    req.pipe(upstream);
}

function listen(server)
{
    return new Promise((done) =>
    {
        server.listen(ANY_PORT, LOOPBACK_HOST, () => done(server.address().port));
    });
}

function copyTempContent(repoRoot, copyPaths)
{
    const root = mkdtempSync(join(tmpdir(), 'score-studio-workflows-'));
    for (const relativePath of copyPaths)
    {
        cpSync(
            join(repoRoot, relativePath),
            join(root, relativePath),
            { recursive: true },
        );
    }
    return root;
}

async function handleProjects(
    req,
    res,
    tempRoot,
    recorded,
)
{
    const parsedUrl = new URL(req.url, 'http://localhost');
    if (req.method === 'GET')
    {
        const id = parsedUrl.searchParams.get('id');
        if (id !== null)
        {
            try
            {
                const project = ReadStudioProject(tempRoot, id);
                sendJson(res, 200, {
                    ok: true,
                    project,
                });
            }
            catch (error)
            {
                sendJson(res, error.statusCode || 400, {
                    ok: false,
                    error: error.message,
                });
            }
            return;
        }
        sendJson(res, 200, {
            ok: true,
            writable: true,
            projects: ListStudioProjects(tempRoot),
        });
        return;
    }
    if (req.method === 'POST')
    {
        const raw = await readBody(req);
        const body = JSON.parse(raw || '{}');
        recorded.push({
            endpoint: PROJECTS_ENDPOINT,
            name: body?.project?.name || body?.project?.id || 'project',
        });
        const saved = SaveStudioProject(tempRoot, body);
        sendJson(res, 200, {
            ok: true,
            ...saved,
        });
        return;
    }
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
}

async function handleStudioWrite(
    req,
    res,
    endpoint,
    recorded,
)
{
    const raw = await readBody(req);
    const body = raw
        ? JSON.parse(raw)
        : {};
    recorded.push({
        endpoint,
        keys: Object.keys(body || {}),
        bytes: raw.length,
    });
    if (endpoint === STUDIO_SAVE_ENDPOINT)
    {
        sendJson(res, 200, {
            ok: true,
            status: 'saved',
            written: Object.keys(body.files || {}),
        });
        return;
    }
    sendJson(res, 200, {
        ok: true,
        path: body.path || endpoint,
    });
}

export async function StartIsolatedStudioServer(repoRoot, copyPaths = [])
{
    const tempRoot = copyTempContent(repoRoot, copyPaths);
    const recordedWrites = [];
    const repoServer = await serve({
        root: repoRoot,
        port: ANY_PORT,
        open: false,
        quiet: true,
        editorWrite: true,
    });
    const target = new URL(repoServer.url);
    const front = createServer(async (req, res) =>
    {
        const pathOnly = (req.url || '/').split('?')[0];
        // Keep the original browser origin and the workspace overlay inside the test sandbox.
        if (pathOnly === ProjectOverlayEndpoint)
        {
            await HandleProjectOverlayRequest(req, res, { root: tempRoot, editorWrite: true });
            return;
        }
        if (ServeProjectOverlay(req, res, pathOnly, { root: tempRoot }))
        {
            return;
        }
        if (pathOnly.startsWith(CONTENT_API_PREFIX))
        {
            if (req.method !== 'GET')
            {
                recordedWrites.push({
                    endpoint: pathOnly,
                    method: req.method,
                });
            }
            HandleContentRequest(req, res, {
                root: tempRoot,
                editorWrite: true,
            });
            return;
        }
        if (pathOnly === PROJECTS_ENDPOINT)
        {
            await handleProjects(
                req,
                res,
                tempRoot,
                recordedWrites,
            );
            return;
        }
        if (req.method === 'POST' && [
            STUDIO_SAVE_ENDPOINT,
            SCORING_ENDPOINT,
            DECKS_ENDPOINT,
        ].includes(pathOnly))
        {
            await handleStudioWrite(
                req,
                res,
                pathOnly,
                recordedWrites,
            );
            return;
        }
        forward(req, res, target);
    });
    const port = await listen(front);
    return {
        tempRoot,
        recordedWrites,
        url: `http://${LOOPBACK_HOST}:${port}/`,
        Close: () =>
        {
            front.close();
            repoServer.server.close();
            rmSync(tempRoot, {
                recursive: true,
                force: true,
            });
        },
    };
}

export async function LaunchBrowser()
{
    const { chromium } = loadPlaywright();
    const { existsSync } = await import('node:fs');
    const executablePath = CHROME_CANDIDATES.find((path) => existsSync(path));
    return chromium.launch({
        executablePath,
        args: ['--no-sandbox'],
    });
}

export class WorkflowMetrics
{
    constructor(name)
    {
        this.name = name;
        this.clicks = 0;
        this.menus = 0;
        this.viewSwitches = 0;
        this.shortcuts = 0;
        this.rightClicks = 0;
        this.steps = [];
        this.notes = [];
        this.startedAt = Date.now();
    }

    Click(label)
    {
        this.clicks += 1;
        this.steps.push(`click: ${label}`);
    }

    OpenMenu(label)
    {
        this.clicks += 1;
        this.menus += 1;
        this.steps.push(`menu: ${label}`);
    }

    SwitchView(label)
    {
        this.viewSwitches += 1;
        this.steps.push(`view: ${label}`);
    }

    Shortcut(label)
    {
        this.shortcuts += 1;
        this.steps.push(`key: ${label}`);
    }

    RightClick(label)
    {
        this.clicks += 1;
        this.rightClicks += 1;
        this.steps.push(`contextmenu: ${label}`);
    }

    Note(text)
    {
        this.notes.push(text);
    }

    Summary()
    {
        return {
            name: this.name,
            clicks: this.clicks,
            menus: this.menus,
            viewSwitches: this.viewSwitches,
            shortcuts: this.shortcuts,
            rightClicks: this.rightClicks,
            durationMs: Date.now() - this.startedAt,
            steps: this.steps,
            notes: this.notes,
        };
    }
}

export async function RunWorkflowSuite(page, workflows)
{
    const results = [];
    for (const workflow of workflows)
    {
        const metrics = new WorkflowMetrics(workflow.name);
        try
        {
            await workflow.run(page, metrics);
            const summary = {
                ...metrics.Summary(),
                passed: true,
                error: null,
            };
            results.push(summary);
            console.log(`PASS  ${summary.name} (${summary.clicks} clicks, ${summary.menus} menus)`);
        }
        catch (error)
        {
            const summary = {
                ...metrics.Summary(),
                passed: false,
                error: error?.message || String(error),
            };
            results.push(summary);
            console.log(`FAIL  ${summary.name}: ${summary.error.split('\n')[0]}`);
        }
    }
    return results;
}

export function FormatWorkflowReport(results)
{
    const header = [
        '| Workflow | Pass | Clicks | Menus | View Switches | Notes |',
        '| --- | :---: | :---: | :---: | :---: | --- |',
    ];
    const rows = results.map((row) =>
    {
        const status = row.passed
            ? 'PASS'
            : `FAIL (${row.error})`;
        const noteText = row.notes.join('; ') || '—';
        const cells = [
            row.name,
            status,
            row.clicks,
            row.menus,
            row.viewSwitches,
            noteText,
        ];
        return `| ${cells.join(' | ')} |`;
    });
    return [
        ...header,
        ...rows,
    ].join('\n');
}
