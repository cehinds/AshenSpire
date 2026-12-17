import { spawnSync } from 'node:child_process';
import { RegistryPlan, SwitchedOffCount } from '../../tests/helpers/test-registry.mjs';
import {
    DisabledSkipArgs,
    discoveryExecutionBatches,
    ISOLATED_TIMING_DISCOVERED,
    runDiscoveryBatches,
} from '../../tests/run-node-lanes.mjs';
import { ChangedPaths } from './changedPaths.mjs';
import { ChangedPlan } from './changedPlan.mjs';
import { RepoRoot, Settings } from './shared.mjs';

const config = Settings.changed;
const { run, words } = config;
const text = (...parts) => parts.join(words.space);
const line = (...parts) => console.log(parts.join(words.sep));

function explain(
    plan,
    files,
    list,
)
{
    for (const file of files)
    {
        const reasons = plan.files.get(file);
        const details = list
            ? [...reasons].map(([path, why]) => text(path, why))
            : [...new Set(reasons.values())];
        console.log(file + words.arrow + details.join(words.join));
    }
}

function runBatch(policy, selections)
{
    const disabled = DisabledSkipArgs(policy.disabled);
    return (batch, remaining) =>
    {
        const args = [
            ...run.args,
            ...selections.skipArgs.get(batch) ?? [],
            ...disabled,
            config.flags.separator,
            ...batch,
        ];
        return spawnSync(
            process.execPath,
            args,
            {
                cwd: RepoRoot,
                encoding: config.encoding,
                maxBuffer: config.outputBytes,
                timeout: remaining,
                shell: false,
            },
        );
    };
}

function partitions(files)
{
    const batches = [];
    for (const batch of discoveryExecutionBatches(files))
    {
        for (let index = 0; index < batch.length; index += run.maxFiles)
        {
            batches.push(batch.slice(index, index + run.maxFiles));
        }
    }
    return batches;
}

function execute(files, policy)
{
    const selections = RegistryPlan(
        files,
        policy.registry,
        partitions,
        ISOLATED_TIMING_DISCOVERED,
    );
    const result = runDiscoveryBatches(selections.batches, {
        runBatch: runBatch(policy, selections),
        timeoutMs: run.timeoutMs,
    });
    const counts = result.results.map(row =>
        Number(new RegExp(run.passPattern, run.flags).exec(row.out)?.[1] ?? 0)
    );
    const ok = result.ok && counts.every(count => count > 0);
    if (!ok)
    {
        const error = result.results.find(row => row.error)?.error;
        const missing = result.ok
            ? words.empty
            : words.failure;
        console.error(
            error ?? (result.timedOut
                ? words.time
                : missing),
        );
        console.error(result.out);
    }
    return {
        ok,
        passed: counts.reduce((sum, count) => sum + count, 0),
        off: SwitchedOffCount(policy.registry, selections.partial),
    };
}

function report(
    name,
    files,
    result,
)
{
    const parts = [
        name,
        text(
            files.length,
            files.length === 1
                ? words.file
                : words.files,
        ),
    ];
    if (!result)
    {
        line(...parts);
        return;
    }
    parts.push(
        result.ok
            ? text(result.passed, words.pass)
            : words.fail,
    );
    if (result.off)
    {
        parts.push(text(result.off, words.disabled));
    }
    line(...parts);
}

function showGroups(plan, list)
{
    let ok = plan.groups.size > 0;
    for (const [name, files] of plan.groups)
    {
        const result = list
            ? null
            : execute(files, plan.policy);
        report(
            name,
            files,
            result,
        );
        explain(
            plan,
            files,
            list,
        );
        if (result && !result.ok)
        {
            ok = false;
        }
    }
    if (plan.incomplete.size)
    {
        console.error([...plan.incomplete, words.partial].join(words.line));
        return false;
    }
    return ok;
}

/**
 * Report all selected groups. A disabled file, unknown change, timeout or empty batch fails closed.
 * @param {string[]} args Changed command arguments.
 * @returns {boolean} Whether the plan is complete and every requested run passed.
 */
export function RunChangedTests(args)
{
    const {
        paths,
        source,
        list,
    } = ChangedPaths(args);
    if (!paths.length)
    {
        line(source, words.unchanged);
        return true;
    }
    const plan = ChangedPlan(paths);
    const count = text(
        paths.length,
        paths.length === 1
            ? words.path
            : words.input,
    );
    line(
        source,
        count,
        list
            ? words.list
            : words.summary,
    );
    return showGroups(plan, list);
}
