import { existsSync, realpathSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { FileSelection, RunnerSettings } from '../../tests/helpers/test-registry.mjs';
import { LoadRegistry } from '../../tests/helpers/test-registry-file.mjs';
import { LoadDisabledTests } from '../../tests/run-node-lanes.mjs';
import { RepoRoot, Settings } from './shared.mjs';

const config = Settings.changed;
const { safety, words } = config;
const pattern = new RegExp(safety.testPattern);
const fixture = new RegExp(safety.fixturePattern);
const invalid = new RegExp(safety.invalidPath);
const rules = config.routes.map(row => ({ ...row, pattern: new RegExp(row.match) }));

function filePresent(path)
{
    if (!pattern.test(path) || invalid.test(path) || path.includes(safety.backslash))
    {
        return false;
    }
    const absolute = resolve(RepoRoot, path);
    return existsSync(absolute) && statSync(absolute).isFile()
        && realpathSync(absolute) === resolve(realpathSync(RepoRoot), path);
}

function candidates(path)
{
    if (pattern.test(path))
    {
        return { why: words.direct, tests: [path] };
    }
    const match = fixture.exec(path);
    if (match)
    {
        const tests = safety.fixtureOwners
            .map(root => root + match[1] + safety.suffix)
            .filter(filePresent);
        if (tests.length)
        {
            return { why: words.fixture, tests };
        }
    }
    return rules.find(row => row.pattern.test(path));
}

function reasonOff(policy, file)
{
    if (!filePresent(file))
    {
        return words.removed;
    }
    const other = policy.lanes.elsewhere.get(file);
    if (other)
    {
        return [words.elsewhere, other].join(words.sep);
    }
    const selection = FileSelection(policy.registry, file);
    if (!selection.run || policy.disabled.files.has(file))
    {
        return selection.reason || policy.disabled.reason || words.off;
    }
    return null;
}

function select(plan, request)
{
    const {
        file,
        why,
        path,
    } = request;
    const blocked = reasonOff(plan.policy, file);
    if (blocked)
    {
        plan.incomplete.add([
            path,
            file,
            blocked,
        ].join(words.sep));
        return;
    }
    if (!plan.files.has(file))
    {
        plan.files.set(file, new Map());
    }
    plan.files.get(file).set(path, why);
}

function addPath(plan, path)
{
    const route = candidates(path);
    if (!route?.tests.length)
    {
        plan.incomplete.add([path, words.unmapped].join(words.sep));
        return;
    }
    for (const file of route.tests)
    {
        select(plan, {
            file,
            why: route.why,
            path,
        });
    }
}

function groupFiles(files)
{
    const groups = new Map();
    for (const file of [...files.keys()].sort())
    {
        const { name } = config.groups.find(row => new RegExp(row.match).test(file));
        if (!groups.has(name))
        {
            groups.set(name, []);
        }
        groups.get(name).push(file);
    }
    return groups;
}

/**
 * Resolve one local sample without enabling disabled tests or hiding an unmapped change.
 * @param {string[]} paths Repository-relative changed paths.
 * @param {object} registry Existing test policy.
 * @returns {object} Groups, per-file reasons, incomplete paths and applied switches.
 */
export function ChangedPlan(paths, registry = LoadRegistry())
{
    const plan = {
        files: new Map(),
        incomplete: new Set(),
        policy: {
            registry,
            lanes: RunnerSettings(registry).lanes,
            disabled: LoadDisabledTests(RepoRoot),
        },
    };
    for (const path of [...new Set(paths)].sort())
    {
        addPath(plan, path);
    }
    if (plan.incomplete.size)
    {
        select(plan, {
            file: config.fallback,
            why: words.fallback,
            path: words.unmapped,
        });
    }
    return { ...plan, groups: groupFiles(plan.files) };
}
