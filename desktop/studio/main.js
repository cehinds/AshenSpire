'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const config = require('./studioDesktop.json');
const { Handlers } = require('./lib/bridge');
const Server = require('./lib/server');
const Settings = require('./lib/settings');
const Workspace = require('./lib/workspace');

const MODE_REPO = 'repo';
const LOADING_TITLE = config.appName;

let mainWindow = null;
let session = null;

function BundledSnapshot()
{
  const override = process.env[config.desktop.snapshotDirEnv];
  const snapshotDir = override
    || path.join(path.dirname(process.execPath), config.snapshot.folder);
  return { snapshotDir };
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
  };
}

function SeedIfEmpty()
{
  const { workspace } = session.paths;
  if (Workspace.IsRepoFolder(workspace, config.repoMarkers))
  {
    return;
  }
  const { snapshotDir } = session.bundled;
  const fileList = Workspace.ListSnapshotFiles(snapshotDir, config.snapshot.fileList);
  Workspace.SeedWorkspace(snapshotDir, fileList, workspace);
  session.settings.installed.snapshotDir = snapshotDir;
  session.settings.installed.channel = session.settings.channel;
  Settings.WriteSettings(session.userDataDir, config, session.settings);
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

async function StartStudio()
{
  const root = ActiveRoot();
  if (root === session.paths.workspace)
  {
    Server.FetchArtInBackground(root, config);
  }
  const started = await Server.StartServer(root, config);
  session.origin = new URL(started.url).origin;
  return started.url;
}

async function RestartAndReload()
{
  const url = await StartStudio();
  if (mainWindow)
  {
    await mainWindow.loadURL(url);
  }
}

function GuardNavigation(window)
{
  const isOurs = (url) => new URL(url).origin === session.origin;
  window.webContents.on('will-navigate', (event, url) =>
  {
    if (!isOurs(url))
    {
      event.preventDefault();
    }
  });
  window.webContents.setWindowOpenHandler(({ url }) =>
  {
    if (!isOurs(url))
    {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

async function OpenWindow(url)
{
  mainWindow = new BrowserWindow({
    width: config.desktop.window.width,
    height: config.desktop.window.height,
    title: LOADING_TITLE,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  GuardNavigation(mainWindow);
  mainWindow.on('closed', () =>
  {
    mainWindow = null;
  });
  await mainWindow.loadURL(url);
}

function RegisterHandlers()
{
  const handlers = Handlers(session);
  Object.entries(config.desktop.ipc).forEach(([name, channel]) =>
  {
    ipcMain.handle(channel, (event, ...args) => handlers[name](...args));
  });
}

async function Boot()
{
  session = BuildSession();
  fs.mkdirSync(session.paths.snapshots, { recursive: true });
  SeedIfEmpty();
  RegisterHandlers();
  try
  {
    await OpenWindow(await StartStudio());
  }
  catch (error)
  {
    dialog.showErrorBox(config.appName, error.message);
    app.quit();
  }
}

app.whenReady().then(Boot);
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () =>
{
  Server.StopServer();
});
