// tests/checkers/templates/commandSucceeds.mjs — each command exits 0 when node runs it.
// criteria: commands [{ name, argv }], detailLines; a command in criteria.off is never run.

import { spawnSync } from 'node:child_process';
import TemplateConfig from './templates.json' with { type: 'json' };
import { Result } from './templateKit.mjs';

const TEXT_ENCODING = 'utf8';
const LINE_BREAK = /\r?\n/;
const DETAIL_JOINER = TemplateConfig.words.outputJoiner;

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
        return Result(
            command.name,
            true,
            off[command.name],
        );
    }
    const run = spawnSync(
        process.execPath,
        command.argv,
        {
            cwd: root,
            encoding: TEXT_ENCODING,
        },
    );
    return Result(
        command.name,
        run.status === 0,
        outputTail(run, criteria.detailLines),
    );
}

export function Run({ criteria, root })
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
