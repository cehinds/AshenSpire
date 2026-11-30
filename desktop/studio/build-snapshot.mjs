// Builds the Score Studio snapshot archive and manifest for a channel.
// Usage: node desktop/studio/build-snapshot.mjs --channel <id> [--out <dir>]

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    BuildManifest,
    AddImportClosure,
    HashFiles,
    SelectSnapshotFiles,
    Sha256Hex,
} from './snapshotFiles.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONFIG_PATH = join(REPO_ROOT, 'desktop', 'studio', 'studioDesktop.json');
const BUILD_ORDINAL_FILE = 'buildordinal.json';
const DEFAULT_OUT_DIR = join('build', 'score-studio-desktop');
const STAGE_FOLDER = 'stage';
const CHANNEL_FLAG = '--channel';
const OUT_FLAG = '--out';
const BYTES_PER_MB = 1024 * 1024;
const GIT_MAX_BUFFER = 256 * BYTES_PER_MB;
const TEXT_ENCODING = 'utf8';
const JSON_INDENT = 2;
const NUL = '\0';

function Fail(message)
{
    console.error(`build-snapshot: ${message}`);
    process.exit(1);
}

function ReadFlag(args, flag)
{
    const index = args.indexOf(flag);
    return index === -1 ? undefined : args[index + 1];
}

function ReadJson(path)
{
    return JSON.parse(readFileSync(path, TEXT_ENCODING));
}

function WriteJson(path, value)
{
    writeFileSync(path, JSON.stringify(value, null, JSON_INDENT) + '\n');
}

function RunOrFail(command, args, options)
{
    const result = spawnSync(command, args, { encoding: TEXT_ENCODING, ...options });
    if (result.status !== 0)
    {
        Fail(`${command} failed (${result.status}): ${result.stderr || result.error}`);
    }
    return result.stdout;
}

function ListTrackedFiles()
{
    const output = RunOrFail('git', ['ls-files', '-z'], {
        cwd: REPO_ROOT,
        maxBuffer: GIT_MAX_BUFFER,
    });
    return output.split(NUL).filter(Boolean);
}

function StageFiles(files, stageDir, snapshotFolder)
{
    const snapshotDir = join(stageDir, snapshotFolder);
    for (const filePath of files)
    {
        const target = join(snapshotDir, filePath);
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(join(REPO_ROOT, filePath), target);
    }
}

function ReadVersion()
{
    const ordinal = ReadJson(join(REPO_ROOT, BUILD_ORDINAL_FILE));
    return `${ordinal.release}.${ordinal.ordinal}`;
}

// Relative paths with cwd = outDir: GNU tar reads "C:" in an absolute path as a host.
function CreateArchive(outDir, config)
{
    const { folder, fileList } = config.snapshot;
    const archiveName = config.assets.snapshot;
    RunOrFail('tar', ['-czf', archiveName, '-C', STAGE_FOLDER, folder, fileList], { cwd: outDir });
}

function Main()
{
    const args = process.argv.slice(2);
    const config = ReadJson(CONFIG_PATH);
    const channel = ReadFlag(args, CHANNEL_FLAG);
    if (!config.channels.some((entry) => entry.id === channel))
    {
        Fail(
            `${CHANNEL_FLAG} must be one of ${config.channels.map((entry) => entry.id).join(', ')}`,
        );
    }
    const outDir = resolve(ReadFlag(args, OUT_FLAG) ?? join(REPO_ROOT, DEFAULT_OUT_DIR));
    const stageDir = join(outDir, STAGE_FOLDER);
    rmSync(stageDir, { recursive: true, force: true });
    mkdirSync(stageDir, { recursive: true });

    const tracked = ListTrackedFiles();
    const selected = SelectSnapshotFiles(tracked, config.snapshot);
    const files = AddImportClosure(
        REPO_ROOT,
        selected,
        tracked,
        config.snapshot.importScanExtensions,
    );
    StageFiles(files, stageDir, config.snapshot.folder);
    WriteJson(join(stageDir, config.snapshot.fileList), HashFiles(REPO_ROOT, files));

    const archivePath = join(outDir, config.assets.snapshot);
    CreateArchive(outDir, config);
    const archiveBytes = readFileSync(archivePath);
    const commit = RunOrFail('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT }).trim();
    WriteJson(
        join(outDir, config.assets.manifest),
        BuildManifest({
            channel,
            version: ReadVersion(),
            commit,
            builtAt: new Date().toISOString(),
            shellVersion: config.shellVersion,
            asset: config.assets.snapshot,
            sha256: Sha256Hex(archiveBytes),
            bytes: statSync(archivePath).size,
        }),
    );
    const megabytes = (archiveBytes.length / BYTES_PER_MB).toFixed(1);
    console.log(`snapshot ${channel}: ${files.length} files, ${megabytes} MB -> ${archivePath}`);
}

Main();
