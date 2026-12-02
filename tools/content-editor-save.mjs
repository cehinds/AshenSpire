// The /__content/ API behind Score Studio's "Game content" tab: read, list, save, check, uses, ship.
// It also finds the uiStrings ids code asks for.
// It answers only on localhost when serve runs with --editor-write; routes live in contentApi.json.
import { ListContentChanges } from './content-editor-changes.mjs';
import { RebuildAfterSave } from './content-editor-build.mjs';
import { RunContentCheck } from './content-editor-check.mjs';
import { ApiMessage, CONTENT_API } from './content-editor-config.mjs';
import { CONTENT_STATUS, ContentError } from './content-editor-error.mjs';
import {
    CreateContentFile,
    ListContentFolder,
    ReadContentFile,
    SaveContentFile,
} from './content-editor-files.mjs';
import { ContentGate } from './content-editor-gate.mjs';
import { ForgetUsage, WhereUsed } from './content-editor-usage.mjs';
import {
    IsFromStudio,
    IsLocalEditorRequest,
    ReadJsonBody,
    Reply,
} from './content-editor-request.mjs';
import { RunShipScript, ShipJob, StartShip } from './content-editor-ship.mjs';
import { ReadStringUsage } from './content-editor-string-usage.mjs';
import triggerConfig from './score-studio/studio/triggerBuilder.json' with { type: 'json' };
import { ReadTriggerCatalog, SaveTriggerReaction } from './trigger-builder-store.mjs';
import { acquire, lockEnv } from './lib/build-lock.mjs';
import { RunPackCardsBuildStep } from './score-studio-pack-cards.mjs';

export const CONTENT_API_PREFIX = CONTENT_API.prefix;

const METHOD_GET = 'GET';
const METHOD_PUT = 'PUT';
const METHOD_POST = 'POST';
const MISSING_FILE_CODE = 'ENOENT';
const { routes } = CONTENT_API;
const GATE = new ContentGate();
const SHIP_JOB = new ShipJob();

const ROUTES = {
    [`${METHOD_GET} ${triggerConfig.route}`]: async (req, root) => ReadTriggerCatalog(root),
    [`${METHOD_POST} ${triggerConfig.route}`]: async (req, root) =>
    {
        const body = await ReadJsonBody(req);
        return GATE.RunCheck(() => SaveTriggerReaction(root, body), 'checkBusy');
    },
    [`${METHOD_GET} ${routes.file}`]: async (req, root, query) =>
    {
        return { text: await ReadContentFile(root, query.get('path')) };
    },
    [`${METHOD_GET} ${routes.list}`]: async (req, root, query) =>
    {
        return { files: await ListContentFolder(root, query.get('folder')) };
    },
    [`${METHOD_GET} ${routes.strings}`]: async (req, root) =>
    {
        return ReadStringUsage(root);
    },
    [`${METHOD_PUT} ${routes.file}`]: async (req, root) =>
    {
        const body = await ReadJsonBody(req);
        const write = body.create === true
            ? () => CreateContentFile(root, body.path, body.text)
            : () => SaveContentFile(
                root,
                body.path,
                body.text,
                body.baseHash,
            );
        return GATE.RunSave(async () =>
        {
            const release = await acquire(root, 'Studio content save');
            try
            {
                const saved = await write();
                ForgetUsage(root, saved.path);
                const runLocked = (steps) =>
                {
                    for (const step of steps)
                    {
                        RunPackCardsBuildStep(root, step.args, {
                            ...process.env,
                            ...lockEnv(release),
                        });
                    }
                    return { ok: true };
                };
                const { rebuilt, error } = RebuildAfterSave(root, saved.path, runLocked);
                return { ...saved, rebuilt, rebuildError: error };
            }
            finally
            {
                release();
            }
        });
    },
    [`${METHOD_GET} ${routes.usage}`]: async (req, root, query) =>
    {
        return { uses: await WhereUsed(root, query.get('id')) };
    },
    [`${METHOD_POST} ${routes.check}`]: async (req, root, query, runCheck) =>
    {
        await ReadJsonBody(req);
        return GATE.RunCheck(() => runCheck(root), 'checkBusy');
    },
    [`${METHOD_GET} ${routes.changes}`]: async (req, root) =>
    {
        return ListContentChanges(root);
    },
    [`${METHOD_GET} ${routes.ship}`]: async (req, root, query) =>
    {
        return SHIP_JOB.Status(Number(query.get('since')) || 0);
    },
    [`${METHOD_POST} ${routes.ship}`]: async (
        req,
        root,
        query,
        runCheck,
        runShip,
    ) =>
    {
        const body = await ReadJsonBody(req);
        return StartShip(SHIP_JOB, GATE, {
            root,
            title: String(body.title || '').trim(),
            runCheck,
            runShip,
        });
    },
};

function errorStatus(error)
{
    if (error instanceof ContentError)
    {
        return error.status;
    }
    return error.code === MISSING_FILE_CODE
        ? CONTENT_STATUS.notFound
        : CONTENT_STATUS.serverError;
}

function refusal(req, editorWrite)
{
    if (!IsLocalEditorRequest(req, editorWrite))
    {
        return 'notLocal';
    }
    return req.method !== METHOD_GET && !IsFromStudio(req)
        ? 'notFromStudio'
        : null;
}

/** Answers one /__content/ request; `runCheck` and `runShip` are replaceable for tests. */
export async function HandleContentRequest(req, res, options)
{
    const {
        root,
        editorWrite,
        runCheck = RunContentCheck,
        runShip = RunShipScript,
    } = options;
    const refused = refusal(req, editorWrite);
    if (refused)
    {
        Reply(res, CONTENT_STATUS.forbidden, { ok: false, error: ApiMessage(refused) });
        return;
    }
    const url = new URL(req.url, `http://${req.headers.host}`);
    const route = ROUTES[`${req.method} ${url.pathname}`];
    if (!route)
    {
        Reply(res, CONTENT_STATUS.notFound, { ok: false, error: ApiMessage('noSuchRoute') });
        return;
    }
    try
    {
        const result = await route(
            req,
            root,
            url.searchParams,
            runCheck,
            runShip,
        );
        Reply(res, CONTENT_STATUS.ok, { ok: true, ...result });
    }
    catch (error)
    {
        const failure = {
            ok: false,
            error: error.message,
            stale: Boolean(error.stale),
        };
        Reply(res, errorStatus(error), failure);
    }
}
