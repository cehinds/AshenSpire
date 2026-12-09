import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { WithAutoEnrolled } from './enrollment.mjs';
import { AuditNames, CreateProgram, IsAuthoredSource } from './naming.mjs';
import { FormatSource } from './format.mjs';
import { AuditStyle } from './style.mjs';
import { FixStyle } from './style-fix.mjs';
import { CONTRACT_NAMES, PLANNED_CONTRACT_NAMES } from '../../src/ui/contracts.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const readJson = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const STYLE_EXTENSIONS = /\.m?js$/;
const MODES = [
    'check',
    'naming',
    'inventory',
    'style',
    'format --write',
];

function findSource()
{
    const files = [];
    function walk(directory)
    {
        for (const entry of readdirSync(directory, { withFileTypes: true }))
        {
            const absolute = join(directory, entry.name);
            if (entry.isDirectory())
            {
                walk(absolute);
            }
            else if (entry.isFile())
            {
                const path = relative(root, absolute).replaceAll('\\', '/');
                if (IsAuthoredSource(path))
                {
                    files.push([path, absolute]);
                }
            }
        }
    }
    walk(join(root, 'src'));
    return new Map(files.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}

function validatePolicy(policy, files)
{
    for (const key of ['enrolled', 'formatProtected'])
    {
        const paths = policy[key];
        if (
            !Array.isArray(paths) || new Set(paths).size !== paths.length
            || !paths.every(path => files.has(path))
        )
        {
            throw new Error(`policy.json: ${key} must name distinct authored source files`);
        }
    }
    if (policy.enrolled.some(path => policy.formatProtected.includes(path)))
    {
        throw new Error('policy.json: hash-sensitive files cannot be enrolled');
    }
    validateStylePolicy(policy);
    const keys = new Set();
    if (!Array.isArray(policy.aliases))
    {
        throw new Error('policy.json: aliases must be a list');
    }
    for (const alias of policy.aliases)
    {
        const key = alias?.path + ':' + alias?.name;
        if (
            !alias || !policy.enrolled.includes(alias.path) || keys.has(key)
            || !/^[a-z][A-Za-z0-9]*$/.test(alias.name) || !/^[A-Z][A-Za-z0-9]*$/.test(alias.target)
            || !['binding', 'adapter'].includes(alias.kind) || typeof alias.reason !== 'string'
            || !alias.reason.trim()
        )
        {
            throw new Error(`policy.json: invalid compatibility alias ${key}`);
        }
        keys.add(key);
    }
}

function validateStylePolicy(policy)
{
    const paths = policy.styleEnrolled;
    const isValid = Array.isArray(paths)
        && new Set(paths).size === paths.length
        && paths.every(path => STYLE_EXTENSIONS.test(path) && existsSync(join(root, path)))
        && !paths.some(path => policy.formatProtected.includes(path));
    if (!isValid)
    {
        throw new Error('policy.json: styleEnrolled must name distinct .js or .mjs files');
    }
}

function styleFiles(policy)
{
    return new Map(policy.styleEnrolled.map(path => [
        path,
        join(root, path),
    ]));
}

function styleProblems(policy)
{
    const exemptExports = policy.aliases.map(alias => alias.name);
    const problems = [];
    for (const [path, absolute] of styleFiles(policy))
    {
        const text = readFileSync(absolute, 'utf8');
        problems.push(...AuditStyle(
            path,
            text,
            undefined,
            exemptExports,
        ));
    }
    for (const { path } of formatChanges(styleFiles(policy), policy.styleEnrolled))
    {
        problems.push(`${path}: format with npm run format`);
    }
    return problems;
}

function runStyle(policy)
{
    const problems = styleProblems(policy);
    if (problems.length)
    {
        throw new Error(problems.join('\n'));
    }
    console.log(`Checked style in ${policy.styleEnrolled.length} style-enrolled files`);
}

function fixStyleFile(absolute, path)
{
    const before = readFileSync(absolute, 'utf8');
    const after = FixStyle(path, before);
    if (after === before)
    {
        return false;
    }
    writeFileSync(absolute, after, 'utf8');
    return true;
}

// Style-enrolled files also get the line-break fixes; enrolled src files only get dprint.
function writeFormat(files, policy)
{
    const changes = formatChanges(files, policy.enrolled);
    for (const { absolute, after } of changes)
    {
        writeFileSync(absolute, after, 'utf8');
    }
    const styleChanged = [...styleFiles(policy)]
        .filter(([path, absolute]) => fixStyleFile(absolute, path));
    const changed = changes.length + styleChanged.length;
    const total = policy.enrolled.length + policy.styleEnrolled.length;
    console.log(`Formatted ${changed} of ${total} enrolled files`);
}

function contractProblems(files)
{
    const path = 'src/ui/contracts.js';
    const source = readFileSync(files.get(path), 'utf8');
    const isDeclared = name => new RegExp(`@(typedef \\{[^}]+\\}|callback) ${name}\\b`).test(source);
    const undeclared = (listName, names) => names
        .filter(name => !isDeclared(name))
        .map(name => `${path}: ${listName} lists ${name}, which has no @typedef or @callback`);
    const listedTwice = PLANNED_CONTRACT_NAMES
        .filter(name => CONTRACT_NAMES.includes(name))
        .map(name => `${path}: ${name} is both checked and planned`);

    return [
        ...undeclared(
            'CONTRACT_NAMES',
            CONTRACT_NAMES,
        ),
        ...undeclared(
            'PLANNED_CONTRACT_NAMES',
            PLANNED_CONTRACT_NAMES,
        ),
        ...listedTwice,
    ];
}

function syntaxProblems(program, files)
{
    const messages = [];
    for (const [path, absolute] of files)
    {
        const source = program.getSourceFile(absolute);
        for (const diagnostic of program.getSyntacticDiagnostics(source))
        {
            const line = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1;
            messages.push(
                `${path}:${line}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`,
            );
        }
    }
    return messages;
}

function formatChanges(files, paths)
{
    const changes = [];
    for (const path of paths)
    {
        const absolute = files.get(path);
        const before = readFileSync(absolute, 'utf8');
        const after = FormatSource(path, before);
        if (after !== before)
        {
            changes.push({ path, absolute, after });
        }
    }
    return changes;
}

function main(mode)
{
    if (!MODES.includes(mode))
    {
        throw new Error(`Use one of: ${MODES.join(', ')}`);
    }
    const files = findSource();
    const policy = WithAutoEnrolled(readJson('policy.json'), root);
    validatePolicy(policy, files);
    if (mode === 'format --write')
    {
        writeFormat(files, policy);
        return;
    }
    if (mode === 'style')
    {
        runStyle(policy);
        return;
    }

    const program = CreateProgram([...files.values()]);
    const diagnostics = syntaxProblems(program, files);
    if (diagnostics.length)
    {
        throw new Error(diagnostics.join('\n'));
    }
    const legacy = mode === 'inventory' ? {} : readJson('legacy-public.json');
    const result = AuditNames(program, files, policy, legacy);
    if (mode === 'inventory')
    {
        console.log(JSON.stringify(result.inventory, null, 2));
        return;
    }
    diagnostics.push(...result.diagnostics, ...contractProblems(files));
    if (mode === 'check')
    {
        for (const { path } of formatChanges(files, policy.enrolled))
        {
            diagnostics.push(`${path}: format with npm run code:format`);
        }
        diagnostics.push(...styleProblems(policy));
    }
    if (diagnostics.length)
    {
        throw new Error(diagnostics.join('\n'));
    }
    console.log(
        `Checked names in ${files.size} authored files and ${policy.enrolled.length} enrolled owners`,
    );
    console.log(
        `Contracts checked: ${CONTRACT_NAMES.join(', ')}`,
    );
    console.log(
        `Contracts declared, not yet checked: ${PLANNED_CONTRACT_NAMES.join(', ')}`,
    );
}

try
{
    main(process.argv.slice(2).join(' ') || 'check');
}
catch (error)
{
    console.error(error.message);
    process.exitCode = 1;
}
