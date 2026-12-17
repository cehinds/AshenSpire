// Turns a menu of menuMap.json into the rows the kit's menu shows. Pure: what Studio can do
// (its commands, panes, layouts) comes in as deps, so nothing here touches the page.
//
// A map entry is one of: "-", { head }, { command } (a Studio command id), { link }, { info },
// { action, arg } (a row the deps build), { section } (rows the deps build) or a plain
// { labelKey, notWired: true } row with nothing behind it yet.

const SEPARATOR = '-';
const UNAVAILABLE_KEY = 'workspaceTopbar.menus.unavailable';
const NO_ROWS = [];

function baseRow(entry)
{
    return {
        icon: entry.icon ?? '',
        hint: entry.hint ?? '',
    };
}

function commandRow(entry, deps)
{
    const command = deps.command(entry.command);
    if (!command || command.hidden)
    {
        return null;
    }
    const tip = entry.tipKey
        ? { tip: deps.text(entry.tipKey) }
        : {};
    const off = command.disabled;
    return {
        ...baseRow(entry),
        ...tip,
        label: command.label,
        stateTip: off
            ? command.reason || deps.text(UNAVAILABLE_KEY)
            : undefined,
        run: off
            ? undefined
            : () => deps.runCommand(entry.command),
    };
}

function linkRow(entry, deps)
{
    const link = deps.link(entry.link);
    return link && {
        ...baseRow(entry),
        label: link.label,
        run: () => deps.openLink(link.href),
    };
}

function infoRow(entry, deps)
{
    const info = deps.command(entry.info);
    return info && {
        ...baseRow(entry),
        label: info.label,
        stateTip: '',
    };
}

function actionRow(entry, deps)
{
    const row = deps.actions[entry.action]?.(entry);
    return row && {
        ...baseRow(entry),
        ...row,
    };
}

function plainRow(entry, deps)
{
    return {
        ...baseRow(entry),
        label: deps.text(entry.labelKey),
    };
}

function rowsFor(entry, deps)
{
    if (entry === SEPARATOR)
    {
        return [SEPARATOR];
    }
    if (entry.head)
    {
        return [{ head: deps.text(entry.head) }];
    }
    if (entry.section)
    {
        return deps.sections[entry.section]?.(entry) ?? NO_ROWS;
    }
    const builders = [
        [entry.command, commandRow],
        [entry.link, linkRow],
        [entry.info, infoRow],
        [entry.action, actionRow],
    ];
    const [, build] = builders.find(([key]) => key) ?? [null, plainRow];
    const row = build(entry, deps);
    return row
        ? [{ ...row, hint: deps.shortcut?.(entry) || row.hint }]
        : NO_ROWS;
}

function dropEmptyHeads(rows)
{
    while (rows.length > 0 && rows.at(-1).head)
    {
        rows.pop();
    }
}

/** Removes what a hidden row leaves behind: heads with no rows and doubled or edge dividers. */
export function TidyRows(rows)
{
    const tidy = [];
    for (const row of rows)
    {
        const dividing = row === SEPARATOR || Boolean(row.head);
        if (dividing)
        {
            dropEmptyHeads(tidy);
        }
        const doubled = row === SEPARATOR && (tidy.length === 0 || tidy.at(-1) === SEPARATOR);
        if (!doubled)
        {
            tidy.push(row);
        }
    }
    dropEmptyHeads(tidy);
    if (tidy.at(-1) === SEPARATOR)
    {
        tidy.pop();
    }
    dropEmptyHeads(tidy);
    return tidy;
}

/** The kit rows of one menu's map entries. */
export function BuildMenuRows(entries, deps)
{
    return TidyRows(entries.flatMap((entry) => rowsFor(entry, deps)));
}

/** Every menu in one list, each under its name; the folded bar's single menu button opens it. */
export function BuildMergedRows(menus, names, deps)
{
    return names.flatMap((name) => [
        { head: name },
        ...BuildMenuRows(menus[name] ?? NO_ROWS, deps).filter((row) => row !== SEPARATOR),
    ]);
}
