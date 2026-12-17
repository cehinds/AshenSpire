#!/usr/bin/env node
// tools/changelog-fragments.mjs — ONE RECEIPT FILE PER PULL REQUEST, FOLDED AFTER MERGE.
//
// A pull request writes its receipt as its own new file, changelog.d/<N>.md, and never
// edits CHANGELOG.md. Two open pull requests then touch no common line, so a merge into
// dev cannot make the other conflict. After the merge, build-stamp folds every fragment
// into CHANGELOG.md, stamps it with the box, and deletes the fragment (build-stamp.mjs).
// Paths, shapes and words live in tools/changelog-fragments.json.
//
// Usage
//   node tools/changelog-fragments.mjs --check   every fragment is one-line receipt bullets
//                                                the changelog parser accepts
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
import CONFIG from './changelog-fragments.json' with { type: 'json' };

export const FragmentConfig = CONFIG;

const FILES = CONFIG.files;
const FORMAT = CONFIG.format;
const FLAGS = CONFIG.flags;
const EXIT = CONFIG.exit;
const TEXT = CONFIG.text;
const RECEIPT_LINK = /\/pull\/(\d+)\)/;
const LINK_AND_STAMP = /(\/pull\/\d+\))(?:,\s*`[^`\n]*`)?/;
const GROUP_HEADING = /^## (?:\d{4}-\d{2}-\d{2}\b|\d+\.\d+\.\d+ — \d{4}-\d{2}-\d{2}$)/;
const HEADING_DATE = /(\d{4}-\d{2}-\d{2})/;
const PLACEHOLDER = /\{(\w+)\}/g;
const ERROR_LINE = /^\w*Error:/;
const TOOLS_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = join(TOOLS_DIR, FILES.repoFromTools);
const PARSER = join(DEFAULT_ROOT, ...FILES.parser);

// A config text with each {name} replaced by values[name]; unknown names stay as written.
export function FillText(template, values)
{
    return template.replace(PLACEHOLDER, (placeholder, key) =>
    {
        return key in values
            ? String(values[key])
            : placeholder;
    });
}

function say(template, values = {})
{
    console.log(FillText(template, values));
}

function rootFromArgs(argv)
{
    const at = argv.indexOf(FLAGS.root);
    const given = at >= 0
        ? argv[at + 1]
        : null;
    return given
        ? pathResolve(given)
        : DEFAULT_ROOT;
}

function isFragmentName(name)
{
    return name.endsWith(FILES.fragmentExtension) && name !== FILES.fragmentReadme;
}

function readText(path)
{
    return readFileSync(path, FILES.encoding);
}

// Every fragment under root, sorted by file name: [{ name, path, text }].
export function ListFragments(root)
{
    const dir = join(root, FILES.fragmentDir);
    if (!existsSync(dir))
    {
        return [];
    }
    return readdirSync(dir)
        .filter(isFragmentName)
        .sort()
        .map((file) =>
        {
            const path = join(dir, file);
            return {
                name: FillText(FORMAT.fragmentName, { dir: FILES.fragmentDir, file }),
                path,
                text: readText(path),
            };
        });
}

// The receipt lines of one fragment, and what is wrong with it. A fragment holds one or
// more one-line receipt bullets, each linking its pull request, and nothing else.
export function FragmentReceipts(fragment)
{
    const lines = fragment.text
        .split(FORMAT.newline)
        .map((line) => line.trimEnd())
        .filter((line) => line !== '');
    const problems = [];
    const pulls = [];
    for (const line of lines)
    {
        const link = RECEIPT_LINK.exec(line);
        if (!line.startsWith(FORMAT.bulletPrefix) || !link)
        {
            problems.push(FillText(TEXT.notBullet, { name: fragment.name, line }));
            continue;
        }
        pulls.push(link[1]);
    }
    if (!lines.length)
    {
        problems.push(FillText(TEXT.empty, { name: fragment.name }));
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
        .join(FORMAT.newline);
}

// The receipt with its stamp set to `stamp`, whether it carried one or not.
export function StampLine(line, stamp)
{
    return line.replace(LINK_AND_STAMP, (match, link) =>
    {
        return FillText(FORMAT.stampedLink, { link, stamp });
    });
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
        throw new Error(TEXT.noGroup);
    }
    if (headingDate(lines[newest]) >= today)
    {
        const afterHeading = newest + 1;
        const first = lines[afterHeading].trim() === ''
            ? afterHeading + 1
            : afterHeading;
        lines.splice(first, 0, ...receipts);
        return lines;
    }
    const heading = FillText(FORMAT.heading, { today });
    lines.splice(newest, 0, heading, '', ...receipts, '');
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
    const lines = insertAtTop(changelogText.split(FORMAT.newline), receipts, today);
    return {
        text: lines.join(FORMAT.newline),
        pulls,
        problems,
    };
}

export function UtcToday(now = new Date())
{
    return now.toISOString().slice(0, FORMAT.isoDateLength);
}

// Folds every fragment under root into its CHANGELOG.md and deletes the fragments.
// Returns { pulls, problems, files }; on a problem nothing is written or deleted.
export function FoldInto(root, stamp, today = UtcToday())
{
    const changelogPath = join(root, FILES.changelog);
    const fragments = ListFragments(root);
    const folded = FoldFragments(readText(changelogPath), fragments, { stamp, today });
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

// The stamp buildordinal.json under root names.
export function BoxStamp(root)
{
    return FillText(FORMAT.stamp, JSON.parse(readText(join(root, FILES.box))));
}

function runParser(scratch)
{
    const result = spawnSync(process.execPath, [
        PARSER,
        FLAGS.root,
        scratch,
        FLAGS.write,
    ], { encoding: FILES.encoding });
    if (result.status === EXIT.green)
    {
        return null;
    }
    const output = (result.stdout + result.stderr).trim().split(FORMAT.newline);
    const errorLine = output.find((line) => ERROR_LINE.test(line));
    return errorLine
        ? errorLine.trim()
        : output.slice(-FORMAT.parserTailLines).join(FORMAT.parserTailJoiner);
}

function parseFold(root, foldedText)
{
    const scratch = mkdtempSync(join(tmpdir(), FILES.scratchPrefix));
    try
    {
        writeFileSync(join(scratch, FILES.changelog), foldedText);
        mkdirSync(join(scratch, ...FILES.generatedDir), { recursive: true });
        copyFileSync(join(root, FILES.box), join(scratch, FILES.box));
        return runParser(scratch);
    }
    finally
    {
        rmSync(scratch, { recursive: true, force: true });
    }
}

// THE REAL PARSER JUDGES THE FOLD. A bullet with a link can still be a receipt
// about-changelog refuses (a summary that is not bold), which would stop build-stamp after
// the merge. about-changelog --write, the parse build-stamp runs, reads the fold in a scratch
// tree. Returns null when it accepts the fold, else the reason.
export function ParserVerdict(root, stamp = BoxStamp(root), today = UtcToday())
{
    const fragments = ListFragments(root);
    if (!fragments.length)
    {
        return null;
    }
    const text = readText(join(root, FILES.changelog));
    const folded = FoldFragments(text, fragments, { stamp, today });
    if (folded.problems.length)
    {
        return folded.problems.join(FORMAT.problemJoiner);
    }
    return parseFold(root, folded.text);
}

function checkMode(root)
{
    const fragments = ListFragments(root);
    const problems = fragments.flatMap((fragment) => FragmentReceipts(fragment).problems);
    problems.forEach((problem) => say(TEXT.fail, { problem }));
    if (problems.length)
    {
        say(TEXT.malformed, { count: problems.length });
        return EXIT.finding;
    }
    const reason = ParserVerdict(root);
    if (reason !== null)
    {
        say(TEXT.refused, { reason });
        say(TEXT.refusedVerdict);
        return EXIT.finding;
    }
    say(TEXT.ok, { count: fragments.length });
    return EXIT.green;
}

function foldMode(root)
{
    const result = FoldInto(root, BoxStamp(root));
    result.problems.forEach((problem) => say(TEXT.fail, { problem }));
    if (result.problems.length)
    {
        say(TEXT.foldNothing);
        return EXIT.finding;
    }
    result.files.forEach((file) => say(TEXT.folded, { file }));
    say(TEXT.foldDone, { count: result.files.length });
    return EXIT.green;
}

function main(argv)
{
    const root = rootFromArgs(argv);
    try
    {
        if (argv.includes(FLAGS.fold))
        {
            return foldMode(root);
        }
        if (argv.includes(FLAGS.check))
        {
            return checkMode(root);
        }
    }
    catch (error)
    {
        console.error(FillText(TEXT.harness, { error: error.message }));
        return EXIT.harness;
    }
    console.error(TEXT.usage);
    return EXIT.harness;
}

const invoked = process.argv[1] && fileURLToPath(import.meta.url) === pathResolve(process.argv[1]);
if (invoked)
{
    process.exit(main(process.argv.slice(FLAGS.firstArgument)));
}
