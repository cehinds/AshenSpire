// tests/checkers/generatedFilesCurrent.mjs — each generated file matches its generator now.
// criteria.commands lists { name, argv }: node runs argv, and a non-zero exit means stale.

import { spawnSync } from 'node:child_process';

const TEXT_ENCODING = 'utf8';
const LINE_BREAK = /\r?\n/;
const DETAIL_JOINER = ' | ';

function outputTail(run, lines)
{
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}${run.error?.message ?? ''}`;
    return output
        .split(LINE_BREAK)
        .filter(Boolean)
        .slice(-lines)
        .join(DETAIL_JOINER);
}

function commandResult(
    command,
    root,
    criteria,
)
{
    const off = criteria.off ?? {};
    if (command.name in off)
    {
        return {
            name: command.name,
            ok: true,
            detail: off[command.name],
        };
    }
    const run = spawnSync(
        process.execPath,
        command.argv,
        {
            cwd: root,
            encoding: TEXT_ENCODING,
        },
    );
    return {
        name: command.name,
        ok: run.status === 0,
        detail: outputTail(run, criteria.detailLines),
    };
}

export function Check({ criteria, root })
{
    if (!Array.isArray(criteria.commands) || !Number.isSafeInteger(criteria.detailLines))
    {
        throw new Error(
            'criteria.commands must list { name, argv } and detailLines a whole number',
        );
    }
    return criteria.commands.map(command =>
        commandResult(
            command,
            root,
            criteria,
        )
    );
}
