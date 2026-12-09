'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {
    app,
    BrowserWindow,
    dialog,
    ipcMain,
    Menu,
    shell,
} = require('electron');
const config = require('./studioDesktop.json');
const {
    Handlers,
    MergeAndRecord,
    WriteBaseFiles,
} = require('./lib/bridge');
const NativeMenu = require('./lib/nativeMenu');
const Server = require('./lib/server');
const Settings = require('./lib/settings');
const Workspace = require('./lib/workspace');
const { ServeStableOrigin } = require('./lib/stableOrigin');
const { WindowTitle } = require('./lib/windowTitle');

const MODE_REPO = 'repo';
const BLANK_PAGE = 'about:blank';
const ABORTED_LOAD = 'ERR_ABORTED';
const STABLE_ORIGIN = `http://localhost:${config.server.port}`;

let mainWindow = null;
const pageWindows = new Set();
let session = null;

function ReadBundledManifest(snapshotDir)
{
    const manifestPath = path.join(path.dirname(snapshotDir), config.assets.manifest);
    try
    {
        return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    }
    catch
    {
        return null;
    }
}

function BundledSnapshot()
{
    const override = process.env[config.desktop.snapshotDirEnv];
    const snapshotDir = override
        || path.join(path.dirname(process.execPath), config.snapshot.folder);
    return {
        snapshotDir,
        manifest: ReadBundledManifest(snapshotDir),
    };
}

function BuildSession()
{
    const userDataDir = app.getPath('userData');
    return {
        config,
        userDataDir,
        settings: Settings.ReadSettings(userDataDir, config),
        bundled: BundledSnapshot(),
        paths: {
            workspace: path.join(userDataDir, config.desktop.workspaceFolder),
            snapshots: path.join(userDataDir, config.desktop.snapshotsFolder),
        },
        dialog,
        shell,
        restart: RestartAndReload,
        quit: () => app.quit(),
        refreshTitle: () => RefreshTitle(),
        emitProgress: (event) => SendToPage('updateProgress', event),
    };
}

function RecordBundled(manifest)
{
    const { snapshotDir } = session.bundled;
    const known = manifest || {};
    session.settings.channel = known.channel || session.settings.channel;
    session.settings.installed = {
        version: known.version || '',
        commit: known.commit || '',
        channel: session.settings.channel,
        builtAt: known.builtAt || '',
        snapshotDir,
    };
    Settings.WriteSettings(session.userDataDir, config, session.settings);
}

function BundledIsNewer(manifest)
{
    const { installed } = session.settings;
    if (!manifest || manifest.commit === installed.commit)
    {
        return false;
    }
    return !installed.builtAt || manifest.builtAt > installed.builtAt;
}

function RecordBundledCommit(manifest)
{
    session.settings.bundledCommit = manifest ? manifest.commit : '';
    Settings.WriteSettings(session.userDataDir, config, session.settings);
}

// Only a newly run installer merges its snapshot in (keeping the user's edits); an
// in-app update to another build is not undone by the older bundled one on the next launch.
function SyncBundledSnapshot()
{
    const { workspace } = session.paths;
    const { snapshotDir, manifest } = session.bundled;
    const isNewInstaller = Boolean(manifest) && manifest.commit !== session.settings.bundledCommit;
    const fileList = Workspace.ListSnapshotFiles(snapshotDir, config.snapshot.fileList);
    if (!Workspace.IsRepoFolder(workspace, config.repoMarkers))
    {
        Workspace.SeedWorkspace(snapshotDir, fileList, workspace);
        RecordBundled(manifest);
        WriteBaseFiles(session, fileList);
        RecordBundledCommit(manifest);
        return;
    }
    if (isNewInstaller && BundledIsNewer(manifest))
    {
        MergeAndRecord(session, manifest, { snapshotDir, fileList });
    }
    RecordBundledCommit(manifest);
}

function ActiveRoot()
{
    const { mode, repoFolder } = session.settings;
    const repoOk = mode === MODE_REPO && Workspace.IsRepoFolder(repoFolder, config.repoMarkers);
    if (mode === MODE_REPO && !repoOk)
    {
        console.error('Repo mode needs a valid linked folder; using the workspace.');
    }
    return repoOk ? repoFolder : session.paths.workspace;
}

// A newer navigation (such as the art reload) aborts the one in flight; that is not a failure.
async function LoadPage(window, url)
{
    try
    {
        await window.loadURL(url);
    }
    catch (error)
    {
        if (error.code !== ABORTED_LOAD)
        {
            throw error;
        }
    }
}

// First-run art arrives after the Studio has drawn; drafts survive the reload.
function ReloadOntoNewArt(root, downloaded)
{
    if (!downloaded || !mainWindow || session.activeRoot !== root)
    {
        return;
    }
    mainWindow.webContents.reload();
}

async function StartStudio()
{
    const root = ActiveRoot();
    if (root === session.paths.workspace)
    {
        Server.FetchArtInBackground(root, config).then(({ downloaded }) =>
        {
            ReloadOntoNewArt(root, downloaded);
        });
    }
    const started = await Server.StartServer(root, config);
    const startedUrl = new URL(started.url);
    session.serverOrigin = startedUrl.origin;
    session.origin = STABLE_ORIGIN;
    session.activeRoot = root;
    return STABLE_ORIGIN + startedUrl.pathname;
}

// Each root gets its own storage, so drafts from one root never load into another.
// The window's partition, with requests to the stable origin sent to the running server.
function StablePartition()
{
    const partition = PartitionFor(session.activeRoot);
    ServeStableOrigin(partition, STABLE_ORIGIN, () => session.serverOrigin);
    return partition;
}

function PartitionFor(root)
{
    const digest = crypto.createHash('sha256').update(path.resolve(root)).digest('hex');
    const { partitionPrefix, partitionHashLength } = config.desktop;
    return `${partitionPrefix}${digest.slice(0, partitionHashLength)}`;
}

// Pages of the old root must not keep saving once the server serves another root.
function ClosePagesOfOldRoot()
{
    pageWindows.forEach((pageWindow) => pageWindow.destroy());
    pageWindows.clear();
    if (mainWindow)
    {
        mainWindow.webContents.stop();
        mainWindow.loadURL(BLANK_PAGE);
    }
}

async function RestartAndReload()
{
    const previousRoot = session.activeRoot;
    if (ActiveRoot() !== previousRoot)
    {
        ClosePagesOfOldRoot();
    }
    const url = await StartStudio();
    if (!mainWindow)
    {
        return;
    }
    RefreshTitle();
    RefreshMenu();
    if (session.activeRoot === previousRoot)
    {
        await LoadPage(mainWindow, url);
        return;
    }
    const oldWindow = mainWindow;
    await OpenWindow(url);
    oldWindow.destroy();
}

function OpenExternalIfAllowed(url)
{
    let scheme = '';
    try
    {
        scheme = new URL(url).protocol;
    }
    catch
    {
        return;
    }
    if (config.desktop.externalLinkSchemes.includes(scheme))
    {
        shell.openExternal(url);
    }
}

function IsOurs(url)
{
    try
    {
        return new URL(url).origin === session.origin;
    }
    catch
    {
        return false;
    }
}

function UsesNativeMenu()
{
    return config.desktop.nativeMenu.enabled !== false;
}

function HideWindowMenu(window)
{
    if (!UsesNativeMenu())
    {
        window.setMenuBarVisibility(false);
        window.removeMenu();
    }
}

// Studio pages such as the effects preview open in a plain window: no bridge, sandboxed.
function OpenStudioPage(url)
{
    const pageWindow = new BrowserWindow({
        width: config.desktop.window.width,
        height: config.desktop.window.height,
        autoHideMenuBar: !UsesNativeMenu(),
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            partition: StablePartition(),
        },
    });
    HideWindowMenu(pageWindow);
    GuardNavigation(pageWindow);
    pageWindows.add(pageWindow);
    pageWindow.on('closed', () => pageWindows.delete(pageWindow));
    pageWindow.loadURL(url);
}

function GuardNavigation(window)
{
    window.webContents.on('will-navigate', (event, url) =>
    {
        if (!IsOurs(url))
        {
            event.preventDefault();
        }
    });
    window.webContents.setWindowOpenHandler(({ url }) =>
    {
        if (IsOurs(url))
        {
            OpenStudioPage(url);
            return { action: 'deny' };
        }
        OpenExternalIfAllowed(url);
        return { action: 'deny' };
    });
}

// The page's own <title> never replaces the configured one.
function KeepConfiguredTitle(window)
{
    window.on('page-title-updated', (event) => event.preventDefault());
}

function RefreshTitle()
{
    if (mainWindow)
    {
        mainWindow.setTitle(WindowTitle(config, session.settings, session.projectLabel));
    }
}

async function OpenWindow(url)
{
    mainWindow = new BrowserWindow({
        width: config.desktop.window.width,
        height: config.desktop.window.height,
        title: WindowTitle(config, session.settings),
        autoHideMenuBar: !UsesNativeMenu(),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
            partition: StablePartition(),
        },
    });
    const window = mainWindow;
    HideWindowMenu(window);
    GuardNavigation(window);
    KeepConfiguredTitle(window);
    window.on('closed', () =>
    {
        if (mainWindow === window)
        {
            mainWindow = null;
        }
    });
    await LoadPage(mainWindow, url);
}

function SendToPage(eventName, payload)
{
    if (mainWindow && !mainWindow.isDestroyed())
    {
        mainWindow.webContents.send(config.desktop.events[eventName], payload);
    }
}

function MenuState()
{
    const { settings } = session;
    return {
        version: settings.installed.version,
        channel: settings.channel,
        channels: config.channels,
        mode: settings.mode,
        modes: config.desktop.modes,
    };
}

// The page's own table and words build the native menu, so both bars are one definition.
function ReadMenuSources(root)
{
    const { tablePath, textFolder } = config.desktop.nativeMenu;
    return {
        table: JSON.parse(fs.readFileSync(path.join(root, tablePath), 'utf8')),
        areas: NativeMenu.ReadStudioText(path.join(root, textFolder)),
    };
}

function RefreshMenu()
{
    if (!UsesNativeMenu())
    {
        Menu.setApplicationMenu(null);
        return;
    }
    if (config.desktop.nativeMenu.showDefault)
    {
        return;
    }
    try
    {
        const nativeConfig = config.desktop.nativeMenu;
        const sources = ReadMenuSources(session.activeRoot);
        const template = NativeMenu.BuildTemplate({
            ...sources,
            state: MenuState(),
            nativeConfig,
            itemStates: session.menuState || {},
        });
        const wired = NativeMenu.AttachClicks(template, {
            onCommand: (commandId) => SendToPage('menuCommand', commandId),
            onLink: OpenExternalIfAllowed,
        });
        Menu.setApplicationMenu(Menu.buildFromTemplate(wired));
    }
    catch (error)
    {
        console.error(`The native menu was not built: ${error.message}`);
    }
}

function RegisterHandlers()
{
    const handlers = Handlers(session);
    Object.entries(config.desktop.ipc).forEach(([name, channel]) =>
    {
        ipcMain.handle(channel, async (event, ...args) =>
        {
            const result = await handlers[name](...args);
            RefreshMenu();
            return result;
        });
    });
}

// Until the Studio's table-built menu replaces it (when enabled), no default bar shows.
function ApplyNativeMenu()
{
    if (!UsesNativeMenu() || !config.desktop.nativeMenu.showDefault)
    {
        Menu.setApplicationMenu(null);
    }
}

async function Boot()
{
    ApplyNativeMenu();
    session = BuildSession();
    fs.mkdirSync(session.paths.snapshots, { recursive: true });
    RegisterHandlers();
    try
    {
        SyncBundledSnapshot();
    }
    catch (error)
    {
        // The merge rolled itself back; open the Studio on the workspace as it was.
        console.error(`Bundled snapshot sync failed: ${error.message}`);
    }
    try
    {
        await OpenWindow(await StartStudio());
        RefreshMenu();
    }
    catch (error)
    {
        dialog.showErrorBox(config.appName, error.message);
        app.quit();
    }
}

// Tests point user data elsewhere so a run never touches the real workspace.
const userDataOverride = process.env[config.desktop.userDataEnv];
if (userDataOverride)
{
    app.setPath('userData', userDataOverride);
}
// One app per user-data folder: a second launch focuses the first window instead of sharing state.
function FocusExistingWindow()
{
    if (!mainWindow)
    {
        return;
    }
    if (mainWindow.isMinimized())
    {
        mainWindow.restore();
    }
    mainWindow.focus();
}

if (!app.requestSingleInstanceLock())
{
    app.quit();
}
else
{
    app.on('second-instance', FocusExistingWindow);
    app.whenReady().then(Boot);
}
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () =>
{
    Server.StopServer();
});
