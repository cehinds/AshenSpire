// The Output pane's log: lines with a time, level, source and message, kept up to a cap, repeats
// folded into one line with a count, filtered by level and text, and written out as plain text.
// It holds no page state and draws nothing, so the collector, the pane and the tests share it.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';

const { output } = hosted;
const COPY_ROOT = 'workspaceHosted.output.copyFormat';
const FIRST_COUNT = 1;
const NO_LINES = 0;
const LAST_LINE = -1;
const NO_TEXT = '';

function stamp(time)
{
    return new Date(time)
        .toTimeString()
        .slice(output.stamp.start, output.stamp.length);
}

function lineKey(line)
{
    return JSON.stringify([line.level, line.source, line.message, line.detail ?? NO_TEXT]);
}

function matchesText(line, text)
{
    if (!text)
    {
        return true;
    }
    const wanted = text.toLowerCase();
    return [line.level, line.source, line.message, line.stack]
        .some((part) => (part ?? NO_TEXT).toLowerCase().includes(wanted));
}

function repeatText(line)
{
    return line.count > FIRST_COUNT
        ? StudioText(`${COPY_ROOT}.repeat`, { count: line.count })
        : NO_TEXT;
}

/** One failed file of a group: its name, with its count when it failed more than once. */
export function LineMemberText(member)
{
    return member.count > FIRST_COUNT
        ? StudioText(output.group.memberRepeatKey, member)
        : member.name;
}

function indented(texts)
{
    return texts.map((text) => `${output.stack.indent}${text}`);
}

/** One line as plain text: time, level, source, message and count, then its stack indented. */
export function LineText(line)
{
    const head = StudioText(`${COPY_ROOT}.line`, {
        time: stamp(line.time),
        level: StudioText(`${COPY_ROOT}.levelNames.${line.level}`),
        source: StudioText(`workspaceHosted.output.sources.${line.source}`),
        message: line.message,
        repeat: repeatText(line),
    });
    const memberLines = indented((line.members ?? []).map(LineMemberText));
    const stackLines = line.stack
        ? indented(line.stack.split(output.stack.lineBreak))
        : [];
    const detailLines = line.detail
        ? indented(line.detail.split(output.stack.lineBreak))
        : [];
    return [head, ...memberLines, ...stackLines, ...detailLines].join(output.stack.lineBreak);
}

/** The lines as plain text, one block per line, oldest first. */
export function LinesText(lines)
{
    return lines.map(LineText).join(output.stack.lineBreak);
}

/** True when the line passes the filter { levels: [level…], text }. */
export function PassesFilter(line, filter)
{
    return filter.levels.includes(line.level) && matchesText(line, filter.text);
}

/** A log of up to maxLines lines; the page's own is OutputLog. */
export function CreateOutputLog(maxLines = output.maxLines)
{
    let lines = [];
    let nextId = FIRST_COUNT;
    const listeners = new Set();
    const collapsing = new Set(output.collapseLevels);

    const tell = (change) => listeners.forEach((listener) => listener(change));

    function findRepeat(key, level)
    {
        if (collapsing.has(level))
        {
            return lines.find((line) => lineKey(line) === key);
        }
        const last = lines.at(LAST_LINE);
        return last && lineKey(last) === key
            ? last
            : null;
    }

    // A line that groups failures of one kind and folder: its message names how many files.
    function addToGroup(entry, time)
    {
        const key = JSON.stringify([entry.level, entry.source, entry.group.key]);
        const found = lines.find((line) => line.groupKey === key);
        if (!found)
        {
            const members = [{ name: entry.group.member, count: FIRST_COUNT }];
            return push({ ...entry, time, groupKey: key, members });
        }
        found.count += FIRST_COUNT;
        const member = found.members.find((known) => known.name === entry.group.member);
        if (member)
        {
            member.count += FIRST_COUNT;
        }
        else
        {
            found.members.push({ name: entry.group.member, count: FIRST_COUNT });
            found.message = StudioText(output.group.messageKey, {
                label: entry.group.label,
                files: found.members.length,
            });
        }
        tell(found);
        return found;
    }

    function push(entry)
    {
        const line = {
            id: nextId++,
            time: entry.time,
            level: entry.level,
            source: entry.source,
            message: entry.message,
            stack: entry.stack ?? NO_TEXT,
            count: FIRST_COUNT,
            detail: entry.detail ?? NO_TEXT,
            cause: entry.cause ?? null,
            groupKey: entry.groupKey,
            members: entry.members,
        };
        lines.push(line);
        trim();
        tell(line);
        return line;
    }

    function trim()
    {
        if (lines.length > maxLines)
        {
            lines = lines.slice(lines.length - maxLines);
        }
    }

    return {
        /**
         * Adds { level, source, message, stack?, detail?, cause?, unique?, time? }; returns its
         * line.
         */
        Add(entry)
        {
            const time = entry.time ?? Date.now();
            if (entry.group)
            {
                return addToGroup(entry, time);
            }
            const repeat = entry.unique
                ? null
                : findRepeat(lineKey(entry), entry.level);
            if (repeat)
            {
                repeat.count += FIRST_COUNT;
                tell(repeat);
                return repeat;
            }
            return push({ ...entry, time });
        },

        /** The lines that pass the filter, oldest first. */
        Lines(filter)
        {
            return filter
                ? lines.filter((line) => PassesFilter(line, filter))
                : [...lines];
        },

        /** How many times each level happened (a folded line counts every repeat). */
        Counts()
        {
            const counts = Object.fromEntries(output.levels.map((level) => [level, NO_LINES]));
            lines.forEach((line) =>
            {
                counts[line.level] += line.count;
            });
            return counts;
        },

        /** Drops one line by id (a held command's row, once it has played). */
        Remove(id)
        {
            lines = lines.filter((line) => line.id !== id);
            tell(null);
        },

        Clear()
        {
            lines = [];
            tell(null);
        },

        /** Calls the listener with each added or repeated line (null on clear); returns remover. */
        Subscribe(listener)
        {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

/** The page's log, started with the collector at boot. */
export const OutputLog = CreateOutputLog();
