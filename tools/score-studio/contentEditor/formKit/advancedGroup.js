// A folded "Advanced" group at the end of a Game rules section: fields marked advanced in the
// section config sit in it. Open or folded is one choice for every form (formRowSettings.js).
import { AdvancedOpen, OnAdvancedOpenChanged, SetAdvancedOpen } from './formRowSettings.js';

/** Splits a section's shown fields into the ordinary ones and the advanced ones. */
export function SplitAdvanced(fields)
{
    return {
        ordinary: fields.filter((field) => !field.advanced),
        advanced: fields.filter((field) => field.advanced),
    };
}

/** The group holding the lines of the advanced fields; null when there are none. */
export function AdvancedGroup(ui, lines)
{
    if (!lines.length)
    {
        return null;
    }
    const { advanced } = ui.formKit;
    const group = document.createElement(advanced.tag);
    group.className = advanced.classes.group;
    group.open = AdvancedOpen();
    const summary = document.createElement(advanced.summaryTag);
    summary.className = advanced.classes.summary;
    summary.textContent = advanced.label;
    const body = document.createElement(advanced.bodyTag);
    body.className = advanced.classes.body;
    body.append(...lines);
    group.append(summary, body);
    group.addEventListener(advanced.toggleEvent, () => SetAdvancedOpen(group.open));
    OnAdvancedOpenChanged((open) =>
    {
        group.open = open;
    });
    return group;
}
