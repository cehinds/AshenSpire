// A Score Studio page whose Game content saves land in a temp copy of the edited files: the
// /__content/ API runs on the temp tree, and every other request is passed to the repo server.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONTENT_API_PREFIX, HandleContentRequest } from '../../tools/content-editor-save.mjs';
import { serve } from '../../tools/serve.mjs';

const LOOPBACK_HOST = 'localhost';
const ANY_PORT = 0;
const HOST_HEADER = 'host';

// Copies `paths` (files or folders) from the repo into a new temp folder and returns it.
function tempTree(repoRoot, paths, prefix)
{
    const root = mkdtempSync(join(tmpdir(), prefix));
    for (const path of paths)
    {
        cpSync(
            join(repoRoot, path),
            join(root, path),
            { recursive: true },
        );
    }
    return root;
}

function forward(req, res, target)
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

/** Starts the repo server and a front server whose content API edits a temp tree. */
// Close stops both servers and removes the temp tree.
export async function StartTempContentServer({ repoRoot, copyPaths, tempPrefix })
{
    const contentRoot = tempTree(repoRoot, copyPaths, tempPrefix);
    const repoServer = await serve({
        root: repoRoot,
        port: ANY_PORT,
        open: false,
        quiet: true,
    });
    const target = new URL(repoServer.url);
    const front = createServer((req, res) =>
    {
        if (req.url.startsWith(CONTENT_API_PREFIX))
        {
            HandleContentRequest(req, res, { root: contentRoot, editorWrite: true });
            return;
        }
        forward(req, res, target);
    });
    const port = await listen(front);
    return {
        contentRoot,
        url: `http://${LOOPBACK_HOST}:${port}/`,
        Close: () =>
        {
            front.close();
            repoServer.server.close();
            rmSync(contentRoot, {
                recursive: true,
                force: true,
            });
        },
    };
}
