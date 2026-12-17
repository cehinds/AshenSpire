// The folder chooser route: refusals, the one-at-a-time rule, the command it builds and how it
// reads the dialog's answer. spawn is always a stub, so no real dialog opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import {
    createServer,
    request,
} from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fixture from './fixtures/choose-folder.json' with { type: 'json' };
import config from '../tools/score-studio/studio/chooseFolder.json' with { type: 'json' };
import {
    BuildPickerCommand,
    HandleChooseFolderRequest,
    InitialFolder,
    RunPicker,
} from '../tools/studio-choose-folder.mjs';

function fakeResponse()
{
    const seen = {};
    return {
        seen,
        writeHead(status)
        {
            seen.status = status;
        },
        end(text)
        {
            seen.body = JSON.parse(text);
        },
    };
}

function fakeSpawn(output, code)
{
    const calls = [];
    const spawn = (command, args, options) =>
    {
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        calls.push({
            command,
            args,
            options,
        });
        setImmediate(() =>
        {
            child.stdout.emit(fixture.events.data, Buffer.from(output));
            child.emit(fixture.events.close, code, null);
        });
        return child;
    };
    return {
        spawn,
        calls,
    };
}

function listen(context)
{
    const server = createServer((req, res) => HandleChooseFolderRequest(req, res, context));
    return new Promise((resolveStarted) =>
    {
        server.listen(0, fixture.loopback, () => resolveStarted(server));
    });
}

function send(server, overrides = {})
{
    const { port } = server.address();
    const host = `${fixture.loopback}${fixture.portMarker}${port}`;
    const headers = {
        [fixture.headers.origin]: `${fixture.scheme}${host}`,
        [fixture.headers.contentType]: fixture.jsonType,
        ...overrides.headers,
    };
    return new Promise((resolveSent) =>
    {
        const req = request({
            host: fixture.loopback,
            port,
            path: fixture.path,
            method: overrides.method ?? fixture.post,
            headers,
        }, (res) =>
        {
            const chunks = [];
            res.on(fixture.events.data, (chunk) => chunks.push(chunk));
            res.on(fixture.events.end, () => resolveSent({
                status: res.statusCode,
                body: JSON.parse(Buffer.concat(chunks).toString(fixture.tempEncoding)),
            }));
        });
        req.end(JSON.stringify(fixture.bodies.empty));
    });
}

function withServer(context, run)
{
    return async () =>
    {
        const server = await listen(context);
        try
        {
            await run(server);
        }
        finally
        {
            server.close();
        }
    };
}

test(fixture.names.nonLoopback, async () =>
{
    const res = fakeResponse();
    const req = {
        socket: { remoteAddress: fixture.remoteAddress },
        headers: { host: fixture.host },
        method: fixture.post,
    };
    await HandleChooseFolderRequest(req, res, { editorWrite: true });
    assert.equal(res.seen.status, fixture.status.forbidden);
    assert.equal(res.seen.body.ok, false);
});

test(fixture.names.noEditorWrite, withServer({ editorWrite: false }, async (server) =>
{
    const answer = await send(server);
    assert.equal(answer.status, fixture.status.forbidden);
    assert.equal(answer.body.error, config.messages.needsEditorWrite);
}));

test(fixture.names.crossOrigin, withServer(
    {
        editorWrite: true,
        pick: async () => assert.fail(),
    },
    async (server) =>
    {
        const answer = await send(server, {
            headers: { [fixture.headers.origin]: fixture.foreignOrigin },
        });
        assert.equal(answer.status, fixture.status.methodNotAllowed);
    },
));

test(fixture.names.notJson, withServer(
    {
        editorWrite: true,
        pick: async () => assert.fail(),
    },
    async (server) =>
    {
        const answer = await send(server, {
            headers: { [fixture.headers.contentType]: fixture.textType },
        });
        assert.equal(answer.status, fixture.status.methodNotAllowed);
    },
));

test(fixture.names.busy, async () =>
{
    let release;
    const gate = new Promise((resolveGate) =>
    {
        release = resolveGate;
    });
    let opened;
    const entered = new Promise((resolveEntered) =>
    {
        opened = resolveEntered;
    });
    const pick = async () =>
    {
        opened();
        await gate;
        return {
            ok: true,
            path: fixture.chosenPath,
        };
    };
    const server = await listen({
        editorWrite: true,
        pick,
    });
    try
    {
        const first = send(server);
        await entered;
        const second = await send(server);
        assert.equal(second.status, fixture.status.conflict);
        assert.equal(second.body.error, config.messages.busy);
        release();
        assert.equal((await first).status, fixture.status.ok);
    }
    finally
    {
        server.close();
    }
});

test(fixture.names.chosen, withServer(
    {
        editorWrite: true,
        pick: async () => ({
            ok: true,
            path: fixture.chosenPath,
        }),
    },
    async (server) =>
    {
        const answer = await send(server);
        assert.equal(answer.status, fixture.status.ok);
        assert.equal(answer.body.path, fixture.chosenPath);
    },
));

test(fixture.names.cancelled, withServer(
    {
        editorWrite: true,
        spawn: fakeSpawn(fixture.output.blank, fixture.exit.ok).spawn,
        platform: fixture.winPlatform,
    },
    async (server) =>
    {
        const answer = await send(server);
        assert.equal(answer.body.ok, false);
        assert.equal(answer.body.cancelled, true);
    },
));

test(fixture.names.unsupported, withServer(
    {
        editorWrite: true,
        platform: fixture.otherPlatform,
    },
    async (server) =>
    {
        const answer = await send(server);
        assert.equal(answer.status, fixture.status.notSupported);
        assert.equal(answer.body.error, config.messages.notSupported);
    },
));

test(fixture.names.command, () =>
{
    const { command, args, env } = BuildPickerCommand(fixture.chosenPath, {});
    assert.equal(command, config.picker.command);
    assert.ok(Array.isArray(args));
    assert.ok(args.every((arg) => !arg.includes(fixture.chosenPath)));
    assert.equal(env[config.picker.startVariable], fixture.chosenPath);
});

test(fixture.names.runs, async () =>
{
    const stub = fakeSpawn(fixture.output.withNewline, fixture.exit.ok);
    const answer = await RunPicker(fixture.chosenPath, {
        spawn: stub.spawn,
        platform: fixture.winPlatform,
    });
    assert.equal(answer.path, fixture.chosenPath);
    const [call] = stub.calls;
    assert.equal(call.options.shell, false);
    assert.equal(call.options.timeout, config.picker.timeoutMs);
    assert.equal(call.options.env[config.picker.startVariable], fixture.chosenPath);
});

test(fixture.names.failedExit, async () =>
{
    const stub = fakeSpawn(fixture.output.blank, fixture.exit.failed);
    await assert.rejects(
        RunPicker(fixture.chosenPath, {
            spawn: stub.spawn,
            platform: fixture.winPlatform,
        }),
        (error) => error.status === fixture.status.serverError,
    );
});

test(fixture.names.initial, () =>
{
    const folder = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    const file = join(folder, fixture.fileName);
    writeFileSync(file, fixture.fileText, fixture.tempEncoding);
    try
    {
        assert.equal(InitialFolder(folder), folder);
        assert.equal(InitialFolder(file), '');
        assert.equal(InitialFolder(fixture.relativePath), '');
        assert.equal(InitialFolder(join(folder, fixture.missingName)), '');
        assert.equal(InitialFolder(`${folder}${fixture.nulPath}`), '');
        assert.equal(InitialFolder(undefined), '');
    }
    finally
    {
        rmSync(folder, {
            recursive: true,
            force: true,
        });
    }
});
