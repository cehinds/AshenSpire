import { execFileSync } from 'node:child_process';
import { isAbsolute, relative, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { RepoRoot, Settings } from './shared.mjs';

const config = Settings.changed;
const {
    flags,
    git,
    safety,
    words,
} = config;

function invalid(message, value)
{
    throw new Error([
        message,
        value,
        flags.usage,
    ].join(words.space));
}

function checkPath(value)
{
    const normalized = value.replaceAll(safety.backslash, safety.separator);
    if (!normalized || new RegExp(safety.invalidPath).test(normalized))
    {
        invalid(words.pathError, value);
    }
    return normalized;
}

function explicitPath(value)
{
    if (!value || value.startsWith(flags.prefix))
    {
        invalid(words.argsError, value);
    }
    const path = resolve(RepoRoot, checkPath(value));
    const local = checkPath(relative(RepoRoot, path));
    if (isAbsolute(local) || resolve(RepoRoot, local) !== path || !existsSync(path))
    {
        invalid(words.notFound, local);
    }
    return local;
}

function parse(args)
{
    const paths = [];
    let base;
    let list = false;
    for (let index = 0; index < args.length; index++)
    {
        const arg = args[index];
        if (arg === flags.list)
        {
            list = true;
        }
        else if (!base && (arg === flags.base || arg.startsWith(flags.base + flags.assign)))
        {
            base = arg === flags.base
                ? args[++index]
                : arg.slice(flags.base.length + 1);
            if (!base || !new RegExp(git.basePattern).test(base))
            {
                invalid(words.baseError, base);
            }
        }
        else
        {
            const input = arg === flags.path
                ? args[++index]
                : arg;
            paths.push(explicitPath(input));
        }
    }
    if (base && paths.length)
    {
        invalid(words.argsError, base);
    }
    return {
        paths,
        list,
        base: base ?? config.base,
    };
}

function readGit(args)
{
    return execFileSync(
        git.program,
        args,
        {
            cwd: RepoRoot,
            encoding: config.encoding,
            maxBuffer: config.outputBytes,
            stdio: git.io,
            shell: false,
        },
    );
}

function detect(base, read)
{
    let ancestor;
    try
    {
        const revision = read([...git.commit, base + git.end]).trim();
        ancestor = read([...git.ancestor, revision]).trim();
        if (!ancestor)
        {
            invalid(words.baseError, base);
        }
    }
    catch
    {
        invalid(words.baseError, base);
    }
    const commands = [
        [
            ...git.changes,
            ancestor,
            ...git.committed,
        ],
        [...git.changes, ...git.staged],
        [...git.changes, ...git.working],
        git.untracked,
    ];
    return commands.flatMap(command => read(command).split(git.null).filter(Boolean));
}

/**
 * Collect branch and local changes, or use only the supplied repository paths.
 * @param {string[]} args Options following the changed flag.
 * @param {Function} read Git reader for repository or fixture output.
 * @returns {object} Sorted, unique repository paths and their source.
 */
export function ChangedPaths(args, read = readGit)
{
    const {
        paths,
        list,
        base,
    } = parse(args);
    const found = paths.length
        ? paths
        : detect(base, read);
    return {
        list,
        source: paths.length
            ? words.selected
            : base,
        paths: [...new Set(found)].sort(),
    };
}
