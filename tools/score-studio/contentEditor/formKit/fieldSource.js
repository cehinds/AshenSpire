// Where a Game rules field's value comes from, and how to put it back: a small source tag on the
// label's hover, a dot when the value differs from what the field would inherit, and a menu on
// the dot or a right-click with "Reset to inherited", which clears the field in the draft.
// A section supplies the source through a resolver registered here; sections without one show
// the label from config (formKit.source.defaultLabels) when they have one.
import { FillTemplate } from '../../engineAdapter.js';
import { BindMenu } from '../../studio/workspace/kit/menu.js';

const resolvers = new Map();

/**
 * Registers the resolver of a section: (sectionId, entryKey, fieldPath) returns
 * { label, inherited } or null. A later registration replaces the earlier.
 */
export function RegisterFieldSourceResolver(sectionId, resolver)
{
    resolvers.set(sectionId, resolver);
}

// A resolver that cannot name a field's source must never take the form down with it.
function Resolved(sectionId, entryKey, fieldPath)
{
    try
    {
        return resolvers.get(sectionId)?.(sectionId, entryKey, fieldPath);
    }
    catch
    {
        return null;
    }
}

/** The source of a field: the section's resolver, else the config's default label, else null. */
export function FieldSource(ui, sectionId, entryKey, fieldPath)
{
    const resolved = Resolved(sectionId, entryKey, fieldPath);
    if (resolved)
    {
        return resolved;
    }
    const label = ui.formKit.source.defaultLabels[sectionId];
    return label === undefined
        ? null
        : { label, inherited: undefined };
}

const EMPTY = String();

function isSet(value)
{
    return value !== undefined && value !== null && value !== EMPTY;
}

/** True when the field holds its own value that differs from the inherited one. */
export function OverridesSource(own, source)
{
    return isSet(own)
        && source.inherited !== undefined
        && JSON.stringify(own) !== JSON.stringify(source.inherited);
}

function sourceTitle(ui, current, source)
{
    return FillTemplate(ui.formKit.source.titleTemplate, {
        title: current,
        source: source.label,
    });
}

function dotButton(ui, source, reset)
{
    const settings = ui.formKit.source;
    const dot = document.createElement(settings.dotTag);
    dot.type = settings.dotType;
    dot.className = settings.classes.dot;
    dot.textContent = settings.glyph;
    dot.title = FillTemplate(settings.dotTipTemplate, { source: source.label });
    BindMenu(dot, () => [
        {
            icon: settings.resetIcon,
            label: settings.resetLabel,
            tip: settings.resetTip,
            run: reset,
        },
    ]);
    return dot;
}

/**
 * Adds the source tag (on the label's hover) and, when the value is overridden, the dot and the
 * reset menu to a field line. `reset` clears the field in the draft.
 */
export function DecorateFieldSource(ui, line, source, options)
{
    const settings = ui.formKit.source;
    const label = line.querySelector(settings.labelSelector);
    if (!label || !source)
    {
        return;
    }
    label.title = sourceTitle(ui, label.title, source);
    if (!OverridesSource(options.own, source))
    {
        return;
    }
    const dot = dotButton(ui, source, options.reset);
    label.append(dot);
    line.addEventListener(settings.contextEvent, (event) =>
    {
        event.preventDefault();
        dot.click();
    });
}
