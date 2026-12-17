'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Readable } = require('node:stream');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { Fill } = require('./template');

const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const CONTENT_LENGTH_HEADER = 'content-length';
const STAGE = {
    downloading: 'downloading',
    verifying: 'verifying',
    installing: 'installing',
};
const STATUS = {
    current: 'current',
    available: 'available',
    shellRequired: 'shell-required',
    error: 'error',
};

function ErrorResult(message)
{
    return { status: STATUS.error, message };
}

function ReleaseAssetUrl(config, channel, assetName)
{
    const tag = `${config.releaseTagPrefix}${channel}`;
    return `https://github.com/${config.repository}/releases/download/${tag}/${assetName}`;
}

function ValidateManifest(manifest, config, channel)
{
    if (!manifest || typeof manifest !== 'object')
    {
        return 'The manifest is not an object.';
    }
    if (!config.channels.some((entry) => entry.id === manifest.channel))
    {
        return `Unknown channel in manifest: ${manifest.channel}`;
    }
    if (manifest.channel !== channel)
    {
        return `The manifest is for ${manifest.channel}, not ${channel}.`;
    }
    if (!COMMIT_PATTERN.test(String(manifest.commit)))
    {
        return 'The manifest commit is not 40 hex characters.';
    }
    const snapshot = manifest.snapshot || {};
    if (!SHA256_PATTERN.test(String(snapshot.sha256)))
    {
        return 'The manifest snapshot sha256 is not 64 hex characters.';
    }
    if (typeof snapshot.asset !== 'string' || !Number.isInteger(snapshot.bytes))
    {
        return 'The manifest snapshot asset or size is missing.';
    }
    return ValidateInstallerRecord(manifest.installer);
}

// The installer record is optional (older releases lack it) but must be sound when present.
function ValidateInstallerRecord(installer)
{
    if (installer === undefined)
    {
        return '';
    }
    const isSound = installer
        && typeof installer.asset === 'string'
        && SHA256_PATTERN.test(String(installer.sha256))
        && Number.isInteger(installer.bytes);
    return isSound
        ? ''
        : 'The manifest installer record is not an asset, a sha256 and a size.';
}

const VERSION_SEPARATOR = '.';

// Dotted numbers compared part by part (0.7.5.393 > 0.7.5.99); null when either is not numeric.
function CompareVersions(left, right)
{
    const leftParts = String(left).split(VERSION_SEPARATOR).map(Number);
    const rightParts = String(right).split(VERSION_SEPARATOR).map(Number);
    const length = Math.max(leftParts.length, rightParts.length);
    for (let index = 0; index < length; index += 1)
    {
        const leftPart = leftParts[index] ?? 0;
        const rightPart = rightParts[index] ?? 0;
        if (Number.isNaN(leftPart) || Number.isNaN(rightPart))
        {
            return null;
        }
        if (leftPart !== rightPart)
        {
            return Math.sign(leftPart - rightPart);
        }
    }
    return 0;
}

// An older or equal build of the installed channel is not an update unless the config allows
// going back; choosing another channel is always an offer.
function IsNotNewer(installed, manifest, channel)
{
    if (!installed.version || installed.channel !== channel)
    {
        return false;
    }
    // An equal version can be a newer commit (dev builds share a stamp), so the commit decides.
    const order = CompareVersions(manifest.version, installed.version);
    return order !== null && order < 0;
}

function CompareManifest(options)
{
    const { installed, manifest, channel, shellVersion, allowDowngrade } = options;
    if (manifest.shellVersion > shellVersion)
    {
        return STATUS.shellRequired;
    }
    if (!allowDowngrade && IsNotNewer(installed, manifest, channel))
    {
        return STATUS.current;
    }
    const isSame = installed.commit === manifest.commit && installed.channel === channel;
    return isSame ? STATUS.current : STATUS.available;
}

function Delay(ms)
{
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function RetryPolicy(config)
{
    const settings = config.updateCheck || {};
    const attempts = Math.max(1, Number(settings.retryAttempts) || 1);
    const delayMs = Math.max(0, Number(settings.retryDelayMs) || 0);
    const statuses = Array.isArray(settings.retryStatusCodes) ? settings.retryStatusCodes : [];
    return { attempts, delayMs, statuses };
}

async function FetchWithTimeout(url, timeoutMs, fetchImpl)
{
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try
    {
        const response = await fetchImpl(url, { redirect: 'follow', signal: controller.signal });
        if (!response.ok)
        {
            const error = new Error(`HTTP ${response.status} for ${url}`);
            error.status = response.status;
            throw error;
        }
        return { response, timer, signal: controller.signal };
    }
    catch (error)
    {
        clearTimeout(timer);
        throw error;
    }
}

async function FetchManifestOnce(config, channel, url, fetchImpl)
{
    let timer = null;
    try
    {
        const fetched = await FetchWithTimeout(url, config.updateCheck.timeoutMs, fetchImpl);
        ({ timer } = fetched);
        const manifest = await fetched.response.json();
        const problem = ValidateManifest(manifest, config, channel);
        return problem ? ErrorResult(problem) : { status: 'ok', manifest };
    }
    finally
    {
        clearTimeout(timer);
    }
}

async function FetchManifest(config, channel, fetchImpl = fetch, delayImpl = Delay)
{
    const url = ReleaseAssetUrl(config, channel, config.assets.manifest);
    const policy = RetryPolicy(config);
    for (let attempt = 1; attempt <= policy.attempts; attempt += 1)
    {
        try
        {
            return await FetchManifestOnce(config, channel, url, fetchImpl);
        }
        catch (error)
        {
            const retryable = attempt < policy.attempts && policy.statuses.includes(error.status);
            if (!retryable)
            {
                return ErrorResult(`Could not read the ${channel} build list: ${error.message}`);
            }
            if (policy.delayMs > 0)
            {
                await delayImpl(policy.delayMs);
            }
        }
    }
    return ErrorResult(`Could not read the ${channel} build list.`);
}

function AnnouncedBytes(response)
{
    const header = response.headers && response.headers.get(CONTENT_LENGTH_HEADER);
    return Number(header) || 0;
}

// Passes every chunk on and reports the running byte count.
function ByteCounter(totalBytes, onProgress)
{
    let receivedBytes = 0;
    return new Transform({
        transform(chunk, encoding, done)
        {
            receivedBytes += chunk.length;
            onProgress({ receivedBytes, totalBytes });
            done(null, chunk);
        },
    });
}

// `onProgress({ receivedBytes, totalBytes })` runs per chunk; totalBytes is 0 when unannounced.
async function DownloadAsset(url, destFile, timeoutMs, fetchImpl = fetch, onProgress = null)
{
    const { response, timer, signal } = await FetchWithTimeout(url, timeoutMs, fetchImpl);
    try
    {
        fs.mkdirSync(path.dirname(destFile), { recursive: true });
        const output = fs.createWriteStream(destFile);
        const counter = ByteCounter(AnnouncedBytes(response), onProgress || (() => undefined));
        await pipeline(Readable.fromWeb(response.body), counter, output, { signal });
    }
    finally
    {
        clearTimeout(timer);
    }
}

function VerifyArchive(archiveFile, sha256, bytes)
{
    const content = fs.readFileSync(archiveFile);
    if (content.length !== bytes)
    {
        return false;
    }
    return crypto.createHash('sha256').update(content).digest('hex') === sha256;
}

const WINDOWS_PLATFORM = 'win32';
const ROOT_TOKEN_KEYS = ['SystemRoot', 'SYSTEMROOT', 'windir'];
const STDERR_LIMIT = 400;
const ARCHIVE_SEPARATOR = '/';

// Windows' own bsdtar when it exists, so a GNU tar earlier on PATH (Git Bash) is never used.
function TarCommandFor(config, options = {})
{
    const { platform = process.platform, env = process.env, exists = fs.existsSync } = options;
    const template = config.desktop.tarCommandWindows;
    if (platform !== WINDOWS_PLATFORM || !template)
    {
        return config.desktop.tarCommand;
    }
    const root = ROOT_TOKEN_KEYS.map((key) => env[key]).find(Boolean);
    const candidate = root
        ? Fill(template, { SystemRoot: root })
        : '';
    return candidate && exists(candidate)
        ? candidate
        : config.desktop.tarCommand;
}

// Runs in the destination folder with a relative archive path: no drive letter reaches tar.
function TarArguments(archiveFile, destDir)
{
    const relative = path.relative(destDir, archiveFile).split(path.sep).join(ARCHIVE_SEPARATOR);
    return ['-xzf', relative, '-C', '.'];
}

function ExtractArchive(archiveFile, destDir, tarCommand, failedTemplate = '{code}: {detail}')
{
    fs.mkdirSync(destDir, { recursive: true });
    return new Promise((resolve, reject) =>
    {
        const child = spawn(
            tarCommand,
            TarArguments(archiveFile, destDir),
            { cwd: destDir, stdio: ['ignore', 'ignore', 'pipe'] },
        );
        let detail = '';
        child.stderr.on('data', (chunk) =>
        {
            detail = `${detail}${chunk}`.slice(-STDERR_LIMIT);
        });
        child.on('error', reject);
        child.on('exit', (code) =>
        {
            if (code === 0)
            {
                resolve();
                return;
            }
            reject(new Error(Fill(failedTemplate, { code, detail: detail.trim() })));
        });
    });
}

function ReadFileList(snapshotRoot, config)
{
    const listFile = path.join(snapshotRoot, config.snapshot.fileList);
    return JSON.parse(fs.readFileSync(listFile, 'utf8'));
}

function IsInside(folder, file)
{
    const relative = path.relative(folder, file || '');
    return Boolean(file) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

// The installed snapshot is the workspace's merge base, so it is reused or left in place.
function ReusableSnapshot(config, finalDir)
{
    try
    {
        const fileList = ReadFileList(finalDir, config);
        const snapshotDir = path.join(finalDir, config.snapshot.folder);
        const files = Object.keys(fileList.files || fileList);
        const complete = files.every((file) => fs.existsSync(path.join(snapshotDir, file)));
        return complete ? { status: 'ok', snapshotDir, fileList } : null;
    }
    catch
    {
        return null;
    }
}

function TargetDir(options)
{
    const { config, manifest, snapshotsDir, installedSnapshotDir } = options;
    const finalDir = path.join(snapshotsDir, manifest.commit);
    if (!fs.existsSync(finalDir) || !IsInside(finalDir, installedSnapshotDir))
    {
        return { finalDir, reuse: null };
    }
    const reuse = ReusableSnapshot(config, finalDir);
    const otherDir = path.join(snapshotsDir, `${manifest.commit}-${manifest.channel}`);
    return { finalDir: reuse ? finalDir : otherDir, reuse };
}

async function PrepareSnapshot(options)
{
    const { config, manifest, snapshotsDir, fetchImpl } = options;
    const report = options.onProgress || (() => undefined);
    let tempDir = '';
    try
    {
        const target = TargetDir(options);
        if (target.reuse)
        {
            return target.reuse;
        }
        const { finalDir } = target;
        tempDir = path.join(snapshotsDir, `${config.desktop.tempPrefix}${manifest.commit}`);
        const archiveFile = path.join(tempDir, manifest.snapshot.asset);
        const assetUrl = ReleaseAssetUrl(config, manifest.channel, manifest.snapshot.asset);
        fs.rmSync(tempDir, { recursive: true, force: true });
        report({ stage: STAGE.downloading, receivedBytes: 0, totalBytes: manifest.snapshot.bytes });
        await DownloadAsset(
            assetUrl,
            archiveFile,
            config.updateCheck.downloadTimeoutMs,
            fetchImpl,
            (counts) => report({ stage: STAGE.downloading, ...counts }),
        );
        report({ stage: STAGE.verifying });
        if (!VerifyArchive(archiveFile, manifest.snapshot.sha256, manifest.snapshot.bytes))
        {
            throw new Error('The download failed its size or sha256 check.');
        }
        const unpackDir = path.join(tempDir, 'unpacked');
        report({ stage: STAGE.installing });
        await ExtractArchive(
            archiveFile,
            unpackDir,
            TarCommandFor(config),
            config.desktop.messages.tarFailed,
        );
        const fileList = ReadFileList(unpackDir, config);
        fs.rmSync(finalDir, { recursive: true, force: true });
        fs.renameSync(unpackDir, finalDir);
        return { status: 'ok', snapshotDir: path.join(finalDir, config.snapshot.folder), fileList };
    }
    catch (error)
    {
        return ErrorResult(`The update did not install: ${error.message}`);
    }
    finally
    {
        if (tempDir)
        {
            fs.rmSync(tempDir, { recursive: true, force: true });
        }
    }
}

module.exports = {
    STAGE,
    CompareManifest,
    CompareVersions,
    TarArguments,
    TarCommandFor,
    DownloadAsset,
    ExtractArchive,
    FetchManifest,
    PrepareSnapshot,
    ReleaseAssetUrl,
    ValidateManifest,
    VerifyArchive,
};
