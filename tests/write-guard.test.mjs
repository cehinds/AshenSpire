// The write guard: repo-relative paths only, no link on the way, inside the allowlist, and write
// routes that answer only a loopback socket naming a localhost Host.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import {
    AssertWritable,
    GuardedWritePath,
    IsLocalRequest,
    WriteGuardSettings,
} from '../tools/lib/writeGuard.mjs';
import { serve } from '../tools/serve.mjs';
import { StudioSaveEndpoint } from '../tools/score-studio/studioSaveFiles.js';
import { ProjectEndpoint } from '../tools/score-studio/projects/projectFormat.js';
import { DeployEndpointPaths } from '../tools/studio-deploy-routes.mjs';
import { CONTENT_API_PREFIX } from '../tools/content-editor-save.mjs';
import fixture from './fixtures/write-guard.json' with { type: 'json' };

const NAME = fixture.testName;

const scratch = mkdtempSync(join(
    tmpdir(),
    fixture.tempPrefix,
));
const root = join(
    scratch,
    fixture.repoFolder,
);
const enforce = {
    root,
    mode: fixture.modes.enforce,
    label: fixture.label,
};

function inRoot(relativePath)
{
    return resolve(
        root,
        relativePath,
    );
}

function writeText(relativePath, text = fixture.fileText)
{
    const target = join(
        scratch,
        relativePath,
    );
    mkdirSync(
        dirname(target),
        { recursive: true },
    );
    writeFileSync(
        target,
        text,
    );
    return target;
}

function writeRepoJson(relativePath, value)
{
    writeText(
        join(
            fixture.repoFolder,
            relativePath,
        ),
        JSON.stringify(value),
    );
}

// Junctions need no privilege on Windows; a file link may, so its test skips when refused.
function linkOrSkip(
    context,
    target,
    linkPath,
    type,
)
{
    try
    {
        symlinkSync(
            target,
            join(
                root,
                linkPath,
            ),
            type,
        );
        return true;
    }
    catch (error)
    {
        if (!fixture.links.noPermissionCodes.includes(error.code))
        {
            throw error;
        }
        context.skip(error.code);
        return false;
    }
}

function refuses(requestedPath)
{
    assert.throws(
        () =>
        {
            AssertWritable(
                requestedPath,
                fixture.allowedRoots,
                enforce,
            );
        },
        Error,
        requestedPath,
    );
}

function fakeRequest(remoteAddress, host)
{
    return {
        socket: {
            remoteAddress,
        },
        headers: {
            host,
        },
    };
}

function sendWithHost(port, route)
{
    return new Promise((done, fail) =>
    {
        const outgoing = request(
            {
                host: fixture.server.loopbackBind,
                port,
                agent: false,
                method: route.method,
                path: route.path,
                headers: {
                    [fixture.server.headers.host]: fixture.server.nonLocalHost,
                    [fixture.server.headers.contentType]: fixture.server.contentType,
                },
            },
            (response) =>
            {
                response.resume();
                response.on(
                    fixture.server.events.end,
                    () =>
                    {
                        done(response.statusCode);
                    },
                );
            },
        );
        outgoing.on(
            fixture.server.events.error,
            fail,
        );
        outgoing.end(fixture.server.body);
    });
}

for (const folder of fixture.folders)
{
    mkdirSync(
        join(
            root,
            folder,
        ),
        { recursive: true },
    );
}
mkdirSync(
    join(
        scratch,
        fixture.outsideFolder,
    ),
    { recursive: true },
);
writeText(fixture.links.outsideFile);

after(() =>
{
    rmSync(
        scratch,
        {
            recursive: true,
            force: true,
        },
    );
});

test(NAME.allowed, () =>
{
    for (const relativePath of Object.values(fixture.allowed))
    {
        assert.equal(
            AssertWritable(
                relativePath,
                fixture.allowedRoots,
                enforce,
            ),
            inRoot(relativePath),
        );
    }
});

test(NAME.absoluteInside, () =>
{
    const absolutePath = inRoot(fixture.allowed.file);

    assert.equal(
        AssertWritable(
            absolutePath,
            fixture.allowedRoots,
            enforce,
        ),
        absolutePath,
    );
});

test(NAME.refused, () =>
{
    for (const relativePath of Object.values(fixture.refused))
    {
        refuses(relativePath);
    }
});

test(NAME.absoluteOutside, () =>
{
    refuses(join(
        scratch,
        fixture.links.outsideFile,
    ));
});

test(NAME.folderLink, (context) =>
{
    const outside = join(
        scratch,
        fixture.outsideFolder,
    );

    if (
        !linkOrSkip(
            context,
            outside,
            fixture.links.folderLink,
            fixture.links.junctionType,
        )
    )
    {
        return;
    }

    refuses(fixture.links.fileInFolderLink);
});

test(NAME.fileLink, (context) =>
{
    const outsideFile = join(
        scratch,
        fixture.links.outsideFile,
    );

    if (
        !linkOrSkip(
            context,
            outsideFile,
            fixture.links.fileLink,
            fixture.links.fileType,
        )
    )
    {
        return;
    }

    refuses(fixture.links.fileLink);
});

test(NAME.danglingLink, (context) =>
{
    const missing = join(
        scratch,
        fixture.links.danglingTarget,
    );

    if (
        !linkOrSkip(
            context,
            missing,
            fixture.links.danglingLink,
            fixture.links.junctionType,
        )
    )
    {
        return;
    }

    refuses(fixture.links.danglingLink);
});

test(NAME.warnMode, () =>
{
    const warnings = [];
    const target = AssertWritable(
        fixture.refused.insideButNotAllowed,
        fixture.allowedRoots,
        {
            ...enforce,
            mode: fixture.modes.warn,
            warn: (line) =>
            {
                warnings.push(line);
            },
        },
    );

    assert.equal(
        target,
        inRoot(fixture.refused.insideButNotAllowed),
    );
    assert.equal(
        warnings.length,
        1,
    );
    assert.match(
        warnings[0],
        new RegExp(fixture.label),
    );
});

test(NAME.badRoots, () =>
{
    for (const badRoot of fixture.badRoots)
    {
        for (const mode of Object.values(fixture.modes))
        {
            assert.throws(
                () =>
                {
                    AssertWritable(
                        fixture.allowed.file,
                        [badRoot],
                        {
                            ...enforce,
                            mode,
                        },
                    );
                },
                Error,
                badRoot,
            );
        }
    }
});

function writeSettingsFiles()
{
    const { settings } = fixture;

    writeRepoJson(
        settings.activeGameFile,
        settings.activeGame,
    );
    writeRepoJson(
        settings.gameFile,
        settings.game,
    );
    writeRepoJson(
        settings.appsettingsFile,
        settings.appsettings,
    );
    writeRepoJson(
        settings.appsettingsLocalFile,
        settings.appsettingsLocal,
    );
}

test(NAME.settings, () =>
{
    const { settings } = fixture;

    writeSettingsFiles();

    const loaded = WriteGuardSettings(root);
    assert.equal(
        loaded.mode,
        settings.expectedMode,
    );
    assert.deepEqual(
        loaded.allowedRoots.map(inRoot),
        fixture.allowedRoots.map(inRoot),
    );

    const pathOf = GuardedWritePath(
        root,
        fixture.label,
    );

    assert.equal(
        pathOf(fixture.allowed.projectFile),
        inRoot(fixture.allowed.projectFile),
    );
    assert.throws(() =>
    {
        pathOf(fixture.refused.insideButNotAllowed);
    });
});

test(NAME.gameRootEscape, () =>
{
    const { settings } = fixture;

    for (const gameRoot of settings.gameEscapes)
    {
        writeRepoJson(
            settings.gameFile,
            {
                studio: {
                    writableRoots: [gameRoot],
                },
            },
        );
        assert.throws(
            () =>
            {
                WriteGuardSettings(root);
            },
            Error,
            gameRoot,
        );
    }
    writeRepoJson(
        settings.gameFile,
        settings.game,
    );
});

test(NAME.badMode, () =>
{
    const { settings } = fixture;

    writeRepoJson(
        settings.appsettingsLocalFile,
        {
            implementations: {
                [Object.keys(settings.appsettings.implementations)[0]]: settings.badMode,
            },
        },
    );

    assert.throws(() =>
    {
        WriteGuardSettings(root);
    });
    writeRepoJson(
        settings.appsettingsLocalFile,
        settings.appsettingsLocal,
    );
});

test(NAME.repoAllowlist, () =>
{
    const settings = WriteGuardSettings();

    assert.ok(Object.values(fixture.modes).includes(settings.mode));
    assert.ok(settings.allowedRoots.length > 0);
    for (const relativePath of fixture.repoWriteTargets)
    {
        AssertWritable(
            relativePath,
            settings.allowedRoots,
            { mode: fixture.modes.enforce },
        );
    }
    for (const relativePath of fixture.repoRefused)
    {
        assert.throws(
            () =>
            {
                AssertWritable(
                    relativePath,
                    settings.allowedRoots,
                    { mode: fixture.modes.enforce },
                );
            },
            Error,
            relativePath,
        );
    }
});

test(NAME.localRequest, () =>
{
    const { requests } = fixture;

    for (const remoteAddress of requests.loopbackAddresses)
    {
        for (const host of requests.localHosts)
        {
            assert.equal(
                IsLocalRequest(fakeRequest(remoteAddress, host)),
                true,
            );
        }
        for (const host of requests.nonLocalHosts)
        {
            assert.equal(
                IsLocalRequest(fakeRequest(remoteAddress, host)),
                false,
                host,
            );
        }
    }
    for (const remoteAddress of requests.remoteAddresses)
    {
        assert.equal(
            IsLocalRequest(fakeRequest(remoteAddress, requests.localHosts[0])),
            false,
            remoteAddress,
        );
    }
});

// The inline write routes from the fixture plus the endpoints their own modules name.
function writeRoutes()
{
    const { methods } = fixture.server;

    return [
        ...fixture.server.routes,
        {
            method: methods.post,
            path: StudioSaveEndpoint,
        },
        {
            method: methods.post,
            path: ProjectEndpoint,
        },
        {
            method: methods.del,
            path: ProjectEndpoint,
        },
        {
            method: methods.post,
            path: CONTENT_API_PREFIX,
        },
        ...DeployEndpointPaths.map((path) =>
        {
            return {
                method: methods.post,
                path,
            };
        }),
    ];
}

test(NAME.serverRoutes, async () =>
{
    const routes = writeRoutes();
    const running = await serve({
        root,
        port: 0,
        open: false,
        quiet: true,
        editorWrite: true,
    });

    try
    {
        assert.equal(
            running.server.address().address,
            fixture.server.loopbackBind,
        );
        for (const route of routes)
        {
            assert.equal(
                await sendWithHost(running.port, route),
                fixture.server.forbidden,
                route.path,
            );
        }
    }
    finally
    {
        await new Promise((done) =>
        {
            running.server.close(done);
        });
    }
});
