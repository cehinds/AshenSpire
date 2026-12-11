// tests/checkers/toolsIndexed.mjs — tools/README.md names every tracked tool, and only those.
// The index is hand-written, so both directions are checked against `git ls-files`.

import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';

const README_CONFIG = 'readme';
const DEFAULT_README = 'tools/README.md';
const ATTIC_FOLDER = 'attic';
const ATTIC_HEADING = /attic/i;
const HEADING_LINE = /^#{1,6}\s/;
const TABLE_ROW = '|';
const TICKED_NAME = /`([^`]+)`/g;
const LINE_BREAK = /\r?\n/;
const PATH_SEPARATOR = '/';
const GIT_LIST_BUFFER = 64 * 1024 * 1024;
const NAME_SEPARATOR = ' › ';
const TOOL_EXT = /\.(mjs|cjs|py|sh|ps1|bat)$/;

function firstCellNames(line)
{
    const cell = line.split(TABLE_ROW)[1] ?? '';
    return [...cell.matchAll(TICKED_NAME)].map(match => match[1]);
}

// The names a README's table first columns hold; rows under an Attic heading go to `attic`.
export function ParseReadme(text)
{
    const main = new Set();
    const attic = new Set();
    let inAttic = false;
    for (const line of text.split(LINE_BREAK))
    {
        if (HEADING_LINE.test(line))
        {
            inAttic = ATTIC_HEADING.test(line);
            continue;
        }
        if (!line.startsWith(TABLE_ROW))
        {
            continue;
        }
        const target = inAttic
            ? attic
            : main;
        firstCellNames(line).forEach(name => target.add(name));
    }
    return {
        main,
        attic,
    };
}

function sortOne(sorted, parts)
{
    const [first, second] = parts;
    if (parts.length === 1)
    {
        if (TOOL_EXT.test(first))
        {
            sorted.top.add(first);
        }
        return;
    }
    if (first !== ATTIC_FOLDER)
    {
        sorted.dirs.add(`${first}${PATH_SEPARATOR}`);
        return;
    }
    if (parts.length === 2 && TOOL_EXT.test(second))
    {
        sorted.attic.add(second);
    }
}

function sortTracked(files, folder)
{
    const sorted = {
        top: new Set(),
        dirs: new Set(),
        attic: new Set(),
    };
    for (const file of files.filter(path => path.startsWith(folder)))
    {
        const parts = file.slice(folder.length).split(PATH_SEPARATOR);
        sortOne(sorted, parts);
    }
    return sorted;
}

function result(
    name,
    ok,
    detail,
)
{
    return {
        name,
        ok,
        detail,
    };
}

function trackedResults(
    sorted,
    listed,
    folder,
    readmePath,
)
{
    const atticPath = `${folder}${ATTIC_FOLDER}${PATH_SEPARATOR}`;
    return [
        ...[...sorted.top].sort().map(name =>
            result(
                `${folder}${name}`,
                listed.main.has(name),
                `${folder}${name} is tracked but has no row in ${readmePath}`,
            )
        ),
        ...[...sorted.dirs].sort().map(name =>
            result(
                `${folder}${name}`,
                listed.main.has(name),
                `${folder}${name} is a tracked folder but has no row in ${readmePath}`,
            )
        ),
        ...[...sorted.attic].sort().map(name =>
            result(
                `${atticPath}${name}`,
                listed.attic.has(name),
                `${atticPath}${name} is tracked but not in the README Attic section`,
            )
        ),
    ];
}

function listedResults(
    files,
    listed,
    folder,
    readmePath,
)
{
    const tracked = new Set(files);
    const atticPath = `${folder}${ATTIC_FOLDER}${PATH_SEPARATOR}`;
    const existsUnder = (base, name) =>
        name.endsWith(PATH_SEPARATOR)
            ? files.some(file => file.startsWith(`${base}${name}`))
            : tracked.has(`${base}${name}`);
    const exists = name => existsUnder(
        folder,
        name,
    );
    return [
        ...[...listed.main].sort().map(name =>
            result(
                `${readmePath}${NAME_SEPARATOR}${name}`,
                exists(name),
                `README row names \`${name}\`, which is not tracked under ${folder}`,
            )
        ),
        ...[...listed.attic].sort().map(name =>
            result(
                `${readmePath}${NAME_SEPARATOR}${name}`,
                existsUnder(
                    atticPath,
                    name,
                ),
                `README Attic row names \`${name}\`, which is not tracked under ${atticPath}`,
            )
        ),
    ];
}

// One result per tracked tool, folder and README name, so each gap is named on its own.
export function ReadmeResults(
    readmeText,
    files,
    readmePath = DEFAULT_README,
)
{
    const folder = `${dirname(readmePath)}${PATH_SEPARATOR}`;
    const listed = ParseReadme(readmeText);
    return [
        ...trackedResults(
            sortTracked(files, folder),
            listed,
            folder,
            readmePath,
        ),
        ...listedResults(
            files,
            listed,
            folder,
            readmePath,
        ),
    ];
}

// The failing details alone, in the order ReadmeResults lists them.
export function CheckReadme(
    readmeText,
    files,
    readmePath = DEFAULT_README,
)
{
    return ReadmeResults(
        readmeText,
        files,
        readmePath,
    )
        .filter(item => !item.ok)
        .map(item => item.detail);
}

function trackedFiles(root, folder)
{
    return execFileSync(
        'git',
        [
            'ls-files',
            '-z',
            '--',
            folder,
        ],
        {
            cwd: root,
            encoding: 'utf8',
            maxBuffer: GIT_LIST_BUFFER,
        },
    )
        .split('\0')
        .filter(Boolean);
}

export function Check({
    configs,
    criteria,
    root,
})
{
    const [readme] = configs[README_CONFIG] ?? [];
    if (!readme)
    {
        throw new Error(`config ${README_CONFIG} must name the tools README`);
    }
    const files = criteria.trackedFiles ?? trackedFiles(root, dirname(readme.path));
    return ReadmeResults(
        readme.text,
        files,
        readme.path,
    );
}
