// Runs the workspace tests: the focused set while working (seconds), or --full for the merge
// gate. Known failures listed in workspaceDev.json do not fail the run; any other failure does.
// Usage: node tools/workspace-dev/ws-test.mjs [--full] [extra test files…]
import { pathToFileURL } from 'node:url';
import { ExpandPatterns, Run, Settings } from './shared.mjs';

const FULL_FLAG = '--full';
const FLAG_PREFIX = '--';
const PASS_EXIT = 0;
const FAIL_EXIT = 1;
const TEST_FLAG = '--test';
const TIMING_SUFFIX = / \(\d+(\.\d+)?m?s\)$/;

function failingNames(output)
{
    const { failMarker, failListHeading } = Settings.tests;
    const lines = output.split(/\r?\n/);
    const headingAt = lines.findIndex((line) => line.includes(failListHeading));
    if (headingAt < 0)
    {
        return [];
    }
    const names = lines
        .slice(headingAt + 1)
        .filter((line) => line.startsWith(failMarker))
        .map((line) => line.slice(failMarker.length).replace(TIMING_SUFFIX, '').trim());
    return [...new Set(names)];
}

function summaryLines(output)
{
    return output.split(/\r?\n/).filter((line) => /^ℹ (tests|pass|fail) /.test(line));
}

/**
 * Run the existing workspace selections.
 * @param {object} options Full suite flag and extra files.
 * @returns {Promise<object>} Verdict, unexpected failures and summary.
 */
export async function RunWorkspaceTests({ full = false, extra = [] } = {})
{
    const patterns = full
        ? Settings.tests.full
        : Settings.tests.focused;
    const files = [...ExpandPatterns(patterns), ...extra];
    const result = await Run(process.execPath, [TEST_FLAG, ...files]);
    const known = new Set(Settings.tests.knownFailures);
    const unexpected = failingNames(result.output).filter((name) => !known.has(name));
    return {
        ok: unexpected.length === 0,
        unexpected,
        summary: summaryLines(result.output),
        fileCount: files.length,
    };
}

async function changed(args)
{
    try
    {
        const { RunChangedTests } = await import('./changedTests.mjs');
        process.exitCode = RunChangedTests(args)
            ? PASS_EXIT
            : FAIL_EXIT;
    }
    catch (error)
    {
        console.error(error.message);
        process.exitCode = FAIL_EXIT;
    }
}

async function main()
{
    const args = process.argv.slice(2);
    if (args[0] === Settings.changed.flags.changed)
    {
        await changed(args.slice(1));
        return;
    }
    const full = args.includes(FULL_FLAG);
    const extra = args.filter((arg) => !arg.startsWith(FLAG_PREFIX));
    const report = await RunWorkspaceTests({
        full,
        extra,
    });
    console.log(`ws:test ${
        full
            ? 'full'
            : 'focused'
    } — ${report.fileCount} files`);
    report.summary.forEach((line) => console.log(line));
    report.unexpected.forEach((name) => console.log(`FAIL ${name}`));
    console.log(
        report.ok
            ? 'ws:test OK'
            : 'ws:test FAILED',
    );
    process.exitCode = report.ok
        ? PASS_EXIT
        : FAIL_EXIT;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href)
{
    await main();
}
