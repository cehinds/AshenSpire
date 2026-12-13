import config from './creation.json' with { type: 'json' };
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Field, Input, Select } from '../authorControls.js';
import { state } from '../../studioState.js';
import { InspectorTarget } from '../inspector/inspectorState.js';
import { Documents } from '../documents/host.js';
import { EditEntry } from '../gallery/galleryActions.js';
import { Detach, Follow } from './project.js';
import { SourceRecords } from './records.js';
import { Impact, Properties } from './inheritance.js';

const { classes, words } = config;
const block = style => El(DomTag.Div, style);
const text = value => El(DomTag.Span, classes.prompt, value);
const encoded = JSON.stringify;

function caption(key)
{
    return key.replace(/([a-z])([A-Z])/g, config.labelPattern)
        .replace(/^./, letter => letter.toUpperCase());
}

function shown(value)
{
    return typeof value === typeof ''
        ? value
        : encoded(value);
}

function property(label, control, status)
{
    const row = block(classes.field);
    const badge = El(DomTag.Span, classes.pill, status);
    row.append(El(DomTag.Span, classes.caption, label), control, badge);
    return row;
}

function fieldControl(view, key, value)
{
    const numeric = Number.isFinite(value);
    if (!config.controls.includes(key) || (!numeric && typeof value !== typeof ''))
    {
        const summary = El(DomTag.Span, classes.summary, shown(value));
        summary.title = summary.textContent;
        return summary;
    }
    const input = numeric
        ? Input(value, config.editorNumber)
        : Input(value);
    input.setAttribute(config.ariaLabel, caption(key));
    input.addEventListener(DomEvent.Change, () =>
    {
        const next = numeric && input.value !== ''
            ? Number(input.value)
            : input.value;
        view.changeField(key, next);
    });
    return input;
}

function status(parent, key, value)
{
    if (!parent || !Object.hasOwn(parent, key))
    {
        return words.local;
    }
    return encoded(parent[key]) === encoded(value)
        ? words.inherited
        : words.overridden;
}

/** Lists actual calculated score values and the source of each property of a pending record. */
export function PreviewRows(view, plan)
{
    const { type, parent } = view;
    const rows = block(classes.table);
    if (plan.score)
    {
        rows.append(
            property(words.cp, text(plan.score.cp), words.computed),
            property(words.rank, text(plan.score.rank), words.computed),
        );
    }
    const entries = Object.entries(Properties(type, plan.record));
    for (const [key, value] of entries)
    {
        const control = fieldControl(view, key, value);
        const label = status(parent, key, value);
        const row = property(caption(key), control, label);
        if (label === words.overridden)
        {
            const reset = Button(words.restore, () => view.changeField(key, parent[key]));
            reset.title = words.overrideAction;
            row.lastElementChild?.replaceWith(reset);
        }
        rows.append(row);
    }
    return rows;
}

/** Opens a new or linked object through the same selection, pin and edit path as gallery Edit. */
export function Inspect(type, record)
{
    EditEntry({ kind: type.kind, id: record.id, name: record.name });
    Documents().Hide();
}

function impactRows(view, records, id)
{
    const rows = block(classes.table);
    const effects = Impact(view.type, state.creationLinks, id);
    for (const [child, keys] of effects)
    {
        const record = records.find(entry => entry.id === child);
        if (record)
        {
            const jump = Button(record.name, () => Inspect(view.type, record));
            rows.append(property(words.linked, jump, [...keys].map(caption).join(config.list)));
        }
    }
    return rows;
}

/** Updates the impact summary whenever the current object's relationships change. */
export function ImpactSummary(view, sourceId)
{
    const records = SourceRecords(view.type);
    const record = records.find(row => row.id === sourceId);
    const summary = block(classes.detail);
    if (!record)
    {
        return summary;
    }
    const rows = impactRows(view, records, sourceId);
    const title = [words.impact, record.name].join(config.split);
    summary.append(El(DomTag.Strong, '', title), rows.children.length
        ? rows
        : text(words.emptyImpact));
    return summary;
}

function existingRows(view, link, child, parent)
{
    const rows = block(classes.table);
    const known = Properties(view.type, child);
    const available = Object.keys(Properties(view.type, parent));
    const combined = new Set([...Object.keys(known), ...available]);
    for (const key of combined)
    {
        const label = Object.hasOwn(link.inherited, key)
            ? words.inherited
            : Object.hasOwn(parent, key) ? words.overridden : words.local;
        const row = property(caption(key), text(shown(child[key]) ?? ''), label);
        if (label === words.overridden)
        {
            const button = Button(words.restore, () => view.update(() =>
                Follow(view.type, link, key), words.restored));
            button.title = [words.overrideAction, shown(parent[key])].join(config.split);
            row.children[1].append(button);
        }
        rows.append(row);
    }
    return rows;
}

/** Draws the active child's source, overrides and downstream impact in one place. */
export function DrawLinks(view)
{
    const { type, relationships } = view;
    const links = (state.creationLinks ?? []).filter(link => link?.kind === type.kind);
    const records = SourceRecords(type);
    const target = InspectorTarget();
    const current = view.linked ?? (target?.kind === type.kind ? target.id : null);
    const active = links.find(link => link.child === current) ?? links[0];
    relationships.replaceChildren();
    if (!active)
    {
        return;
    }
    const name = id => records.find(row => row.id === id)?.name ?? id;
    const choices = links.map(link => ({
        value: link.child,
        label: [name(link.parent), words.arrow, name(link.child)].join(config.space),
    }));
    const picker = Select(choices, active.child);
    picker.addEventListener(DomEvent.Change, () =>
    {
        view.linked = picker.value;
        DrawLinks(view);
    });
    const parent = records.find(row => row.id === active.parent);
    const child = records.find(row => row.id === active.child);
    const actions = block(classes.tabs);
    const details = El(DomTag.Details, classes.detail);
    details.open = view.reviewing || Boolean(current && current === active.child);
    details.addEventListener(DomEvent.Toggle, () => view.reviewing = details.open);
    details.append(
        El(DomTag.Summary, '', words.linkManager),
        text(words.linkHint),
        Field(words.linked, picker),
        actions,
    );
    if (child && parent && active.inherited)
    {
        actions.append(Button(words.open, () => Inspect(type, child)));
        details.append(existingRows(view, active, child, parent));
        details.append(ImpactSummary(view, child.id));
    }
    else
    {
        details.append(text(words.parentMissing));
    }
    const detach = Button(words.detach, () => view.update(() => Detach(active), words.detached));
    detach.title = words.detachTip;
    actions.append(detach);
    relationships.append(details);
}
