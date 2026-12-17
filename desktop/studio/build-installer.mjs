#!/usr/bin/env node
// Builds the Score Studio installer; usage and layout are in desktop/studio/README.md.
// Usage: build-installer.mjs --channel <id> [--out <dir>] [--stage-only] [--reuse-snapshot]

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
    copyFileSync,
    cpSync,
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CONFIG = JSON.parse(readFileSync(join(HERE, 'studioDesktop.json'), 'utf8'));
const INSTALLER = CONFIG.installer;
const SNAPSHOT_BUILDER = join(HERE, 'build-snapshot.mjs');
const NSIS_SCRIPT = join(HERE, 'installer.nsi');
const KEPT_LOCALE = 'en-US.pak';
const MAKENSIS_CANDIDATES = [
    'makensis',
    'C:\\Program Files (x86)\\NSIS\\makensis.exe',
    'C:\\Program Files\\NSIS\\makensis.exe',
];
const PACKAGER_IGNORES = [
    '^/(build-installer\\.mjs|installer\\.nsi|build|snapshot)(/|$)',
];
const NSIS_NEWLINE = '\r\n';
const LOG_FILE_TAG = 'F';
const LOG_DIR_TAG = 'D';
const BYTES_PER_KB = 1024;
const BYTES_PER_MB = 1e6;
const USAGE_EXIT = 2;
const args = process.argv.slice(2);

function Fail(message)
{
    console.error(`build-installer: ${message}`);
    process.exit(1);
}

function OptionValue(name)
{
    const index = args.indexOf(name);
    if (index < 0)
    {
        return null;
    }
    const value = args[index + 1];
    if (!value || value.startsWith('--'))
    {
        console.error(`build-installer: ${name} needs a value`);
        process.exit(USAGE_EXIT);
    }
    return value;
}

function Run(command, commandArgs, options = {})
{
    console.log(`build-installer: ${command} ${commandArgs.join(' ')}`);
    const result = spawnSync(command, commandArgs, { stdio: 'inherit', ...options });
    if (result.error)
    {
        Fail(`${command}: ${result.error.message}`);
    }
    if (result.status !== 0)
    {
        Fail(`${command} exited ${result.status}`);
    }
}

function ReadJson(path)
{
    return JSON.parse(readFileSync(path, 'utf8'));
}

function ChannelFromArgs()
{
    const channel = OptionValue('--channel');
    const known = CONFIG.channels.map((entry) => entry.id);
    if (!known.includes(channel))
    {
        console.error(`build-installer: --channel must be one of ${known.join(', ')}`);
        process.exit(USAGE_EXIT);
    }
    return channel;
}

const CHANNEL = ChannelFromArgs();
const OUT = resolve(OptionValue('--out') || join(ROOT, ...INSTALLER.outFolder.split('/')));
const STAGE_ONLY = args.includes('--stage-only');
const REUSE_SNAPSHOT = args.includes('--reuse-snapshot');
const SNAPSHOT_STAGE = join(OUT, 'stage');
const FILE_LIST = join(SNAPSHOT_STAGE, CONFIG.snapshot.fileList);
const APP = join(OUT, INSTALLER.stageFolder, INSTALLER.appFolder);

function HeadCommit()
{
    const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
    return result.stdout.trim();
}

// A snapshot is reused only when asked, and only when it was built for this channel and commit.
function SnapshotIsCurrent()
{
    const manifestPath = join(OUT, CONFIG.assets.manifest);
    if (!REUSE_SNAPSHOT || !existsSync(FILE_LIST) || !existsSync(manifestPath))
    {
        return false;
    }
    const manifest = ReadJson(manifestPath);
    return manifest.channel === CHANNEL && manifest.commit === HeadCommit();
}

function EnsureSnapshot()
{
    if (SnapshotIsCurrent())
    {
        return;
    }
    if (!existsSync(SNAPSHOT_BUILDER))
    {
        Fail(`no ${FILE_LIST} and no ${SNAPSHOT_BUILDER} to make it`);
    }
    Run(process.execPath, [SNAPSHOT_BUILDER, '--channel', CHANNEL, '--out', OUT]);
}

function FindManifest()
{
    const found = join(OUT, CONFIG.assets.manifest);
    if (!existsSync(found))
    {
        Fail(`no ${CONFIG.assets.manifest} in ${OUT}`);
    }
    return found;
}

// NSIS wants a numeric four-part version.
function InstallerVersion(version)
{
    const parts = String(version).split('.');
    while (parts.length < INSTALLER.versionParts)
    {
        parts.push('0');
    }
    const numeric = parts.slice(0, INSTALLER.versionParts);
    if (!numeric.every((part) => /^\d+$/.test(part)))
    {
        Fail(`manifest version "${version}" is not numeric`);
    }
    return numeric.join('.');
}

function StageSnapshot(manifestPath)
{
    rmSync(join(OUT, INSTALLER.stageFolder), { recursive: true, force: true });
    mkdirSync(APP, { recursive: true });
    cpSync(join(SNAPSHOT_STAGE, CONFIG.snapshot.folder), join(APP, CONFIG.snapshot.folder), {
        recursive: true,
    });
    copyFileSync(FILE_LIST, join(APP, CONFIG.snapshot.fileList));
    copyFileSync(manifestPath, join(APP, CONFIG.assets.manifest));
}

function NpmCli(name)
{
    const nodeFolder = dirname(process.execPath);
    return [
        join(nodeFolder, 'node_modules', 'npm', 'bin', name),
        join(nodeFolder, '..', 'lib', 'node_modules', 'npm', 'bin', name),
    ].find(existsSync);
}

// The packager would read the version from node_modules, which a fresh checkout lacks.
function ElectronVersion()
{
    const installed = join(HERE, 'node_modules', 'electron', 'package.json');
    if (existsSync(installed))
    {
        return ReadJson(installed).version;
    }
    const manifest = ReadJson(join(HERE, 'package.json'));
    const range = (manifest.devDependencies || manifest.dependencies).electron;
    const cli = NpmCli('npm-cli.js');
    const command = cli ? process.execPath : 'npm';
    const commandArgs = [...(cli ? [cli] : []), 'view', `electron@${range}`, 'version', '--json'];
    const result = spawnSync(command, commandArgs, { encoding: 'utf8' });
    if (result.status !== 0)
    {
        Fail(`npm view electron@${range}: ${result.stderr || result.error}`);
    }
    const versions = JSON.parse(result.stdout);
    return Array.isArray(versions)
        ? versions[versions.length - 1]
        : versions;
}

function PackagerArguments(packagerOut, version)
{
    const packagerArgs = [
        '--yes',
        INSTALLER.packager,
        HERE,
        INSTALLER.packagedName,
        `--electron-version=${ElectronVersion()}`,
        '--platform=win32',
        '--arch=x64',
        `--out=${packagerOut}`,
        `--app-version=${version}`,
        '--overwrite',
        '--asar',
        ...PACKAGER_IGNORES.map((pattern) => `--ignore=${pattern}`),
    ];
    // rcedit writes the version resources and only runs on Windows.
    if (process.platform === 'win32')
    {
        packagerArgs.push(
            `--win32metadata.CompanyName=${INSTALLER.publisher}`,
            `--win32metadata.ProductName=${CONFIG.appName}`,
            `--win32metadata.FileDescription=${CONFIG.appName}`,
            `--win32metadata.OriginalFilename=${INSTALLER.packagedName}.exe`,
        );
    }
    return packagerArgs;
}

// npx runs through its JS entry, because the Windows npx.cmd would split --ignore at `|`.
function RunPackager(packagerArgs)
{
    const npxCli = NpmCli('npx-cli.js');
    if (npxCli)
    {
        Run(process.execPath, [npxCli, ...packagerArgs], { cwd: HERE });
        return;
    }
    if (process.platform === 'win32')
    {
        Fail('npx-cli.js not found beside node.exe');
    }
    Run('npx', packagerArgs, { cwd: HERE });
}

function PackageApp(version)
{
    const packagerOut = join(OUT, INSTALLER.packagerOutFolder);
    rmSync(packagerOut, { recursive: true, force: true });
    RunPackager(PackagerArguments(packagerOut, version));
    const packaged = join(packagerOut, `${INSTALLER.packagedName}-win32-x64`);
    if (!existsSync(join(packaged, `${INSTALLER.packagedName}.exe`)))
    {
        Fail(`no ${INSTALLER.packagedName}.exe in ${packaged}`);
    }
    return packaged;
}

// Chromium's own UI strings in English only: the other locales are ~45 MB.
function TrimLocales(appFolder)
{
    const locales = join(appFolder, 'locales');
    for (const file of readdirSync(locales).filter((name) => name !== KEPT_LOCALE))
    {
        rmSync(join(locales, file));
    }
}

function FolderSizeKb(folder)
{
    let bytes = 0;
    for (const entry of readdirSync(folder, { withFileTypes: true }))
    {
        const path = join(folder, entry.name);
        bytes += entry.isDirectory()
            ? FolderSizeKb(path) * BYTES_PER_KB
            : statSync(path).size;
    }
    return Math.ceil(bytes / BYTES_PER_KB);
}

// Relative paths with `/`, split into files and folders.
function ListTree(folder, relative = '')
{
    const found = { files: [], dirs: [] };
    for (const entry of readdirSync(join(folder, relative), { withFileTypes: true }))
    {
        const path = relative ? `${relative}/${entry.name}` : entry.name;
        if (!entry.isDirectory())
        {
            found.files.push(path);
            continue;
        }
        const inner = ListTree(folder, path);
        found.dirs.push(path, ...inner.dirs);
        found.files.push(...inner.files);
    }
    return found;
}

// NSIS treats `$` as an escape inside a quoted string.
function NsisText(path)
{
    return path.replaceAll('$', '$$$$').replaceAll('/', '\\');
}

function LogLine(tag, path)
{
    return `    FileWrite $9 "${tag}|${NsisText(path)}$\\r$\\n"`;
}

function DirectoryDepth(path)
{
    return path.split('/').length;
}

function ParentOf(path)
{
    return path.split('/').slice(0, -1).join('/');
}

function FolderLines(folder, files)
{
    const target = folder ? `$INSTDIR\\${NsisText(folder)}` : '$INSTDIR';
    const lines = [`    SetOutPath "${target}"`];
    for (const path of files.filter((file) => ParentOf(file) === folder))
    {
        lines.push(`    File "\${APP_DIR}\\${NsisText(path)}"`);
        lines.push(LogLine(LOG_FILE_TAG, path));
    }
    return lines;
}

// The install list and the uninstall log, with folders deepest first so each is empty when removed.
function WriteInstallerFiles(stageFolder)
{
    const { files, dirs } = ListTree(APP);
    const lines = ['!macro InstallTree'];
    for (const folder of ['', ...[...dirs].sort()])
    {
        lines.push(...FolderLines(folder, files));
    }
    const deepestFirst = [...dirs].sort((a, b) => DirectoryDepth(b) - DirectoryDepth(a));
    deepestFirst.forEach((path) => lines.push(LogLine(LOG_DIR_TAG, path)));
    lines.push('!macroend', '');
    const target = join(stageFolder, INSTALLER.installerFilesName);
    writeFileSync(target, lines.join(NSIS_NEWLINE));
    return target;
}

function FindMakensis()
{
    const found = MAKENSIS_CANDIDATES.find(
        (candidate) => !spawnSync(candidate, ['-VERSION'], { stdio: 'ignore' }).error,
    );
    if (!found)
    {
        Fail('makensis not found: install NSIS 3 (`apt install nsis` or `choco install nsis`)');
    }
    return found;
}

function MakensisDefines(setup, version, installerFiles)
{
    const defines = {
        APP_NAME: CONFIG.appName,
        APP_ID: CONFIG.appId,
        APP_EXE: `${INSTALLER.packagedName}.exe`,
        PUBLISHER: INSTALLER.publisher,
        VERSION: version,
        CHANNEL,
        APP_DIR: APP,
        OUTFILE: setup,
        INSTALL_ROOT: INSTALLER.installRoot,
        USER_DATA_FOLDER: INSTALLER.userDataFolder,
        UNINSTALLER_NAME: INSTALLER.uninstallerName,
        SIZE_KB: String(FolderSizeKb(APP)),
        INSTALL_LOG: INSTALLER.installLog,
        INSTALLER_FILES: installerFiles,
    };
    return Object.entries(defines).map(([key, value]) => `-D${key}=${value}`);
}

function BuildSetup(version)
{
    const setup = join(OUT, `${INSTALLER.setupPrefix}${version}.exe`);
    const installerFiles = WriteInstallerFiles(join(OUT, INSTALLER.stageFolder));
    Run(FindMakensis(), [
        '-V3',
        '-INPUTCHARSET',
        'UTF8',
        ...MakensisDefines(setup, version, installerFiles),
        NSIS_SCRIPT,
    ]);
    const fixed = join(OUT, CONFIG.assets.installer);
    copyFileSync(setup, fixed);
    const megabytes = (statSync(setup).size / BYTES_PER_MB).toFixed(1);
    console.log(`build-installer: wrote ${setup} (${megabytes} MB) and ${fixed}`);
    RecordInstallerInManifest(fixed);
}

// The released manifest vouches for the installer, so the app can verify it before running it.
function RecordInstallerInManifest(installerFile)
{
    const content = readFileSync(installerFile);
    const manifestPath = join(OUT, CONFIG.assets.manifest);
    const manifest = ReadJson(manifestPath);
    manifest.installer = {
        asset: CONFIG.assets.installer,
        sha256: createHash('sha256').update(content).digest('hex'),
        bytes: content.length,
    };
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function Main()
{
    EnsureSnapshot();
    const manifestPath = FindManifest();
    const version = InstallerVersion(ReadJson(manifestPath).version);
    console.log(`build-installer: ${CONFIG.appName} ${version} (${CHANNEL})`);
    StageSnapshot(manifestPath);
    if (STAGE_ONLY)
    {
        console.log(`build-installer: staged ${APP}`);
        return;
    }
    const packaged = PackageApp(version);
    cpSync(packaged, APP, { recursive: true });
    TrimLocales(APP);
    BuildSetup(version);
}

Main();
