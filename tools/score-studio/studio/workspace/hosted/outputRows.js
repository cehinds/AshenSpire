// The Output pane's lines: one row per line in the mockup's result-row chrome (time, source,
// message, repeat count, Copy), and a long stack folded under it until the row is pressed.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { LineMemberText, LineText } from './outputLog.js';
import { CopyToClipboard } from './outputClipboard.js';

const { output, classes } = hosted;
const { tags } = output;
const TEXT_ROOT = 'workspaceHosted.output';
const FIRST_COUNT = 1;
const FIRST_LINE = 0;

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function applyStyle(element, style)
{
    Object.entries(style).forEach(([name, value]) => element.style.setProperty(name, value));
}

function stampOf(line)
{
    return new Date(line.time)
        .toTimeString()
        .slice(output.stamp.start, output.stamp.length);
}

function copyButton(line)
{
    const button = El(tags.button, classes.ctlGhost, words('copyLine'));
    button.title = words('copyLineTip');
    button.addEventListener(DomEvent.Click, async (event) =>
    {
        event.stopPropagation();
        const copied = await CopyToClipboard(LineText(line));
        button.textContent = words(copied
            ? 'copiedShort'
            : 'copyFailed');
        setTimeout(() => button.replaceChildren(words('copyLine')), output.copyFlashMs);
    });
    return button;
}

function foldedStack(line, unfolded)
{
    const stackLines = line.stack.split(output.stack.lineBreak);
    const shown = unfolded
        ? stackLines
        : stackLines.slice(FIRST_LINE, output.stack.foldLines);
    const stack = El(tags.pre, output.classes.stack, shown.join(output.stack.lineBreak));
    applyStyle(stack, output.stackStyle);
    return stack;
}

function moreStackCount(line)
{
    return line.stack
        ? line.stack.split(output.stack.lineBreak).length - output.stack.foldLines
        : FIRST_LINE;
}

function isGroup(line)
{
    return (line.members?.length ?? FIRST_LINE) > FIRST_COUNT;
}

function foldButton(line, unfolded, toggle)
{
    const button = El(
        tags.button,
        classes.ctlGhost,
        unfolded
            ? output.glyphs.unfolded
            : output.glyphs.folded,
    );
    button.title = line.detail
        ? words('detailFoldTip')
        : words('stackFoldTip');
    button.addEventListener(DomEvent.Click, () => toggle(line.id));
    return button;
}

function showParent(parentLine)
{
    const parent = document.querySelector(`[data-${output.dataLineAttribute}="${parentLine}"]`);
    if (!parent)
    {
        return;
    }
    parent.scrollIntoView({ block: output.flash.block });
    parent.classList.add(output.flash.className);
    setTimeout(() => parent.classList.remove(output.flash.className), output.flash.ms);
}

function causeButton(cause)
{
    const button = El(tags.button, classes.ctlGhost, cause.text);
    button.title = words('causeTip');
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        showParent(cause.parentLine);
    });
    return button;
}

function rowFor(line, unfolded, toggle)
{
    const levelClass = output.levelClass[line.level] ?? line.level;
    const row = El(tags.div, `${output.classes.line} ${classes.levelPrefix}${levelClass}`);
    row.dataset[output.dataLineId] = line.id;
    const message = El(tags.span, classes.resultText, line.message);
    message.title = line.message;
    row.append(
        El(tags.span, classes.resultFile, stampOf(line)),
        El(tags.span, classes.resultFile, words(`sources.${line.source}`)),
        message,
    );
    if (line.count > FIRST_COUNT)
    {
        row.append(El(tags.span, classes.resultFile, words('copyFormat.repeat', line)));
    }
    if (line.cause?.parentLine)
    {
        row.append(causeButton(line.cause));
    }
    row.append(copyButton(line));
    if (isGroup(line) || line.detail || moreStackCount(line) > FIRST_LINE)
    {
        row.prepend(foldButton(line, unfolded, toggle));
    }
    return row;
}

function membersNode(line)
{
    const names = line.members.map((member) => LineMemberText(member));
    const list = El(tags.pre, output.classes.stack, names.join(output.stack.lineBreak));
    applyStyle(list, output.stackStyle);
    return list;
}

/** The nodes of one line: its row, and its stack (folded to a few lines until pressed). */
export function LineNodes(line, unfolded, toggle)
{
    const nodes = [rowFor(line, unfolded, toggle)];
    if (line.detail && unfolded)
    {
        const detail = El(tags.pre, output.classes.stack, line.detail);
        applyStyle(detail, output.stackStyle);
        nodes.push(detail);
    }
    if (isGroup(line) && unfolded)
    {
        nodes.push(membersNode(line));
    }
    if (line.stack)
    {
        const stack = foldedStack(line, unfolded);
        const more = moreStackCount(line);
        if (!unfolded && more > FIRST_LINE)
        {
            stack.append(`${output.stack.lineBreak}${words('stackToggle', { count: more })}`);
        }
        nodes.push(stack);
    }
    return nodes;
}

