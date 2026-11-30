'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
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
    return '';
}

function CompareManifest(options)
{
    const { installed, manifest, channel, shellVersion } = options;
    if (manifest.shellVersion > shellVersion)
    {
        return STATUS.shellRequired;
    }
    const isSame = installed.commit === manifest.commit && installed.channel === channel;
    return isSame ? STATUS.current : STATUS.available;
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
            throw new Error(`HTTP ${response.status} for ${url}`);
        }
        return { response, timer, signal: controller.signal };
    }
    catch (error)
    {
        clearTimeout(timer);
        throw error;
    }
}

async function FetchManifest(config, channel, fetchImpl = fetch)
{
    const url = ReleaseAssetUrl(config, channel, config.assets.manifest);
    let timer = null;
    try
    {
        const timeoutMs = config.updateCheck.timeoutMs;
        const fetched = await FetchWithTimeout(url, timeoutMs, fetchImpl);
        ({ timer } = fetched);
        const manifest = await fetched.response.json();
        const problem = ValidateManifest(manifest, config, channel);
        return problem ? ErrorResult(problem) : { status: 'ok', manifest };
    }
    catch (error)
    {
        return ErrorResult(`Could not read the ${channel} build list: ${error.message}`);
    }
    finally
    {
        clearTimeout(timer);
    }
}

async function DownloadAsset(url, destFile, timeoutMs, fetchImpl = fetch)
{
    const { response, timer, signal } = await FetchWithTimeout(url, timeoutMs, fetchImpl);
    try
    {
        fs.mkdirSync(path.dirname(destFile), { recursive: true });
        const output = fs.createWriteStream(destFile);
        await pipeline(Readable.fromWeb(response.body), output, { signal });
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

function ExtractArchive(archiveFile, destDir, tarCommand)
{
    fs.mkdirSync(destDir, { recursive: true });
    return new Promise((resolve, reject) =>
    {
        const child = spawn(tarCommand, ['-xzf', archiveFile, '-C', destDir], { stdio: 'ignore' });
        child.on('error', reject);
        child.on('exit', (code) =>
        {
            return code === 0 ? resolve() : reject(new Error(`tar exited with code ${code}`));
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
        await DownloadAsset(assetUrl, archiveFile, config.updateCheck.timeoutMs, fetchImpl);
        if (!VerifyArchive(archiveFile, manifest.snapshot.sha256, manifest.snapshot.bytes))
        {
            throw new Error('The download failed its size or sha256 check.');
        }
        const unpackDir = path.join(tempDir, 'unpacked');
        await ExtractArchive(archiveFile, unpackDir, config.desktop.tarCommand);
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
    CompareManifest,
    DownloadAsset,
    ExtractArchive,
    FetchManifest,
    PrepareSnapshot,
    ReleaseAssetUrl,
    ValidateManifest,
    VerifyArchive,
};
