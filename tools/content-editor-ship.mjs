// Ship from Score Studio: checks the game data, then runs the owner ship script and keeps its
// output so the Studio can poll it. One ship runs at a time, and saves wait until it ends.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { ApiMessage, CONTENT_API } from './content-editor-config.mjs';
import { CONTENT_STATUS, ContentError } from './content-editor-error.mjs';
import { OWNER_TOOLS } from './owner/ownerSteps.mjs';

const SHIP = CONTENT_API.ship;
const FLAG_PREFIX = OWNER_TOOLS.flags.prefix;
const PULL_URL = new RegExp(SHIP.pullUrlPattern);
const NEWLINE = '\n';
const EXIT_OK = 0;
const EXIT_NOT_STARTED = -1;
const PROCESS_EVENTS = {
    error: 'error',
    close: 'close',
    line: 'line',
};
const IGNORED_INPUT = 'ignore';
const PIPED_OUTPUT = 'pipe';

/** The state of the latest ship: its output lines, whether it finished, and its PR link. */
export class ShipJob
{
    constructor()
    {
        this.running = false;
        this.finished = false;
        this.ok = false;
        this.url = null;
        this.lines = [];
    }

    Begin()
    {
        this.running = true;
        this.finished = false;
        this.ok = false;
        this.url = null;
        this.lines = [];
    }

    Log(text)
    {
        for (const line of String(text).split(NEWLINE))
        {
            this.lines.push(line);
            this.url ??= PULL_URL.exec(line)?.[0] ?? null;
        }
    }

    Finish(ok)
    {
        this.running = false;
        this.finished = true;
        this.ok = ok;
    }

    /** The job state with the lines from index `since` on; `next` is where the next poll starts. */
    Status(since = 0)
    {
        const start = Math.max(0, Math.min(since, this.lines.length));
        return {
            running: this.running,
            finished: this.finished,
            ok: this.ok,
            url: this.url,
            lines: this.lines.slice(start),
            next: this.lines.length,
        };
    }
}

// ship.mjs reads any word starting with the flag prefix as a flag, so a title never starts with it.
function plainTitle(title)
{
    let plain = String(title || '').trim();
    while (plain.startsWith(FLAG_PREFIX))
    {
        plain = plain.slice(FLAG_PREFIX.length).trim();
    }
    return plain;
}

// The QA sandbox sets the dry-run variable so a browser test can never push or open a PR.
function shipArguments(root, title)
{
    const dryRun = process.env[SHIP.dryRunVariable]
        ? [SHIP.dryRunFlag]
        : [];
    const shownTitle = plainTitle(title);
    const titleWords = shownTitle
        ? [shownTitle]
        : [];
    return [
        resolve(root, SHIP.script),
        ...dryRun,
        ...titleWords,
    ];
}

function followLines(stream, onLine)
{
    createInterface({ input: stream }).on(PROCESS_EVENTS.line, onLine);
}

/** Runs tools/owner/ship.mjs in `root`; resolves to its exit code once its output is read. */
export function RunShipScript(
    root,
    title,
    onLine,
)
{
    const args = shipArguments(root, title);
    const child = spawn(process.execPath, args, {
        cwd: root,
        env: {
            ...process.env,
            ...SHIP.environment,
        },
        stdio: [
            IGNORED_INPUT,
            PIPED_OUTPUT,
            PIPED_OUTPUT,
        ],
    });
    followLines(child.stdout, onLine);
    followLines(child.stderr, onLine);
    return new Promise((resolvePromise) =>
    {
        child.once(PROCESS_EVENTS.error, (error) =>
        {
            onLine(ApiMessage('shipCouldNotStart', { error: error.message }));
            resolvePromise(EXIT_NOT_STARTED);
        });
        child.once(PROCESS_EVENTS.close, (code) => resolvePromise(code ?? EXIT_NOT_STARTED));
    });
}

async function checkThenShip(job, request)
{
    job.Log(ApiMessage('shipChecking'));
    const check = await request.runCheck(request.root);
    check.lines.filter(Boolean).forEach((line) => job.Log(line));
    if (!check.ok)
    {
        job.Log(ApiMessage('shipCheckFailed'));
        return false;
    }
    job.Log(ApiMessage('shipStarting'));
    const code = await request.runShip(
        request.root,
        request.title,
        (line) => job.Log(line),
    );
    if (code !== EXIT_OK)
    {
        job.Log(ApiMessage('shipFailed', { code }));
        return false;
    }
    return true;
}

function refusalOf(job, gate)
{
    if (job.running)
    {
        return 'shipBusy';
    }
    if (gate.IsChecking())
    {
        return 'checkBusy';
    }
    return gate.HasSavesInFlight()
        ? 'savePending'
        : null;
}

/** Starts a ship through the gate and answers at once; poll ShipJob.Status for its output. */
export function StartShip(
    job,
    gate,
    request,
)
{
    const refused = refusalOf(job, gate);
    if (refused)
    {
        throw new ContentError(CONTENT_STATUS.conflict, ApiMessage(refused));
    }
    job.Begin();
    const shipping = gate.RunCheck(() => checkThenShip(job, request), 'checkBusy');
    shipping.then(
        (ok) => job.Finish(ok),
        (error) =>
        {
            job.Log(error.message);
            job.Finish(false);
        },
    );
    return job.Status();
}
