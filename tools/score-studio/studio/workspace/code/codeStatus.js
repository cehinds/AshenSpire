// The words of the Code view's status line: where the caret is, how long the file is and, when the
// last check failed, the problem first. Pure: the view passes the text, caret and problem.
import explorer from '../config/explorer.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { CaretPosition, LineCount } from './codeModel.js';

const { glyphs } = explorer;
const TEXT_ROOT = 'workspaceExplorer.code';
const PART_SEPARATOR = '  ·  ';

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

/** The problem as the line shows it: its line when known, then why, then that nothing was saved. */
export function ProblemText(problem)
{
    const line = problem.line ?? words('status.unknownLine');
    return [
        `${glyphs.warning} ${words('status.error', {
            line,
            message: problem.message,
        })}`,
        words('status.errorKept'),
    ].join(PART_SEPARATOR);
}

/** The whole status line. state: { text, caret, problem, readOnly }. */
export function StatusText(status)
{
    const position = CaretPosition(status.text, status.caret);
    const parts = [
        words('status.position', position),
        words('status.lines', { count: LineCount(status.text) }),
        words('language'),
        words('status.encoding'),
    ];
    if (status.readOnly)
    {
        parts.push(words('status.readOnly'));
    }
    if (status.problem)
    {
        parts.unshift(ProblemText(status.problem));
    }
    return parts.join(PART_SEPARATOR);
}
