// Where things sit inside a JSON text: the text range of the value at a path, the path under a
// caret, and the siblings a path has. Pure, so a test feeds fixtures. A text that is not JSON
// has no places, so every question about it answers null.
const START = 0;
const NEXT = 1;
const NOT_FOUND = -1;
const LINE_BREAK = '\n';
const STRING_QUOTE = '"';
const ESCAPE = '\\';
const OBJECT_OPEN = '{';
const OBJECT_CLOSE = '}';
const ARRAY_OPEN = '[';
const ARRAY_CLOSE = ']';
const SEPARATOR = ',';
const COLON = ':';
const WHITESPACE = /\s/;
const LITERAL_END = /[\s,\]}:]/;

/** The kinds of node the scanner reports. */
export const NodeKinds = Object.freeze({
    object: 'object',
    array: 'array',
    value: 'value',
});

class JsonScanError extends Error
{
}

function fail()
{
    throw new JsonScanError();
}

function skipSpace(scan)
{
    while (scan.at < scan.text.length && WHITESPACE.test(scan.text[scan.at]))
    {
        scan.at += NEXT;
    }
}

function expect(scan, character)
{
    skipSpace(scan);
    if (scan.text[scan.at] !== character)
    {
        fail();
    }
    scan.at += NEXT;
}

function readString(scan)
{
    const start = scan.at;
    expect(scan, STRING_QUOTE);
    while (scan.at < scan.text.length && scan.text[scan.at] !== STRING_QUOTE)
    {
        scan.at += scan.text[scan.at] === ESCAPE
            ? NEXT + NEXT
            : NEXT;
    }
    expect(scan, STRING_QUOTE);
    return {
        start,
        end: scan.at,
        text: scan.text.slice(start, scan.at),
    };
}

function readLiteral(scan)
{
    const start = scan.at;
    while (scan.at < scan.text.length && !LITERAL_END.test(scan.text[scan.at]))
    {
        scan.at += NEXT;
    }
    if (scan.at === start)
    {
        fail();
    }
    return {
        kind: NodeKinds.value,
        start,
        end: scan.at,
        children: [],
    };
}

// A key the scanner accepted can still hold an invalid escape; that is the same unreadable JSON.
function parseKey(text)
{
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return fail();
    }
}

function readMember(scan)
{
    skipSpace(scan);
    const key = readString(scan);
    expect(scan, COLON);
    const node = readNode(scan);
    return {
        segment: parseKey(key.text),
        keyStart: key.start,
        node,
    };
}

function readItem(scan, index)
{
    return {
        segment: index,
        keyStart: null,
        node: readNode(scan),
    };
}

function readContainer(scan, shape)
{
    const start = scan.at;
    scan.at += NEXT;
    const children = [];
    skipSpace(scan);
    while (scan.text[scan.at] !== shape.close)
    {
        children.push(shape.read(scan, children.length));
        skipSpace(scan);
        if (scan.text[scan.at] === SEPARATOR)
        {
            scan.at += NEXT;
            skipSpace(scan);
        }
        else if (scan.text[scan.at] !== shape.close)
        {
            fail();
        }
    }
    scan.at += NEXT;
    return {
        kind: shape.kind,
        start,
        end: scan.at,
        children,
    };
}

const ObjectShape = Object.freeze({
    kind: NodeKinds.object,
    close: OBJECT_CLOSE,
    read: readMember,
});
const ArrayShape = Object.freeze({
    kind: NodeKinds.array,
    close: ARRAY_CLOSE,
    read: readItem,
});

function readNode(scan)
{
    skipSpace(scan);
    const character = scan.text[scan.at];
    if (character === OBJECT_OPEN)
    {
        return readContainer(scan, ObjectShape);
    }
    if (character === ARRAY_OPEN)
    {
        return readContainer(scan, ArrayShape);
    }
    if (character === STRING_QUOTE)
    {
        const string = readString(scan);
        return {
            kind: NodeKinds.value,
            start: string.start,
            end: string.end,
            children: [],
        };
    }
    return readLiteral(scan);
}

/** The JSON text as nested { kind, start, end, children: [{ segment, keyStart, node }] }, or null. */
export function ParseNodes(text)
{
    const scan = {
        text,
        at: START,
    };
    try
    {
        const root = readNode(scan);
        skipSpace(scan);
        return scan.at === text.length
            ? root
            : null;
    }
    catch (error)
    {
        if (error instanceof JsonScanError)
        {
            return null;
        }
        throw error;
    }
}

/** The line (from 1) the text offset is on. */
export function LineOfOffset(text, offset)
{
    return text.slice(START, offset).split(LINE_BREAK).length;
}

function nodeAtPath(root, path)
{
    return path.reduce((node, segment) =>
        node?.children
            .find((child) => child.segment === segment)?.node, root);
}

/**
 * Where the value at the path sits: { start, end (text offsets, end exclusive), startLine, endLine
 * (from 1) }. An empty path is the whole value. Null when the text or the path is not there.
 */
export function PathRange(text, path)
{
    const root = ParseNodes(text);
    const node = root && nodeAtPath(root, path);
    if (!node)
    {
        return null;
    }
    return {
        start: node.start,
        end: node.end,
        startLine: LineOfOffset(text, node.start),
        endLine: LineOfOffset(text, node.end - NEXT),
    };
}

function containsOffset(node, offset)
{
    return offset >= node.start && offset < node.end;
}

function memberStart(child)
{
    return child.keyStart ?? child.node.start;
}

function childUnder(node, offset)
{
    return node.children.find((child) =>
        offset >= memberStart(child)
        && offset < child.node.end
    );
}

/** The path of the deepest value the caret is in; [] for the root, null when text is not JSON. */
export function PathAt(text, caret)
{
    const root = ParseNodes(text);
    if (!root)
    {
        return null;
    }
    const path = [];
    let node = root;
    while (containsOffset(node, caret))
    {
        const child = childUnder(node, caret);
        if (!child)
        {
            break;
        }
        path.push(child.segment);
        node = child.node;
    }
    return path;
}

/**
 * The values beside the one at the path, itself included: [{ segment, path }] in text order.
 * The root has none, and neither has a path that is not in the text.
 */
export function SiblingsOf(text, path)
{
    const root = ParseNodes(text);
    if (!root || path.length === START)
    {
        return null;
    }
    const parentPath = path.slice(START, NOT_FOUND);
    const parent = nodeAtPath(root, parentPath);
    return parent?.children.map((child) => (
        {
            segment: child.segment,
            path: [...parentPath, child.segment],
        }
    )) ?? null;
}
