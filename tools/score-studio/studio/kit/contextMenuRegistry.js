// Turns the context-menu registry (JSON) into menu items from caller-supplied facts.
import { StudioText } from '../../studioText.js';

const SEPARATOR_ITEM = Object.freeze({ separator: true });

function isOn(spec, facts)
{
    return !spec.enabledFact || Boolean(facts[spec.enabledFact]);
}

function visible(spec, facts)
{
    return !spec.visibleFact || Boolean(facts[spec.visibleFact]);
}

function hintOf(spec, enabled)
{
    return !enabled && spec.hintKey
        ? StudioText(spec.hintKey)
        : undefined;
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

function submenuRows(
    spec,
    registry,
    facts,
)
{
    return typeof spec.submenu === 'string'
        ? MenuItems(
            registry,
            spec.submenu,
            facts,
        )
        : rowsOf(
            spec.submenu,
            registry,
            facts,
        );
}

function fixedItem(
    spec,
    registry,
    facts,
)
{
    const enabled = isOn(spec, facts);
    const item = {
        id: spec.id,
        label: StudioText(spec.labelKey),
        action: spec.action,
        args: spec.args || {},
        enabled,
        hint: hintOf(spec, enabled),
    };
    if (spec.submenu)
    {
        item.items = submenuRows(
            spec,
            registry,
            facts,
        );
    }
    return item;
}

function rowItems(
    spec,
    registry,
    facts,
)
{
    if (!visible(spec, facts))
    {
        return [];
    }
    if (spec.separator)
    {
        return [SEPARATOR_ITEM];
    }
    if (spec.headingKey)
    {
        return [{ heading: StudioText(spec.headingKey) }];
    }
    return spec.source
        ? sourceItems(spec, facts)
        : [fixedItem(
            spec,
            registry,
            facts,
        )];
}

function rowsOf(
    specs,
    registry,
    facts,
)
{
    return specs.flatMap(spec => rowItems(
        spec,
        registry,
        facts,
    ));
}

/** The items of one menu, built from the facts when it opens. */
export function MenuItems(
    registry,
    menuId,
    facts,
)
{
    return rowsOf(
        registry.menus[menuId] || [],
        registry,
        facts,
    );
}

/** The first target whose selector the element sits in: { target, element }, or null. */
export function MatchTarget(registry, element)
{
    for (const target of registry.targets)
    {
        if (target.exclude && element?.closest?.(target.exclude))
        {
            continue;
        }
        const found = element?.closest?.(target.selector);
        if (found)
        {
            return {
                target,
                element: found,
            };
        }
    }
    return null;
}
