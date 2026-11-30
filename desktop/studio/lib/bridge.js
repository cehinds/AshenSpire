'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Settings = require('./settings');
const Updater = require('./updater');
const Workspace = require('./workspace');

const OPEN_DIRECTORY = 'openDirectory';
const FOLDER_KEYS = { workspace: 'workspace', repo: 'repo' };

function Save(session)
{
    Settings.WriteSettings(session.userDataDir, session.config, session.settings);
}

function IsChannel(session, channel)
{
    return session.config.channels.some((entry) => entry.id === channel);
}

function IsUsableRepo(session)
{
    const folder = session.settings.repoFolder;
    return Boolean(folder) && Workspace.IsRepoFolder(folder, session.config.repoMarkers);
}

function InstalledSnapshotDir(session)
{
    const stored = session.settings.installed.snapshotDir;
    return stored && fs.existsSync(stored) ? stored : session.bundled.snapshotDir;
}

function BaseFilesPath(session)
{
    return path.join(session.userDataDir, session.config.desktop.baseFilesFile);
}

// The workspace's base list is kept apart: a reinstall replaces the bundled snapshot in place.
function WriteBaseFiles(session, fileList)
{
    fs.writeFileSync(
        BaseFilesPath(session),
        `${JSON.stringify(fileList)}
`,
    );
}

function InstalledFiles(session)
{
    const basePath = BaseFilesPath(session);
    if (fs.existsSync(basePath))
    {
        return JSON.parse(fs.readFileSync(basePath, 'utf8'));
    }
    const snapshotDir = InstalledSnapshotDir(session);
    return Workspace.ListSnapshotFiles(snapshotDir, session.config.snapshot.fileList);
}

function CurrentOf(session)
{
    const { version, commit, channel } = session.settings.installed;
    return { version, commit, channel };
}

// The kept-files note outlives the restart: it is handed over once, by the next getInfo.
function TakeLastUpdate(session)
{
    const lastUpdate = session.settings.lastUpdate || null;
    if (lastUpdate)
    {
        session.settings.lastUpdate = null;
        Save(session);
    }
    return lastUpdate;
}

function GetInfo(session)
{
    return {
        ...CurrentOf(session),
        channel: session.settings.channel,
        installedChannel: session.settings.installed.channel,
        channels: session.config.channels.map(({ id, label }) => ({ id, label })),
        mode: session.settings.mode,
        repoFolder: session.settings.repoFolder,
        workspaceFolder: session.paths.workspace,
        shellVersion: session.config.shellVersion,
        lastUpdate: TakeLastUpdate(session),
    };
}

function LatestOf(manifest)
{
    return { version: manifest.version, commit: manifest.commit, builtAt: manifest.builtAt };
}

async function CheckForUpdate(session, channel)
{
    const current = CurrentOf(session);
    if (!IsChannel(session, channel))
    {
        return { status: 'error', current, latest: null, message: `Unknown channel: ${channel}` };
    }
    const fetched = await Updater.FetchManifest(session.config, channel);
    if (fetched.status !== 'ok')
    {
        return { status: 'error', current, latest: null, message: fetched.message };
    }
    const status = Updater.CompareManifest({
        installed: session.settings.installed,
        manifest: fetched.manifest,
        channel,
        shellVersion: session.config.shellVersion,
    });
    return { status, current, latest: LatestOf(fetched.manifest), message: '' };
}

function RemoveOldSnapshot(session, previousDir, newDir)
{
    const snapshotsRoot = session.paths.snapshots;
    const isOurs = previousDir && path.dirname(path.dirname(previousDir)) === snapshotsRoot;
    if (isOurs && previousDir !== newDir)
    {
        fs.rmSync(path.dirname(previousDir), { recursive: true, force: true });
    }
}

function MergeAndRecord(session, manifest, prepared)
{
    const previousDir = InstalledSnapshotDir(session);
    const merged = Workspace.MergeSnapshot({
        workspaceDir: session.paths.workspace,
        oldFiles: InstalledFiles(session),
        newFiles: prepared.fileList,
        newSnapshotDir: prepared.snapshotDir,
        ignore: session.config.workspace.ignore,
        backupPrefix: session.config.desktop.mergeBackupPrefix,
    });
    session.settings.channel = manifest.channel;
    session.settings.installed = {
        version: manifest.version,
        commit: manifest.commit,
        channel: manifest.channel,
        builtAt: manifest.builtAt,
        snapshotDir: prepared.snapshotDir,
    };
    Save(session);
    WriteBaseFiles(session, prepared.fileList);
    RemoveOldSnapshot(session, previousDir, prepared.snapshotDir);
    return merged;
}

async function InstallerFallback(session, channel)
{
    const url = Updater.ReleaseAssetUrl(session.config, channel, session.config.assets.installer);
    await session.shell.openExternal(url);
    return {
        ok: false,
        kept: [],
        message: 'This build needs a newer app. The installer is opening.',
    };
}

function FailedUpdate(message)
{
    return { ok: false, kept: [], message };
}

async function InstallPrepared(session, manifest)
{
    const prepared = await Updater.PrepareSnapshot({
        config: session.config,
        manifest,
        snapshotsDir: session.paths.snapshots,
        installedSnapshotDir: InstalledSnapshotDir(session),
    });
    if (prepared.status !== 'ok')
    {
        return FailedUpdate(prepared.message);
    }
    const merged = MergeAndRecord(session, manifest, prepared);
    session.settings.lastUpdate = {
        kept: merged.kept,
        version: manifest.version,
        channel: manifest.channel,
    };
    Save(session);
    await session.restart();
    return { ok: true, kept: merged.kept, message: `Updated to ${manifest.version}.` };
}

// One manifest is read and used for both the comparison and the install.
async function ApplyUpdateUnguarded(session, channel)
{
    if (!IsChannel(session, channel))
    {
        return FailedUpdate(`Unknown channel: ${channel}`);
    }
    const fetched = await Updater.FetchManifest(session.config, channel);
    if (fetched.status !== 'ok')
    {
        return FailedUpdate(fetched.message);
    }
    const status = Updater.CompareManifest({
        installed: session.settings.installed,
        manifest: fetched.manifest,
        channel,
        shellVersion: session.config.shellVersion,
    });
    if (status === 'shell-required')
    {
        return InstallerFallback(session, channel);
    }
    if (status === 'current')
    {
        return FailedUpdate('Up to date.');
    }
    return InstallPrepared(session, fetched.manifest);
}

const BUSY_MESSAGE = 'Another change is still running.';

// One workspace-changing call at a time: a second update, mode switch or copy is refused.
async function Exclusive(session, busyResult, task)
{
    if (session.operationRunning)
    {
        return { ...busyResult, ok: false, message: BUSY_MESSAGE };
    }
    session.operationRunning = true;
    try
    {
        return await task();
    }
    finally
    {
        session.operationRunning = false;
    }
}

async function ApplyUpdate(session, channel)
{
    try
    {
        return await ApplyUpdateUnguarded(session, channel);
    }
    catch (error)
    {
        return FailedUpdate(`The update did not install: ${error.message}`);
    }
}

function SetChannel(session, channel)
{
    if (!IsChannel(session, channel))
    {
        return { ok: false, channel: session.settings.channel };
    }
    session.settings.channel = channel;
    Save(session);
    return { ok: true, channel };
}

async function ChooseRepoFolder(session)
{
    const picked = await session.dialog.showOpenDialog({ properties: [OPEN_DIRECTORY] });
    const current = session.settings.repoFolder;
    if (picked.canceled || !picked.filePaths.length)
    {
        return { ok: false, repoFolder: current, message: 'No folder chosen.' };
    }
    const folder = picked.filePaths[0];
    if (!Workspace.IsRepoFolder(folder, session.config.repoMarkers))
    {
        return {
            ok: false,
            repoFolder: current,
            message: 'That folder is not an AshenSpire checkout.',
        };
    }
    const changed = folder !== current;
    session.settings.repoFolder = folder;
    Save(session);
    if (changed && session.settings.mode === FOLDER_KEYS.repo)
    {
        await session.restart();
    }
    return { ok: true, repoFolder: folder, message: '' };
}

async function SetMode(session, mode)
{
    if (!session.config.desktop.modes.includes(mode))
    {
        return { ok: false, mode: session.settings.mode, message: `Unknown mode: ${mode}` };
    }
    if (mode === FOLDER_KEYS.repo && !IsUsableRepo(session))
    {
        return { ok: false, mode: session.settings.mode, message: 'Link a repo folder first.' };
    }
    session.settings.mode = mode;
    Save(session);
    await session.restart();
    return { ok: true, mode, message: '' };
}

function CopyMessage(copied, conflicts)
{
    const skipped = conflicts.length ? `, ${conflicts.length} skipped as conflicts` : '';
    return `Copied ${copied.length} files${skipped}.`;
}

function CopyEditsToRepo(session)
{
    if (!IsUsableRepo(session))
    {
        return { ok: false, copied: [], conflicts: [], message: 'Link a repo folder first.' };
    }
    const { copied, conflicts } = Workspace.CopyEditsToRepo({
        workspaceDir: session.paths.workspace,
        repoDir: session.settings.repoFolder,
        baseFiles: InstalledFiles(session),
        ignore: session.config.workspace.ignore,
    });
    return { ok: true, copied, conflicts, message: CopyMessage(copied, conflicts) };
}

async function OpenFolder(session, which)
{
    const folders = { workspace: session.paths.workspace, repo: session.settings.repoFolder };
    const folder = folders[which];
    if (!folder || !fs.existsSync(folder))
    {
        return { ok: false };
    }
    await session.shell.openPath(folder);
    return { ok: true };
}

function Handlers(session)
{
    return {
        getInfo: () => GetInfo(session),
        checkForUpdate: (channel) => CheckForUpdate(session, channel),
        applyUpdate: (channel) =>
            Exclusive(session, { kept: [] }, () => ApplyUpdate(session, channel)),
        setChannel: (channel) => SetChannel(session, channel),
        chooseRepoFolder: () => Exclusive(session, {}, () => ChooseRepoFolder(session)),
        setMode: (mode) => Exclusive(session, {}, () => SetMode(session, mode)),
        copyEditsToRepo: () =>
            Exclusive(session, { copied: [], conflicts: [] }, () => CopyEditsToRepo(session)),
        openFolder: (which) => OpenFolder(session, which),
    };
}

module.exports = {
    Handlers,
    MergeAndRecord,
    WriteBaseFiles,
};
