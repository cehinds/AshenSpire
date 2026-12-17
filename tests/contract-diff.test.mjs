// Contract and engine-range versioning (tools/versioning): ranges, pins, breaking schema changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cases from './fixtures/versioning-contracts.json' with { type: 'json' };
import { ContractMajor, ContractProblems } from '../tools/versioning/contractDiff.mjs';
import { EnginePinProblems, ParseRange, Satisfies } from '../tools/versioning/engineRange.mjs';
import versioning from '../tools/versioning/versioningConfig.json' with { type: 'json' };

const ROOT = join(
    dirname(fileURLToPath(import.meta.url)),
    ...versioning.cli.repoRootFromTools,
);

function readContract(name)
{
    return JSON.parse(readFileSync(
        join(
            ROOT,
            cases.contractsDir,
            name,
        ),
        versioning.encoding,
    ));
}

test(cases.titles.ranges, () =>
{
    for (const rangeCase of cases.ranges)
    {
        assert.equal(
            Satisfies(rangeCase.version, rangeCase.range),
            rangeCase.satisfies,
            JSON.stringify(rangeCase),
        );
    }
});

test(cases.titles.invalidRanges, () =>
{
    for (const range of cases.invalidRanges)
    {
        assert.equal(
            ParseRange(range),
            null,
            range,
        );
        assert.equal(
            Satisfies(cases.ranges[0].version, range),
            false,
            range,
        );
    }
});

test(cases.titles.pins, () =>
{
    for (const pinCase of cases.pins)
    {
        const problems = EnginePinProblems(pinCase.author, pinCase.engine);
        assert.equal(
            problems.length,
            pinCase.problems,
            JSON.stringify(pinCase),
        );
        if (pinCase.match)
        {
            assert.ok(problems[0].includes(pinCase.match), problems[0]);
        }
    }
});

test(cases.titles.contractIds, () =>
{
    const names = readdirSync(join(ROOT, cases.contractsDir))
        .filter((name) => name.endsWith(cases.contractSuffix));
    assert.ok(names.length > 0);
    for (const name of names)
    {
        assert.notEqual(
            ContractMajor(readContract(name)),
            null,
            name,
        );
    }
});

test(cases.titles.contracts, () =>
{
    for (const contractCase of cases.contracts)
    {
        const problems = ContractProblems(
            cases.contractFile,
            contractCase.base,
            contractCase.head,
        );
        assert.equal(
            problems.length,
            contractCase.problems.length,
            contractCase.case,
        );
        contractCase.problems.forEach((expected, index) =>
        {
            assert.ok(problems[index].includes(expected), problems[index]);
        });
    }
});
