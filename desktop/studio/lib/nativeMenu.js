'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Fill } = require('./template');

const KIND_SEPARATOR = 'separator';
const KEY_SEPARATOR = '.';
const FILE_SUFFIX = '.json';
const VALUE_SEPARATOR = ':';

// Studio's words as one object keyed by area, read from the same studioText/*.json files the
// page reads (the page's uiStrings source falls back to these words).
function ReadStudioText(textDir)
{
    const areas = {};
    fs.readdirSync(textDir)
        .filter((name) => name.endsWith(FILE_SUFFIX))
        .forEach((name) =>
        {
            const area = path.basename(name, FILE_SUFFIX);
            areas[area] = JSON.parse(fs.readFileSync(path.join(textDir, name), 'utf8'));
        });
    return areas;
}

function Child(node, part)
{
    if (node === undefined || node === null)
    {
        return undefined;
    }
    return node[part];
}

function LookUp(areas, key)
{
    const found = key.split(KEY_SEPARATOR).reduce(Child, areas);
    return typeof found === 'string'
        ? found
        : key;
}

function TextOf(areas, key, tokens = {})
{
    return Fill(LookUp(areas, key), tokens);
}

// "Control+S" in the table becomes the accelerator Electron names.
function Accelerator(shortcut, keyNames)
{
    return shortcut
        .split('+')
        .map((part) => keyNames[part] || part)
        .join('+');
}

function IsNative(entry)
{
    return entry.native !== false;
}

function Choices(entry, context)
{
    const { state, areas } = context;
    if (entry.source === 'channels')
    {
        return (state.channels || []).map((channel) => ({
            value: channel.id,
            label: channel.label || channel.id,
            checked: channel.id === state.channel,
        }));
    }
    return (state.modes || []).map((mode) => ({
        value: mode,
        label: TextOf(areas, `${entry.labelKeyPrefix}${mode}`),
        checked: mode === state.mode,
    }));
}

function ChoiceItems(entry, context)
{
    return Choices(entry, context).map((choice) => ({
        id: `${entry.id}${VALUE_SEPARATOR}${choice.value}`,
        label: choice.label,
        type: 'radio',
        checked: choice.checked,
        commandId: `${entry.id}${VALUE_SEPARATOR}${choice.value}`,
    }));
}

function InfoLabel(entry, context)
{
    const { state, areas } = context;
    if (!state.version)
    {
        return TextOf(areas, entry.unknownKey);
    }
    return TextOf(areas, entry.labelKey, {
        version: state.version,
        channel: state.channel,
    });
}

function CommandItem(entry, context)
{
    const item = {
        id: entry.id,
        label: TextOf(context.areas, entry.labelKey),
        commandId: entry.id,
    };
    if (entry.ariaKeyShortcuts)
    {
        item.accelerator = Accelerator(entry.ariaKeyShortcuts, context.keyNames);
        item.registerAccelerator = false;
    }
    return item;
}

function MovedItem(entry, context)
{
    const id = entry.id || entry.fallbackId || entry.inputId || entry.buttonId;
    return {
        id,
        label: TextOf(context.areas, entry.labelKey),
        commandId: id,
    };
}

function GroupItems(entry, context)
{
    return [
        { type: KIND_SEPARATOR },
        { label: TextOf(context.areas, entry.labelKey), enabled: false },
    ];
}

function RoleItems(entry, context)
{
    return context.allowedRoles.includes(entry.role)
        ? [{ role: entry.role }]
        : [];
}

const ITEM_BUILDERS = Object.freeze({
    command: (entry, context) => [CommandItem(entry, context)],
    move: (entry, context) => [MovedItem(entry, context)],
    moveLabel: (entry, context) => [MovedItem(entry, context)],
    submenu: (entry, context) => [MovedItem(entry, context)],
    link: (entry, context) => [{
        id: entry.id,
        label: TextOf(context.areas, entry.labelKey),
        href: entry.href,
    }],
    group: GroupItems,
    separator: () => [{ type: KIND_SEPARATOR }],
    role: RoleItems,
    choices: (entry, context) => [{
        label: TextOf(context.areas, entry.labelKey),
        submenu: ChoiceItems(entry, context),
    }],
    menu: (entry, context) => [{
        id: entry.id,
        label: TextOf(context.areas, entry.labelKey),
        submenu: TidySeparators(entry.entries.flatMap((inner) => EntryItems(inner, context))),
    }],
    info: (entry, context) => [{
        id: entry.id,
        label: InfoLabel(entry, context),
        enabled: false,
    }],
});

function EntryItems(entry, context)
{
    return IsNative(entry)
        ? ITEM_BUILDERS[entry.kind](entry, context)
        : [];
}

// A separator never leads, trails or repeats.
function TidySeparators(items)
{
    const tidy = [];
    items.forEach((item) =>
    {
        const last = tidy[tidy.length - 1];
        const isRepeat = item.type === KIND_SEPARATOR && (!last || last.type === KIND_SEPARATOR);
        if (!isRepeat)
        {
            tidy.push(item);
        }
    });
    while (tidy.length && tidy[tidy.length - 1].type === KIND_SEPARATOR)
    {
        tidy.pop();
    }
    return tidy;
}

function MenuItem(menu, context)
{
    const items = menu.entries.flatMap((entry) => EntryItems(entry, context));
    return {
        label: TextOf(context.areas, menu.headingKey),
        submenu: TidySeparators(items),
    };
}

// The page's own hidden and disabled flags for table entries, by entry id.
function ApplyItemStates(items, itemStates)
{
    return items.map((item) =>
    {
        const flags = itemStates[item.id] || {};
        const next = { ...item };
        if (flags.hidden)
        {
            next.visible = false;
        }
        if (flags.disabled)
        {
            next.enabled = false;
        }
        if (item.submenu)
        {
            next.submenu = ApplyItemStates(item.submenu, itemStates);
        }
        return next;
    });
}

/** Keeps only {id: {hidden, disabled}} booleans from what the page reported. */
function CleanItemStates(reported)
{
    const clean = {};
    if (!reported || typeof reported !== 'object')
    {
        return clean;
    }
    Object.entries(reported).forEach(([id, flags]) =>
    {
        clean[id] = { hidden: flags?.hidden === true, disabled: flags?.disabled === true };
    });
    return clean;
}

/**
 * The native menu template for the table: one top-level item per menu, in table order.
 * Items carry `commandId` (sent to the page) or `href` (opened by the app); `state` holds the
 * channel, channels, mode, modes and version that the Studio and Help menus show.
 */
function BuildTemplate({ table, areas, state, nativeConfig, itemStates = {} })
{
    const context = {
        areas,
        state,
        keyNames: nativeConfig.acceleratorKeys,
        allowedRoles: nativeConfig.allowedRoles,
    };
    const template = table.menus.map((menu) => MenuItem(menu, context));
    return ApplyItemStates(template, itemStates);
}

// The ids the page may be sent: every commandId in the template.
function CommandIds(template)
{
    const ids = [];
    const walk = (items) => items.forEach((item) =>
    {
        if (item.commandId)
        {
            ids.push(item.commandId);
        }
        walk(item.submenu || []);
    });
    walk(template);
    return ids;
}

// Electron items: `commandId` items call `onCommand(id)`, `href` items call `onLink(href)`.
function AttachClicks(template, handlers)
{
    return template.map((source) =>
    {
        const { commandId, href, submenu, ...item } = source;
        if (commandId)
        {
            item.click = () => handlers.onCommand(commandId);
        }
        if (href)
        {
            item.click = () => handlers.onLink(href);
        }
        if (submenu)
        {
            item.submenu = AttachClicks(submenu, handlers);
        }
        return item;
    });
}

module.exports = {
    AttachClicks,
    CleanItemStates,
    BuildTemplate,
    CommandIds,
    ReadStudioText,
    TextOf,
};
