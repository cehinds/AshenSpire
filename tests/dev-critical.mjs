// Run only the selected cases. An accidentally renamed, skipped or duplicated case fails the gate.
import { run } from 'node:test';
import { TestNamePattern } from './helpers/test-registry.mjs';
import { resolve } from 'node:path';
import plan from './fixtures/dev-critical.json' with { type: 'json' };

const {
    cases,
    labels,
    concurrency,
    timeout,
} = plan;
const folder = import.meta.dirname;
const chosen = new Map(cases.map(entry => [entry.test, entry]));
const { limit, events } = plan;

if (!Number.isSafeInteger(limit) || limit < 1 || cases.length !== limit || chosen.size !== limit)
{
    throw new Error(labels.plan);
}

function exact(name)
{
    return new RegExp(TestNamePattern(name));
}

const files = [...new Set(cases.map(item => resolve(folder, item.file)))];
const testNamePatterns = cases.map(item => exact(item.test));
const completed = new Set();
const stream = run({
    files,
    testNamePatterns,
    concurrency,
    timeout,
});
for await (const event of stream)
{
    const { data, type } = event;
    if (type !== events.pass && type !== events.fail)
    {
        continue;
    }
    const item = chosen.get(data.name);
    const ok = item && !data.skip && !data.todo && !completed.has(item)
        && resolve(folder, item.file) === data.file && type === events.pass;
    if (ok)
    {
        completed.add(item);
        console.log(labels.pass, item.label);
    }
    else
    {
        process.exitCode = 1;
        console.error(
            labels.fail,
            item?.label ?? data.name,
            data.details?.error ?? data.skip ?? labels.missing,
        );
    }
}
if (completed.size !== limit)
{
    process.exitCode = 1;
    console.error(
        labels.missing,
        cases.filter(item => !completed.has(item)).map(item => item.label),
    );
}
console.log(completed.size, labels.count);
