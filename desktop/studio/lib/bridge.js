'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Settings = require('./settings');
const { Fill } = require('./template');
const { CleanItemStates } = require('./nativeMenu');
const Updater = require('./updater');
const Workspace = require('./workspace');

const OPEN_DIRECTORY = 'openDirectory';
const FOLDER_KEYS = { workspace: 'workspace', repo: 'repo' };
const KIND = { snapshot: 'snapshot', installer: 'installer' };

// Player-facing words come from studioDesktop.json desktop.messages.
function Message(session, key, tokens = {})
{
    return Fill(session.config.desktop.messages[key], tokens);
}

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
        modes: session.config.desktop.modes,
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
        const message = Message(session, 'unknownChannel', { channel });
        return { status: 'error', current, latest: null, message };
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
        allowDowngrade: session.config.updateCheck.allowDowngrade,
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
        message: Message(session, 'installerOpening'),
    };
}

function FailedUpdate(message)
{
    return { ok: false, kept: [], message };
}

function NoProgress()
{
    return undefined;
}

// Download chunks arrive far faster than the page needs; a change of stage always passes.
function ThrottledEmitter(session, kind)
{
    const send = session.emitProgress || NoProgress;
    const minIntervalMs = session.config.updateCheck.progressMinIntervalMs;
    let lastStage = '';
    let lastSentAt = 0;
    return (event) =>
    {
        const now = Date.now();
        const isDone = event.totalBytes > 0 && event.receivedBytes >= event.totalBytes;
        const isDue = event.stage !== lastStage || isDone || now - lastSentAt >= minIntervalMs;
        if (!isDue)
        {
            return;
        }
        lastStage = event.stage;
        lastSentAt = now;
        send({ kind, ...event });
    };
}

async function InstallPrepared(session, manifest, options = {})
{
    const emit = ThrottledEmitter(session, KIND.snapshot);
    const prepared = await Updater.PrepareSnapshot({
        config: session.config,
        manifest,
        snapshotsDir: session.paths.snapshots,
        installedSnapshotDir: InstalledSnapshotDir(session),
        onProgress: emit,
    });
    if (prepared.status !== 'ok')
    {
        return FailedUpdate(prepared.message);
    }
    emit({ stage: Updater.STAGE.installing });
    const merged = MergeAndRecord(session, manifest, prepared);
    session.settings.lastUpdate = {
        kept: merged.kept,
        version: manifest.version,
        channel: manifest.channel,
    };
    Save(session);
    if (!options.deferRestart)
    {
        await session.restart();
    }
    return {
        ok: true,
        kept: merged.kept,
        version: manifest.version,
        message: Message(session, 'updatedTo', { version: manifest.version }),
    };
}

// One manifest is read and used for both the comparison and the install.
async function ApplyUpdateUnguarded(session, channel, options = {})
{
    if (!IsChannel(session, channel))
    {
        return FailedUpdate(Message(session, 'unknownChannel', { channel }));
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
        allowDowngrade: session.config.updateCheck.allowDowngrade,
    });
    if (status === 'shell-required')
    {
        return options.deferRestart
            ? { ...FailedUpdate(Message(session, 'installerNeeded')), shellRequired: true }
            : InstallerFallback(session, channel);
    }
    if (status === 'current')
    {
        return FailedUpdate(Message(session, 'upToDate'));
    }
    return InstallPrepared(session, fetched.manifest, options);
}

// One workspace-changing call at a time: a second update, mode switch or copy is refused.
async function Exclusive(session, busyResult, task)
{
    if (session.operationRunning)
    {
        return { ...busyResult, ok: false, message: Message(session, 'busy') };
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

async function ApplyUpdate(session, channel, options = {})
{
    try
    {
        return await ApplyUpdateUnguarded(session, channel, options);
    }
    catch (error)
    {
        return FailedUpdate(Message(session, 'updateFailed', { error: error.message }));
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
        return { ok: false, repoFolder: current, message: Message(session, 'noFolder') };
    }
    const folder = picked.filePaths[0];
    if (!Workspace.IsRepoFolder(folder, session.config.repoMarkers))
    {
        return {
            ok: false,
            repoFolder: current,
            message: Message(session, 'notCheckout'),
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
        const message = Message(session, 'unknownMode', { mode });
        return { ok: false, mode: session.settings.mode, message };
    }
    if (mode === FOLDER_KEYS.repo && !IsUsableRepo(session))
    {
        return { ok: false, mode: session.settings.mode, message: Message(session, 'linkFirst') };
    }
    session.settings.mode = mode;
    Save(session);
    await session.restart();
    return { ok: true, mode, message: '' };
}

function CopyMessage(session, copied, conflicts)
{
    const skipped = conflicts.length
        ? Message(session, 'copySkipped', { conflicts: conflicts.length })
        : '';
    return Message(session, 'copied', { copied: copied.length, skipped });
}

function CopyEditsToRepo(session)
{
    if (!IsUsableRepo(session))
    {
        return { ok: false, copied: [], conflicts: [], message: Message(session, 'linkFirst') };
    }
    const { copied, conflicts } = Workspace.CopyEditsToRepo({
        workspaceDir: session.paths.workspace,
        repoDir: session.settings.repoFolder,
        baseFiles: InstalledFiles(session),
        ignore: session.config.workspace.ignore,
    });
    return { ok: true, copied, conflicts, message: CopyMessage(session, copied, conflicts) };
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

function InstallerPath(session)
{
    const { desktop, assets } = session.config;
    return path.join(session.userDataDir, desktop.installerDownloadFolder, assets.installer);
}

// The release manifest vouches for the installer; it is checked before the app will run it.
async function VerifiedInstaller(session, channel)
{
    const fetched = await Updater.FetchManifest(session.config, channel);
    if (fetched.status !== 'ok')
    {
        return { message: fetched.message };
    }
    const { installer } = fetched.manifest;
    return installer
        ? { installer }
        : { message: Message(session, 'installerUnlisted') };
}

async function DownloadInstaller(session, channel)
{
    session.installerFile = '';
    if (!IsChannel(session, channel))
    {
        return { ok: false, message: Message(session, 'unknownChannel', { channel }) };
    }
    const emit = ThrottledEmitter(session, KIND.installer);
    const target = InstallerPath(session);
    const url = Updater.ReleaseAssetUrl(session.config, channel, session.config.assets.installer);
    try
    {
        const listed = await VerifiedInstaller(session, channel);
        if (!listed.installer)
        {
            return { ok: false, message: listed.message };
        }
        fs.rmSync(path.dirname(target), { recursive: true, force: true });
        await Updater.DownloadAsset(
            url,
            target,
            session.config.updateCheck.downloadTimeoutMs,
            fetch,
            (counts) => emit({ stage: Updater.STAGE.downloading, ...counts }),
        );
        const { sha256, bytes } = listed.installer;
        if (!Updater.VerifyArchive(target, sha256, bytes))
        {
            fs.rmSync(path.dirname(target), { recursive: true, force: true });
            return { ok: false, message: Message(session, 'installerCorrupt') };
        }
        session.installerFile = target;
        return { ok: true, message: '' };
    }
    catch (error)
    {
        fs.rmSync(path.dirname(target), { recursive: true, force: true });
        const message = Message(session, 'installerFailed', { error: error.message });
        return { ok: false, message };
    }
}

// The downloaded installer opens, then the app quits so the installer can replace its files.
async function RunInstaller(session)
{
    const file = session.installerFile;
    if (!file || !fs.existsSync(file))
    {
        return { ok: false, message: Message(session, 'noInstaller') };
    }
    const failure = await session.shell.openPath(file);
    if (failure)
    {
        return { ok: false, message: failure };
    }
    session.quit();
    return { ok: true, message: '' };
}

async function RestartStudio(session)
{
    await session.restart();
    return { ok: true };
}

// The page's hidden and disabled entries, kept for the next native menu build.
function ReportMenuState(session, reported)
{
    session.menuState = CleanItemStates(reported);
    return { ok: true };
}

// The page's project name, trimmed to the configured length, for the window title.
function ReportWindowTitle(session, label)
{
    const limit = session.config.desktop.window.maxProjectLabelLength;
    session.projectLabel = String(label ?? '').slice(0, limit);
    if (session.refreshTitle)
    {
        session.refreshTitle();
    }
    return { ok: true };
}

function Handlers(session)
{
    return {
        getInfo: () => GetInfo(session),
        checkForUpdate: (channel) => CheckForUpdate(session, channel),
        applyUpdate: (channel) =>
            Exclusive(session, { kept: [] }, () => ApplyUpdate(session, channel)),
        installUpdate: (channel) =>
            Exclusive(
                session,
                { kept: [] },
                () => ApplyUpdate(session, channel, { deferRestart: true }),
            ),
        restartStudio: () => Exclusive(session, {}, () => RestartStudio(session)),
        downloadInstaller: (channel) =>
            Exclusive(session, {}, () => DownloadInstaller(session, channel)),
        runInstaller: () => Exclusive(session, {}, () => RunInstaller(session)),
        reportMenuState: (reported) => ReportMenuState(session, reported),
        reportWindowTitle: (label) => ReportWindowTitle(session, label),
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
