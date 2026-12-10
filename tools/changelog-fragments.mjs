#!/usr/bin/env node
// tools/changelog-fragments.mjs — ONE RECEIPT FILE PER PULL REQUEST, FOLDED AFTER MERGE.
//
// A pull request writes its receipt as its own new file, changelog.d/<N>.md, and never
// edits CHANGELOG.md. Two open pull requests then touch no common line, so a merge into
// dev cannot make the other conflict. After the merge, build-stamp folds every fragment
// into CHANGELOG.md, stamps it with the box, and deletes the fragment (build-stamp.mjs).
//
// Usage
//   node tools/changelog-fragments.mjs --check   every fragment is one-line receipt bullets
//   node tools/changelog-fragments.mjs --fold    write the fragments into CHANGELOG.md and
//                                                delete them (build-stamp does this itself)
//
// Exit 0 green, 1 a malformed fragment, 2 the harness could not run.

import { spawnSync } from 'node:child_process';
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    unlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve as pathResolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';

export const FRAGMENT_DIR = 'changelog.d';

const FRAGMENT_EXTENSION = '.md';
const FRAGMENT_README = 'README.md';
const BULLET_PREFIX = '- ';
const RECEIPT_LINK = /\/pull\/(\d+)\)/;
const LINK_AND_STAMP = /(\/pull\/\d+\))(?:,\s*`[^`\n]*`)?/;
const GROUP_HEADING = /^## (?:\d{4}-\d{2}-\d{2}\b|\d+\.\d+\.\d+ — \d{4}-\d{2}-\d{2}$)/;
const HEADING_DATE = /(\d{4}-\d{2}-\d{2})/;
const ISO_DATE_LENGTH = 10;
const EXIT_GREEN = 0;
const EXIT_FINDING = 1;
const EXIT_HARNESS = 2;
const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHANGELOG_FILE = 'CHANGELOG.md';
const BOX_FILE = 'buildordinal.json';
const PARSER = join(DEFAULT_ROOT, 'tools', 'about-changelog.mjs');
const PARSER_TAIL_LINES = 4;
const GENERATED_DIR = join('src', 'content');
const SCRATCH_PREFIX = 'changelog-fragments-';

function rootFromArgs(argv)
{
    const at = argv.indexOf('--root');
    const given = at >= 0
        ? argv[at + 1]
        : null;
    return given
        ? pathResolve(given)
        : DEFAULT_ROOT;
}

function isFragmentName(name)
{
    return name.endsWith(FRAGMENT_EXTENSION) && name !== FRAGMENT_README;
}

// Every fragment under root, sorted by file name: [{ name, path, text }].
export function ListFragments(root)
{
    const dir = join(root, FRAGMENT_DIR);
    if (!existsSync(dir))
    {
        return [];
    }
    return readdirSync(dir)
        .filter(isFragmentName)
        .sort()
        .map((name) =>
        {
            const path = join(dir, name);
            return {
                name: `${FRAGMENT_DIR}/${name}`,
                path,
                text: readFileSync(path, 'utf8'),
            };
        });
}

// The receipt lines of one fragment, and what is wrong with it. A fragment holds one or
// more one-line receipt bullets, each linking its pull request, and nothing else.
export function FragmentReceipts(fragment)
{
    const lines = fragment.text
        .split('\n')
        .map((line) => line.trimEnd())
        .filter((line) => line !== '');
    const problems = [];
    const pulls = [];
    for (const line of lines)
    {
        const link = RECEIPT_LINK.exec(line);
        if (!line.startsWith(BULLET_PREFIX) || !link)
        {
            const reason = 'is not a receipt bullet linking its pull request';
            problems.push(`${fragment.name}: \`${line}\` ${reason}`);
            continue;
        }
        pulls.push(link[1]);
    }
    if (!lines.length)
    {
        problems.push(`${fragment.name} is empty`);
    }
    return {
        lines,
        pulls,
        problems,
    };
}

// The text every fragment under root holds, for the receipts gate to read beside CHANGELOG.md.
export function FragmentCorpus(root)
{
    return ListFragments(root)
        .map((fragment) => fragment.text)
        .join('\n');
}

// The receipt with its stamp set to `stamp`, whether it carried one or not.
export function StampLine(line, stamp)
{
    return line.replace(LINK_AND_STAMP, (_, link) => `${link}, \`${stamp}\``);
}

function pullOf(line)
{
    return Number(RECEIPT_LINK.exec(line)[1]);
}

function newestGroupIndex(lines)
{
    return lines.findIndex((line) => GROUP_HEADING.test(line.trimEnd()));
}

function headingDate(line)
{
    const match = HEADING_DATE.exec(line);
    return match
        ? match[1]
        : '';
}

// Lines placed at the top of the newest group when it is dated today or later, else
// under a new `## <today>` heading opened above it.
function insertAtTop(lines, receipts, today)
{
    const newest = newestGroupIndex(lines);
    if (newest < 0)
    {
        throw new Error('CHANGELOG.md has no date group to fold receipts into');
    }
    if (headingDate(lines[newest]) >= today)
    {
        const first = lines[newest + 1].trim() === ''
            ? newest + 2
            : newest + 1;
        lines.splice(first, 0, ...receipts);
        return lines;
    }
    lines.splice(newest, 0, `## ${today}`, '', ...receipts, '');
    return lines;
}

// THE PURE CORE. Folds the fragments' receipts into the changelog text, newest pull
// request first, each stamped with `stamp`. Returns { text, pulls, problems }; a
// problem leaves the text unchanged, so a malformed fragment is never half-folded.
export function FoldFragments(changelogText, fragments, { stamp, today })
{
    const parsed = fragments.map(FragmentReceipts);
    const problems = parsed.flatMap((receipt) => receipt.problems);
    const pulls = parsed.flatMap((receipt) => receipt.pulls);
    if (problems.length || !fragments.length)
    {
        return {
            text: changelogText,
            pulls: problems.length
                ? []
                : pulls,
            problems,
        };
    }
    const receipts = parsed
        .flatMap((receipt) => receipt.lines)
        .map((line) => StampLine(line, stamp))
        .sort((left, right) => pullOf(right) - pullOf(left));
    const lines = insertAtTop(changelogText.split('\n'), receipts, today);
    return {
        text: lines.join('\n'),
        pulls,
        problems,
    };
}

export function UtcToday(now = new Date())
{
    return now.toISOString().slice(0, ISO_DATE_LENGTH);
}

// Folds every fragment under root into its CHANGELOG.md and deletes the fragments.
// Returns { pulls, problems, files }; on a problem nothing is written or deleted.
export function FoldInto(root, stamp, today = UtcToday())
{
    const changelogPath = join(root, 'CHANGELOG.md');
    const fragments = ListFragments(root);
    const text = readFileSync(changelogPath, 'utf8');
    const folded = FoldFragments(text, fragments, { stamp, today });
    if (folded.problems.length || !fragments.length)
    {
        return {
            pulls: folded.pulls,
            problems: folded.problems,
            files: [],
        };
    }
    writeFileSync(changelogPath, folded.text);
    fragments.forEach((fragment) => unlinkSync(fragment.path));
    return {
        pulls: folded.pulls,
        problems: [],
        files: fragments.map((fragment) => fragment.name),
    };
}

// THE REAL PARSER JUDGES THE FOLD. A fragment can be a bullet with a link and still be a
// receipt about-changelog refuses (a summary that is not bold), which would stop build-stamp
// after the merge. The fold is written to a scratch tree and about-changelog --write, the
// parse build-stamp runs, projects it there. Returns null when the parser accepts it, else the reason.
export function ParserVerdict(root, stamp = readStamp(root), today = UtcToday())
{
    const fragments = ListFragments(root);
    if (!fragments.length)
    {
        return null;
    }
    const text = readFileSync(join(root, CHANGELOG_FILE), 'utf8');
    const folded = FoldFragments(text, fragments, { stamp, today });
    if (folded.problems.length)
    {
        return folded.problems.join('; ');
    }
    const scratch = mkdtempSync(join(tmpdir(), SCRATCH_PREFIX));
    try
    {
        writeFileSync(join(scratch, CHANGELOG_FILE), folded.text);
        mkdirSync(join(scratch, GENERATED_DIR), { recursive: true });
        copyFileSync(join(root, BOX_FILE), join(scratch, BOX_FILE));
        return runParser(scratch);
    }
    finally
    {
        rmSync(scratch, { recursive: true, force: true });
    }
}

function runParser(scratch)
{
    const result = spawnSync(process.execPath, [
        PARSER,
        '--root',
        scratch,
        '--write',
    ], { encoding: 'utf8' });
    if (result.status === 0)
    {
        return null;
    }
    const output = `${result.stdout}${result.stderr}`.trim().split('\n');
    const errorLine = output.find((line) => /^\w*Error:/.test(line));
    return errorLine
        ? errorLine.trim()
        : output.slice(-PARSER_TAIL_LINES).join(' | ');
}

function readStamp(root)
{
    const box = JSON.parse(readFileSync(join(root, 'buildordinal.json'), 'utf8'));
    return `${box.release}.${box.ordinal}`;
}

function checkMode(root)
{
    const fragments = ListFragments(root);
    const problems = fragments.flatMap((fragment) => FragmentReceipts(fragment).problems);
    problems.forEach((problem) => console.log(`  FAIL  ${problem}`));
    if (problems.length)
    {
        console.log(`changelog-fragments: FAIL — ${problems.length} malformed fragment line(s)`);
        return EXIT_FINDING;
    }
    const refused = ParserVerdict(root);
    if (refused !== null)
    {
        console.log(`  FAIL  about-changelog refuses the folded receipts: ${refused}`);
        console.log('changelog-fragments: FAIL — a fragment would stop build-stamp after merge');
        return EXIT_FINDING;
    }
    console.log(`changelog-fragments: OK — ${fragments.length} fragment(s) well formed`);
    return EXIT_GREEN;
}

function foldMode(root)
{
    const result = FoldInto(root, readStamp(root));
    result.problems.forEach((problem) => console.log(`  FAIL  ${problem}`));
    if (result.problems.length)
    {
        console.log('changelog-fragments --fold: FAIL — nothing folded');
        return EXIT_FINDING;
    }
    result.files.forEach((file) => console.log(`  FOLDED  ${file}`));
    const count = result.files.length;
    console.log(`changelog-fragments --fold: ${count} fragment(s) folded into CHANGELOG.md`);
    return EXIT_GREEN;
}

function main(argv)
{
    const root = rootFromArgs(argv);
    try
    {
        if (argv.includes('--fold'))
        {
            return foldMode(root);
        }
        if (argv.includes('--check'))
        {
            return checkMode(root);
        }
    }
    catch (error)
    {
        console.error(`changelog-fragments: HARNESS COULD NOT RUN — ${error.message}`);
        return EXIT_HARNESS;
    }
    console.error('usage: node tools/changelog-fragments.mjs --check | --fold [--root <dir>]');
    return EXIT_HARNESS;
}

const invoked = process.argv[1] && fileURLToPath(import.meta.url) === pathResolve(process.argv[1]);
if (invoked)
{
    process.exit(main(process.argv.slice(2)));
}
