// The Code view's pure model: where JSON text goes wrong, where the caret is, and the check that
// runs before anything is applied. The caller passes the document, so a test can feed fixtures.
import explorer from '../config/explorerConfig.js';

const { json } = explorer;
const FIRST_LINE = 1;
const FIRST_COLUMN = 1;
const START = 0;
const MATCH_GROUP = 1;
const NO_LINE = null;
const LAST = -1;

function lineAtPosition(text, position)
{
    return text.slice(START, position).split(json.lineBreak).length;
}

function lineOfMessage(text, message)
{
    if (message.includes(json.endPattern))
    {
        return LineCount(text);
    }
    const lineMatch = new RegExp(json.linePattern).exec(message);
    if (lineMatch)
    {
        return Number(lineMatch[MATCH_GROUP]);
    }
    const positionMatch = new RegExp(json.positionPattern).exec(message);
    return positionMatch
        ? lineAtPosition(text, Number(positionMatch[MATCH_GROUP]))
        : NO_LINE;
}

/** Null when the text is JSON, else { line (null when unknown), message }. */
export function JsonProblem(text)
{
    try
    {
        JSON.parse(text);
        return null;
    }
    catch (error)
    {
        return {
            line: lineOfMessage(text, error.message),
            message: error.message,
        };
    }
}

/** The caret's line and column, both counted from 1. */
export function CaretPosition(text, caret)
{
    const lines = text.slice(START, caret).split(json.lineBreak);
    return {
        line: lines.length,
        column: lines.at(LAST).length + FIRST_COLUMN,
    };
}

function topLevelKeyOf(line)
{
    const prefix = ' '.repeat(json.indent);
    const match = new RegExp(`^${prefix}"([^"]+)":`).exec(line);
    return match
        ? match[MATCH_GROUP]
        : null;
}

function offsetOfLine(lines, lineIndex)
{
    return lines
        .slice(START, lineIndex)
        .reduce((sum, line) => sum + line.length + json.lineBreak.length, START);
}

function keySpans(lines)
{
    const starts = [];
    lines.forEach((line, at) =>
    {
        if (topLevelKeyOf(line) !== null)
        {
            starts.push(at);
        }
    });
    return starts.map((at, order) => (
        {
            key: topLevelKeyOf(lines[at]),
            first: at,
            last: (starts[order + 1] ?? lines.length - FIRST_LINE) - FIRST_LINE,
        }
    ));
}

/**
 * Where the top-level keys sit in a pretty-printed JSON text: from the first line of the first
 * key found to the last line of the last one, so every key asked for is inside the selection.
 * Returns { startLine, endLine (from 1), start, end (text offsets) }, or null when none is there.
 */
export function KeyLineRange(text, keys)
{
    const lines = text.split(json.lineBreak);
    const spans = keySpans(lines).filter((span) => keys.includes(span.key));
    if (!spans.length)
    {
        return null;
    }
    const first = spans[START].first;
    const last = spans.at(LAST).last;
    return {
        startLine: first + FIRST_LINE,
        endLine: last + FIRST_LINE,
        start: offsetOfLine(lines, first),
        end: offsetOfLine(lines, last) + lines[last].length,
    };
}

/**
 * Where one line sits in a text, as KeyLineRange gives it; null when the text has no such line.
 * line counts from 1.
 */
export function LineRange(text, line)
{
    const lines = text.split(json.lineBreak);
    const at = line - FIRST_LINE;
    if (at < START || at >= lines.length)
    {
        return null;
    }
    return {
        startLine: line,
        endLine: line,
        start: offsetOfLine(lines, at),
        end: offsetOfLine(lines, at) + lines[at].length,
    };
}

/**
 * True when a drawn editor may stay as it is: the same file with the same text, and nothing
 * asked of it (a reveal or a scroll to a range). A change that only adds or removes tabs then
 * leaves the textarea, its focus, its caret and its native undo alone.
 */
export function EditorStays({
    shownPath,
    activePath,
    shownText,
    liveText,
    revealPending,
    scrollRequested,
})
{
    return Boolean(shownPath)
        && shownPath === activePath
        && shownText === liveText
        && !revealPending
        && !scrollRequested;
}

/** How many lines the text has. */
export function LineCount(text)
{
    return text.split(json.lineBreak).length;
}

/** The text's line numbers, 1 to its line count. */
export function LineNumbers(text)
{
    return Array.from(
        { length: LineCount(text) },
        (unused, at) => at + FIRST_LINE,
    );
}

/**
 * Checks the text, then hands it to the document. document: { writable, apply(text) } where apply
 * returns { problem ('' when it applied), name }. Returns { ok, problem, line, name }; nothing is
 * applied when the text is not JSON or the document is read-only.
 */
export function ApplyText(document, text)
{
    if (!document.writable)
    {
        return {
            ok: false,
            problem: '',
            line: NO_LINE,
        };
    }
    const broken = JsonProblem(text);
    if (broken)
    {
        return {
            ok: false,
            problem: broken.message,
            line: broken.line,
        };
    }
    const result = document.apply(text);
    return {
        ok: !result.problem,
        problem: result.problem,
        line: NO_LINE,
        name: result.name,
    };
}
