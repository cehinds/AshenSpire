// The pane header's icon strip as data: paneActions.json plus a facts object give the rows and
// menu items to draw. Pure, so tests feed it fixtures.
import { StudioText } from '../studioText.js';

function isOn(entry, facts)
{
    if (!entry.enabledFact)
    {
        return true;
    }
    return Boolean(facts[entry.enabledFact]);
}

function titleOf(entry, enabled)
{
    const useOffTitle = !enabled && entry.offTitleKey;
    return StudioText(useOffTitle
        ? entry.offTitleKey
        : entry.titleKey);
}

/** One row per strip control: glyph, hover title, whether it is on and whether it is lit. */
export function PaneStripRows(table, facts)
{
    return table.actions.map(entry =>
    {
        const enabled = isOn(entry, facts);
        return {
            id: entry.id,
            glyph: entry.glyph,
            kind: entry.kind,
            menu: entry.menu,
            caret: Boolean(entry.caret),
            action: entry.action,
            enabled,
            lit: enabled && Boolean(entry.litFact && facts[entry.litFact]),
            title: titleOf(entry, enabled),
        };
    });
}

function sourceItems(spec, facts)
{
    const rows = facts[spec.source] || [];
    if (!rows.length)
    {
        return [
            {
                id: spec.source,
                label: StudioText(spec.emptyKey),
                enabled: false,
            },
        ];
    }
    return rows.map(row => ({
        id: row.id,
        label: row.label,
        action: spec.action,
        args: { id: row.id },
        enabled: !row.disabled,
        hint: row.hint,
    }));
}

function fixedItem(spec, facts)
{
    if (spec.separator)
    {
        return [{ separator: true }];
    }
    if (spec.headingKey)
    {
        return [
            {
                heading: StudioText(spec.headingKey),
            },
        ];
    }
    const enabled = isOn(spec, facts);
    const hintKey = !enabled && spec.hintKey;
    return [
        {
            id: spec.id,
            label: StudioText(spec.labelKey),
            action: spec.action,
            args: {},
            shortcut: spec.shortcut,
            enabled,
            hint: hintKey
                ? StudioText(hintKey)
                : undefined,
        },
    ];
}

/** The items of one menu, built from the facts when the menu opens. */
export function PaneMenuItems(table, menuId, facts)
{
    const specs = table.menus[menuId] || [];
    return specs.flatMap(spec => spec.source
        ? sourceItems(spec, facts)
        : fixedItem(spec, facts)
    );
}
