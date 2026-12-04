// The Code view's pure model: where JSON text goes wrong, where the caret is, and the check that
// runs before anything is applied. The caller passes the document, so a test can feed fixtures.
import explorer from '../config/explorer.json' with { type: 'json' };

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
