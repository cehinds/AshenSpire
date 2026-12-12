// Reads a content CSV into editable cells and writes it back byte for byte except edited cells.
// The cell rules match tools/content-build.mjs: quotes, "" escapes, \n inside quotes, trimmed.
const LINE_SPLIT = /(\r?\n)/;
const COMMENT_PREFIX = '#';
const SEPARATOR = ',';
const QUOTE = '"';
const ESCAPED_QUOTE = '""';
const BACKSLASH = '\\';
const NEWLINE_LETTER = 'n';
const NEWLINE = '\n';
const ESCAPED_NEWLINE = '\\n';
const ALL_QUOTES = /"/g;
const ALL_NEWLINES = /\r?\n/g;
const NEEDS_QUOTES = /[",\r\n]|^\s|\s$/;

function isDataLine(text)
{
    const isBlank = text.trim() === '';
    return !isBlank && !text.trimStart().startsWith(COMMENT_PREFIX);
}

function readQuoted(
    state,
    character,
    next,
)
{
    if (character === QUOTE && next === QUOTE)
    {
        state.value += QUOTE;
        state.index += 1;
        return;
    }
    if (character === QUOTE)
    {
        state.quoted = false;
        return;
    }
    if (character === BACKSLASH && next === NEWLINE_LETTER)
    {
        state.value += NEWLINE;
        state.index += 1;
        return;
    }
    state.value += character;
}

function closeCell(
    state,
    text,
    end,
)
{
    state.cells.push({
        raw: text.slice(state.start, end),
        value: state.value.trim(),
    });
    state.value = '';
    state.start = end + 1;
}

function readPlain(
    state,
    text,
    character,
)
{
    if (character === QUOTE)
    {
        state.quoted = true;
        return;
    }
    if (character === SEPARATOR)
    {
        closeCell(
            state,
            text,
            state.index,
        );
        return;
    }
    state.value += character;
}

// Each cell keeps its raw text, so an unedited cell is written back exactly as it was read.
function splitCells(text)
{
    const state = {
        cells: [],
        value: '',
        start: 0,
        quoted: false,
        index: 0,
    };
    for (; state.index < text.length; state.index += 1)
    {
        const character = text[state.index];
        if (state.quoted)
        {
            readQuoted(
                state,
                character,
                text[state.index + 1],
            );
            continue;
        }
        readPlain(
            state,
            text,
            character,
        );
    }
    closeCell(
        state,
        text,
        text.length,
    );
    return state.cells;
}

function splitLines(text)
{
    const parts = String(text ?? '').split(LINE_SPLIT);
    const lines = [];
    for (let index = 0; index < parts.length; index += 2)
    {
        lines.push({
            text: parts[index],
            ending: parts[index + 1] ?? '',
        });
    }
    return lines;
}

function encodeCell(value)
{
    const text = String(value ?? '');
    if (!NEEDS_QUOTES.test(text))
    {
        return text;
    }
    const escaped = text
        .replace(ALL_QUOTES, ESCAPED_QUOTE)
        .replace(ALL_NEWLINES, ESCAPED_NEWLINE);
    return `${QUOTE}${escaped}${QUOTE}`;
}

// Values past the line's own cells are columns the table gained; they are appended encoded.
function rowText(cells, values)
{
    const own = cells.map((cell, index) =>
    {
        const edited = values[index] ?? '';
        return edited === cell.value
            ? cell.raw
            : encodeCell(edited);
    });
    const gained = values.slice(cells.length).map(encodeCell);
    return own.concat(gained).join(SEPARATOR);
}

// The lines of a CSV text as { text, ending, cells }; cells is null for comments and blanks.
export function ParseCsvLines(text)
{
    return splitLines(text).map((line) =>
    {
        const cells = isDataLine(line.text)
            ? splitCells(line.text)
            : null;
        return {
            ...line,
            cells,
        };
    });
}

// { columns, rows }: the header and every data row as plain cell strings, in file order.
export function ParseCsvTable(text)
{
    const dataLines = ParseCsvLines(text).filter((line) => line.cells);
    const [header, ...rows] = dataLines.map((line) => line.cells.map((cell) => cell.value));
    return {
        columns: header ?? [],
        rows,
    };
}

// The data rows whose cell count differs from the header, as { line, cells, expected }.
export function CsvShapeProblems(text)
{
    const lines = ParseCsvLines(text);
    const dataLines = lines.filter((line) => line.cells);
    const expected = dataLines[0]?.cells.length ?? 0;
    return lines
        .map((line, index) => ({
            line: index + 1,
            cells: line.cells?.length,
            expected,
        }))
        .filter((entry) => entry.cells !== undefined && entry.cells !== expected);
}

// Each data line with the comment and blank lines above it, so they stay with their row.
function lineGroups(lines)
{
    const groups = [];
    let lead = [];
    for (const line of lines)
    {
        if (!line.cells)
        {
            lead.push(line);
            continue;
        }
        groups.push({
            lead,
            line,
            key: line.cells[0]?.value ?? '',
        });
        lead = [];
    }
    return {
        groups,
        tail: lead,
    };
}

function keyQueues(groups)
{
    const queues = new Map();
    for (const group of groups)
    {
        const queue = queues.get(group.key) ?? [];
        queue.push(group);
        queues.set(group.key, queue);
    }
    return queues;
}

// The original line group of each table row, found by its first cell; null for a new row.
function matchRows(groups, rows)
{
    const queues = keyQueues(groups);
    return rows.map((cells) => queues.get(cells[0] ?? '')?.shift() ?? null);
}

// A removed row's comments and blank lines move down to the next row that stays.
function carryRemovedLeads(
    groups,
    kept,
    tail,
)
{
    let carried = [];
    for (const group of groups)
    {
        if (!kept.has(group))
        {
            carried = carried.concat(group.lead);
            continue;
        }
        group.lead = carried.concat(group.lead);
        carried = [];
    }
    return carried.concat(tail);
}

function lineText(line)
{
    return `${line.text}${line.ending}`;
}

// Joins output lines; any line but the last gets an ending, so an appended row starts its own.
function joinLines(lines, ending)
{
    return lines.map((line, index) =>
    {
        const isLast = index === lines.length - 1;
        const needsEnding = !isLast && line.ending === '';
        return needsEnding
            ? `${line.text}${ending}`
            : lineText(line);
    }).join('');
}

function firstEnding(lines)
{
    return lines.find((line) => line.ending)?.ending ?? NEWLINE;
}

function rowLines(
    group,
    cells,
    ending,
)
{
    if (!group)
    {
        return [{
            text: cells.map(encodeCell).join(SEPARATOR),
            ending,
        }];
    }
    return [
        ...group.lead,
        {
            text: rowText(group.line.cells, cells),
            ending: group.line.ending,
        },
    ];
}

// `table` written in the layout of `originalText`: comments, line endings and unedited cells are
// kept byte for byte. Rows are matched by their first cell, so rows can be added and removed.
export function FormatCsvLike(originalText, table)
{
    const lines = ParseCsvLines(originalText);
    const ending = firstEnding(lines);
    const { groups, tail } = lineGroups(lines);
    if (groups.length === 0)
    {
        return originalText;
    }
    const [header, ...dataGroups] = groups;
    const matched = matchRows(dataGroups, table.rows);
    const keptTail = carryRemovedLeads(
        dataGroups,
        new Set(matched.filter(Boolean)),
        tail,
    );
    const output = [
        ...rowLines(
            header,
            table.columns,
            ending,
        ),
        ...table.rows.flatMap((cells, index) =>
            rowLines(
                matched[index],
                cells,
                ending,
            )
        ),
        ...keptTail,
    ];
    return joinLines(output, ending);
}
