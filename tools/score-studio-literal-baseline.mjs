// Counts the literals each scanned source file writes down, for the literal ratchet test.
// What to scan and each file's allowed count live in the allowlist JSON, never here.
// Usage: node tools/score-studio-literal-baseline.mjs [--allowlist <file>] [--write]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IsExcluded, RatchetMax } from './ratchet-max.mjs';
import { FoldSplitCounts } from './lib/splitFrom.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_ALLOWLIST = 'tests/fixtures/score-studio-literal-allowlist.json';
const FLAGS = Object.freeze(
    {
        allowlist: '--allowlist',
        write: '--write',
        allowRaise: '--allow-raise',
    },
);
const JSON_INDENT = 2;
const COUNT_WIDTH = 5;
const POSIX_SEPARATOR = '/';
const NEWLINE = '\n';
const UNCAPPED = Number.POSITIVE_INFINITY;
const BACKSLASH = '\\';
const BACKTICK = '`';
const QUOTES = new Set(
    [
        '"',
        '\'',
    ],
);
const OPEN_BRACE = '{';
const CLOSE_BRACE = '}';
const SLASH = '/';
const STAR = '*';
const MINUS = '-';
const INTERPOLATION_START = '${';
const WHITESPACE = /\s/;
const DIGIT = /[0-9]/;
const IDENTIFIER_START = /[A-Za-z_$]/;
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*/;
const RADIX_NUMBER = /0[xXbBoO][0-9a-fA-F_]+/;
const DECIMAL_NUMBER = /\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?\d+)?/;
const FRACTION_NUMBER = /\.\d[\d_]*(?:[eE][+-]?\d+)?/;
const NUMBER_FORMS = [
    RADIX_NUMBER,
    DECIMAL_NUMBER,
    FRACTION_NUMBER,
].map(form => form.source);
const NUMBER = new RegExp(`^(?:${NUMBER_FORMS.join('|')})n?`);
const NUMBER_DECORATION = /[_n]/g;
const REGEX_FLAGS = /[a-z]/;
const VALUE_TOKENS = Object.freeze(
    {
        string: '<string>',
        template: '<template>',
        regex: '<regex>',
        number: '<number>',
        postfix: '<postfix>',
    },
);
const STEP_OPERATORS = [
    '++',
    '--',
];
// After these words a `/` opens a regular expression and a `-` is a sign.
const OPERATOR_WORDS = new Set(
    [
        'return',
        'typeof',
        'case',
        'do',
        'else',
        'in',
        'of',
        'new',
        'delete',
        'void',
        'throw',
        'yield',
        'await',
        'instanceof',
    ],
);
const VALUE_END_PUNCTUATION = new Set(
    [
        ')',
        ']',
        CLOSE_BRACE,
    ],
);
const SPECIFIER_KEYWORDS = Object.freeze(
    {
        from: 'from',
        importWord: 'import',
        withWord: 'with',
        type: 'type',
        openParen: '(',
        colon: ':',
    },
);
const RECENT_TOKENS = 4;
const BRACE_DEPTH = Object.freeze(
    {
        [OPEN_BRACE]: 1,
        [CLOSE_BRACE]: -1,
    },
);
const COMMENT_END = STAR + SLASH;

function emptyCounts()
{
    return {
        strings: 0,
        templateParts: 0,
        numbers: 0,
        total: 0,
    };
}

function lastToken(scan, back = 1)
{
    return scan.tokens[scan.tokens.length - back];
}

function pushToken(scan, token)
{
    scan.tokens.push(token);
    if (scan.tokens.length > RECENT_TOKENS)
    {
        scan.tokens.shift();
    }
}

function endsValue(token)
{
    if (token === undefined)
    {
        return false;
    }
    if (Object.values(VALUE_TOKENS).includes(token) || VALUE_END_PUNCTUATION.has(token))
    {
        return true;
    }
    return IDENTIFIER.test(token) && !OPERATOR_WORDS.has(token);
}

// The module path of an import or export, or a JSON import attribute, is wiring, not a value.
function isSpecifier(scan)
{
    const previous = lastToken(scan);
    if (previous === SPECIFIER_KEYWORDS.from || previous === SPECIFIER_KEYWORDS.importWord)
    {
        return true;
    }
    const beforePrevious = lastToken(scan, 2);
    if (previous === SPECIFIER_KEYWORDS.openParen)
    {
        return beforePrevious === SPECIFIER_KEYWORDS.importWord;
    }
    const isAttribute = previous === SPECIFIER_KEYWORDS.colon
        && beforePrevious === SPECIFIER_KEYWORDS.type
        && lastToken(scan, 3) === OPEN_BRACE
        && lastToken(scan, 4) === SPECIFIER_KEYWORDS.withWord;
    return isAttribute;
}

function count(scan, kind, text)
{
    if (text.length === 0 && !scan.rules.countEmptyStrings)
    {
        return;
    }
    scan.counts[kind] += 1;
    scan.counts.total += 1;
}

function skipComment(scan)
{
    const { source } = scan;
    const isLine = source[scan.index + 1] === SLASH;
    const closer = isLine
        ? NEWLINE
        : COMMENT_END;
    const end = source.indexOf(closer, scan.index + SLASH.length + 1);
    scan.index = end === -1
        ? source.length
        : end + closer.length;
}

function readString(scan)
{
    const { source } = scan;
    const quote = source[scan.index];
    const start = scan.index + 1;
    let index = start;
    while (index < source.length && source[index] !== quote)
    {
        index += source[index] === BACKSLASH
            ? 2
            : 1;
    }
    scan.index = index + 1;
    return source.slice(start, index);
}

function readInterpolation(scan)
{
    scan.index += INTERPOLATION_START.length;
    const outerTokens = scan.tokens;
    scan.tokens = [];
    scanCode(scan, true);
    scan.tokens = outerTokens;
}

function readTemplate(scan)
{
    const { source } = scan;
    scan.index += 1;
    let part = '';
    while (scan.index < source.length && source[scan.index] !== BACKTICK)
    {
        if (source.startsWith(INTERPOLATION_START, scan.index))
        {
            count(scan, 'templateParts', part);
            part = '';
            readInterpolation(scan);
            continue;
        }
        const step = source[scan.index] === BACKSLASH
            ? 2
            : 1;
        part += source.slice(scan.index, scan.index + step);
        scan.index += step;
    }
    count(scan, 'templateParts', part);
    scan.index += 1;
}

function skipRegex(scan)
{
    const { source } = scan;
    let inClass = false;
    scan.index += 1;
    while (scan.index < source.length && source[scan.index] !== NEWLINE)
    {
        const character = source[scan.index];
        if (character === BACKSLASH)
        {
            scan.index += 2;
            continue;
        }
        scan.index += 1;
        if (character === SLASH && !inClass)
        {
            break;
        }
        inClass = character === '['
            || (inClass && character !== ']');
    }
    while (scan.index < source.length && REGEX_FLAGS.test(source[scan.index]))
    {
        scan.index += 1;
    }
}

function readNumber(scan)
{
    const text = NUMBER.exec(scan.source.slice(scan.index))[0];
    scan.index += text.length;
    const isNegative = lastToken(scan) === MINUS && !endsValue(lastToken(scan, 2));
    const magnitude = Number(text.replace(NUMBER_DECORATION, ''));
    const value = isNegative
        ? -magnitude
        : magnitude;
    if (!scan.rules.ignoredNumbers.includes(value))
    {
        scan.counts.numbers += 1;
        scan.counts.total += 1;
    }
}

function startsNumber(source, index)
{
    const character = source[index];
    return DIGIT.test(character)
        || (character === '.' && DIGIT.test(source[index + 1] ?? ''));
}

function scanLiteral(scan)
{
    const character = scan.source[scan.index];
    if (QUOTES.has(character))
    {
        const specifier = isSpecifier(scan);
        const text = readString(scan);
        if (!specifier)
        {
            count(scan, 'strings', text);
        }
        pushToken(scan, VALUE_TOKENS.string);
        return true;
    }
    if (character === BACKTICK)
    {
        readTemplate(scan);
        pushToken(scan, VALUE_TOKENS.template);
        return true;
    }
    if (startsNumber(scan.source, scan.index))
    {
        readNumber(scan);
        pushToken(scan, VALUE_TOKENS.number);
        return true;
    }
    return false;
}

function scanSlash(scan)
{
    const next = scan.source[scan.index + 1];
    if (next === SLASH || next === STAR)
    {
        skipComment(scan);
        return true;
    }
    if (endsValue(lastToken(scan)))
    {
        return false;
    }
    skipRegex(scan);
    pushToken(scan, VALUE_TOKENS.regex);
    return true;
}

function scanWord(scan)
{
    const word = IDENTIFIER.exec(scan.source.slice(scan.index))[0];
    scan.index += word.length;
    pushToken(scan, word);
}

// A `++` or `--` after a value is postfix and ends that value, so a following `/` divides.
function scanStep(scan)
{
    const step = STEP_OPERATORS.find(operator => scan.source.startsWith(operator, scan.index));
    if (step === undefined)
    {
        return false;
    }
    scan.index += step.length;
    const token = endsValue(lastToken(scan))
        ? VALUE_TOKENS.postfix
        : step;
    pushToken(scan, token);
    return true;
}

// Returns at the brace that closes a template interpolation when `inInterpolation` is set.
function scanCode(scan, inInterpolation)
{
    let depth = 0;
    while (scan.index < scan.source.length)
    {
        const character = scan.source[scan.index];
        if (WHITESPACE.test(character))
        {
            scan.index += 1;
            continue;
        }
        if ((character === SLASH && scanSlash(scan)) || scanLiteral(scan))
        {
            continue;
        }
        if (IDENTIFIER_START.test(character))
        {
            scanWord(scan);
            continue;
        }
        if (scanStep(scan))
        {
            continue;
        }
        scan.index += 1;
        if (inInterpolation && character === CLOSE_BRACE && depth === 0)
        {
            return;
        }
        depth += BRACE_DEPTH[character] ?? 0;
        pushToken(scan, character);
    }
}

function toPosix(path)
{
    return path.split(sep).join(POSIX_SEPARATOR);
}

function walk(directory, extension, found)
{
    for (const entry of readdirSync(directory, { withFileTypes: true }))
    {
        const path = join(directory, entry.name);
        if (entry.isDirectory())
        {
            walk(path, extension, found);
            continue;
        }
        if (entry.name.endsWith(extension))
        {
            found.push(path);
        }
    }
    return found;
}

function parseArgs(argv)
{
    const allowlistIndex = argv.indexOf(FLAGS.allowlist);
    const allowlist = allowlistIndex === -1
        ? DEFAULT_ALLOWLIST
        : argv[allowlistIndex + 1];
    return {
        allowlist,
        write: argv.includes(FLAGS.write),
        allowRaise: argv.includes(FLAGS.allowRaise),
    };
}

function printCounts(measured)
{
    const rows = Object.entries(measured).sort((left, right) => right[1].total - left[1].total);
    for (const [path, counts] of rows)
    {
        console.log(`${FormatCount(counts.total)}  ${path}`);
    }
    const sum = rows.reduce((total, [, counts]) => total + counts.total, 0);
    console.log(`${FormatCount(sum)}  total in ${rows.length} files`);
}

// A count right-aligned for the per-file listing.
export function FormatCount(total)
{
    return String(total).padStart(COUNT_WIDTH);
}

// Literal counts for one source text under the allowlist's scan rules.
export function CountLiterals(source, rules)
{
    const scan = {
        source,
        rules,
        index: 0,
        tokens: [],
        counts: emptyCounts(),
    };
    scanCode(scan, false);
    return scan.counts;
}

// Every file the allowlist's scan section names, as repo-relative POSIX paths, sorted.
export function ScanTargets(scanRules, root = ROOT)
{
    const extensions = [scanRules.extension].flat();
    const fromRoots = scanRules.roots.flatMap(
        folder => extensions.flatMap(extension => walk(join(root, folder), extension, [])),
    );
    const relativePaths = fromRoots.map(path => toPosix(relative(root, path)));
    const targets = [...new Set([...relativePaths, ...scanRules.extraFiles])];
    return targets.filter(path => !IsExcluded(path, scanRules.exclude)).sort();
}

// Literal counts for every scanned file, keyed by repo-relative path. A split file's parts
// (scan.splitFrom) are summed into the file they came from, which keeps the one max.
export function MeasureFiles(scanRules, root = ROOT)
{
    const measured = {};
    for (const path of ScanTargets(scanRules, root))
    {
        measured[path] = CountLiterals(readFileSync(join(root, path), 'utf8'), scanRules);
    }
    return FoldSplitCounts(measured, scanRules.splitFrom);
}

// The cap for a file: its entry's max, else the unlisted max, else none (a missing entry).
export function MaxFor(path, allowlist)
{
    const entry = allowlist.files[path];
    return entry === undefined
        ? allowlist.scan.unlistedMax
        : entry.max;
}

// Files holding more literals than their cap, as "path: count > max" lines.
export function FindOverMax(measured, allowlist)
{
    return Object.entries(measured)
        .filter(([path, counts]) => counts.total > (MaxFor(path, allowlist) ?? UNCAPPED))
        .map(([path, counts]) => `${path}: ${counts.total} > ${MaxFor(path, allowlist)}`);
}

// Reads an allowlist JSON from a repo-relative path.
export function LoadAllowlist(path = DEFAULT_ALLOWLIST, root = ROOT)
{
    return JSON.parse(readFileSync(join(root, path), 'utf8'));
}

function listedEntries(allowlist, measured, allowRaise)
{
    const unlisted = allowlist.scan.unlistedMax;
    const paths = new Set([...Object.keys(measured), ...Object.keys(allowlist.files)]);
    const files = {};
    const refused = [];
    for (const path of [...paths].sort())
    {
        const previous = allowlist.files[path]?.max ?? unlisted;
        const found = measured[path]?.total ?? 0;
        const result = RatchetMax(previous, found, allowRaise);
        if (result.refused)
        {
            refused.push(`${path}: ${found} > ${previous}`);
        }
        if (result.next > unlisted)
        {
            files[path] = { max: result.next };
        }
    }
    return {
        files,
        refused,
    };
}

// The files section after a register run. With an unlistedMax the baseline only shrinks: a
// raise is refused unless allowRaise, and an entry at the unlisted max or a gone file is dropped.
export function RegisterMaxes(allowlist, measured, allowRaise)
{
    if (allowlist.scan.unlistedMax !== undefined)
    {
        return listedEntries(allowlist, measured, allowRaise);
    }
    const files = {};
    for (const [path, counts] of Object.entries(measured))
    {
        files[path] = { max: counts.total };
    }
    return {
        files,
        refused: [],
    };
}

function main()
{
    const options = parseArgs(process.argv.slice(2));
    const allowlist = LoadAllowlist(options.allowlist);
    const measured = MeasureFiles(allowlist.scan);
    printCounts(measured);
    if (!options.write)
    {
        return;
    }
    const { files, refused } = RegisterMaxes(allowlist, measured, options.allowRaise);
    refused.forEach(line => console.log(`refused: ${line}`));
    const updated = {
        ...allowlist,
        files,
    };
    const text = JSON.stringify(updated, null, JSON_INDENT) + NEWLINE;
    writeFileSync(join(ROOT, options.allowlist), text);
    console.log(`wrote ${options.allowlist}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    main();
}
