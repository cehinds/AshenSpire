// The choices behind searchSelect: filtering, toggling, keyboard stepping and the two value
// shapes (a list of ids, or a point stored as { x, y } names). No screen is touched here.
import words from './searchSelect.json' with { type: 'json' };

const FIRST = 0;

/** A template with each {name} replaced by its value. */
export function FillWords(template, values)
{
    return Object.entries(values).reduce((text, [name, value]) =>
    {
        const token = words.tokens.open + name + words.tokens.close;

        return text.replaceAll(token, String(value));
    }, template);
}

const ONE = 1;

/** The chosen ids in the order the source lists them; an id the source dropped stays last. */
export function InSourceOrder(chosen, ids)
{
    const wanted = new Set(chosen);

    return [
        ...ids.filter((id) => wanted.has(id)),
        ...chosen.filter((id) => !ids.includes(id)),
    ];
}

/** The chosen ids a stored value holds: a list, or one id a single choice saved as text. */
export function ListIdsOf(value)
{
    if (Array.isArray(value))
    {
        return value;
    }

    return typeof value === words.stringType && value !== words.blank
        ? [value]
        : [];
}

/** What a list field stores: the ids in source order when many, the one id (or blank) when not. */
export function ListValue(chosen, ids, multi)
{
    if (multi)
    {
        return InSourceOrder(chosen, ids);
    }

    return chosen[FIRST] ?? words.blank;
}

/** The options whose label or hint holds the typed words, in any letter case. */
export function FilterOptions(options, query)
{
    const needle = String(query ?? words.blank).trim().toLowerCase();
    if (needle === words.blank)
    {
        return options;
    }

    return options.filter((option) =>
    {
        const text = [option.label, option.hint ?? words.blank].join(words.classJoin);

        return text.toLowerCase().includes(needle);
    });
}

/** The chosen ids after one is toggled: a single choice replaces, a multiple one adds or drops. */
export function ToggleIds(chosen, id, multi)
{
    const has = chosen.includes(id);
    if (!multi)
    {
        return has
            ? []
            : [id];
    }

    return has
        ? chosen.filter((other) => other !== id)
        : [...chosen, id];
}

/** The index after a step up or down the visible rows, wrapping at both ends. */
export function StepActive(active, step, count)
{
    if (count === FIRST)
    {
        return words.none;
    }
    if (active === words.none)
    {
        return step > FIRST
            ? FIRST
            : count - ONE;
    }

    return (active + step + count) % count;
}

/** What the closed button shows: the chosen names, a count when many, or the off word. */
export function ValueText(options, chosen, offLabel)
{
    const names = chosen.map((id) => options.find((option) => option.id === id)?.label ?? id);
    if (names.length === FIRST)
    {
        return offLabel ?? words.words.offDefault;
    }
    if (names.length > words.maxVisibleNames)
    {
        return FillWords(words.words.manyTemplate, { count: names.length });
    }

    return names.join(words.words.valueJoin);
}

/** The nine points of a field's rows and columns, as options with an id of "column|row". */
export function PointOptions(field)
{
    return field.rows.flatMap((row) => field.columns.map((column) =>
    {
        const label = FillWords(words.pointTemplate, {
            row: words.pointLabels[row] ?? row,
            column: words.pointLabels[column] ?? column,
        });

        return {
            id: [column, row].join(words.pointSeparator),
            label,
            hint: words.blank,
        };
    }));
}

/** The id of the point a stored { x, y } names, as a list of none or one. */
export function PointIds(stored)
{
    const column = stored?.[words.pointKeys.column];
    const row = stored?.[words.pointKeys.row];

    return column && row
        ? [[column, row].join(words.pointSeparator)]
        : [];
}

/** The stored object after a point is chosen or cleared; other keys of it are kept. */
export function PointFromIds(stored, ids)
{
    const [column, row] = (ids[FIRST] ?? words.blank).split(words.pointSeparator);

    return {
        ...stored,
        [words.pointKeys.column]: column ?? words.blank,
        [words.pointKeys.row]: row ?? words.blank,
    };
}

/** The options a source's entries make: id, label, hint, and the icon markup when the field names one. */
export function OptionsOfEntries(entries, field)
{
    return entries.map((entry) => ({
        id: entry.value,
        label: entry.item?.[field.labelKey] || field.optionWords?.[entry.value] || entry.value,
        hint: entry.item?.[field.hintKey] || words.blank,
        icon: entry.item?.[field.iconFrom] ?? words.blank,
    }));
}
