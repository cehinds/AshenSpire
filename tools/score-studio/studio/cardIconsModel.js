// The Card icons view's editing rules, with no page in them: a working copy of one template's
// settings, the moves and edits that change it, and how it goes back into the config file.
import viewTable from './cardIconsView.json' with { type: 'json' };
import { ResolveRailConfig } from '../../../src/model/cardIconRailConfig.js';
import { StudioText } from '../studioText.js';

const NOTE_KEY = '$note';
const PATH_SEPARATOR = '.';
const SLUG_SEPARATOR = '-';
const NOT_FOUND = -1;
const JSON_INDENT = 2;
const FILE_ENDING = '\n';
const { baseTemplateId } = viewTable;
const DynamicNotePrefix = Object.freeze({
    groupMax: 'base.groupMax.',
    templates: 'templates.',
    icons: 'base.icons.',
});
const NoteText = Object.freeze({
    groupMax: 'cardIcons.notes.groupMax',
    templateOverride: 'cardIcons.notes.templateOverride',
    iconOutlineWidth: 'cardIcons.notes.iconOutlineWidth',
});

export function CloneValue(value)
{
    return structuredClone(value);
}

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** The settings of one template, resolved over base, as a copy that can be edited freely. */
export function WorkingFor(railDocument, templateId)
{
    return CloneValue(ResolveRailConfig(railDocument, templateId));
}

/** The keys of the working copy that differ from base, nested the way templates store them. */
export function SettingsDiff(base, working)
{
    const diff = {};
    for (const [key, value] of Object.entries(working))
    {
        const baseValue = base[key];
        if (JSON.stringify(baseValue) === JSON.stringify(value))
        {
            continue;
        }
        diff[key] = isPlainObject(value) && isPlainObject(baseValue)
            ? SettingsDiff(baseValue, value)
            : CloneValue(value);
    }
    return diff;
}

/** Saves the working copy into a template; the base template saves into base itself. */
export function SaveTemplate(railDocument, templateId, working)
{
    const saved = CloneValue(railDocument);
    if (templateId === baseTemplateId)
    {
        saved.base = CloneValue(working);
        saved.templates[templateId].overrides = {};
        return saved;
    }
    saved.templates[templateId].overrides = SettingsDiff(saved.base, working);
    return saved;
}

function slugFor(name)
{
    const words = name.toLowerCase().match(/[a-z0-9]+/g) || [viewTable.fallbackTemplateSlug];
    return words.join(SLUG_SEPARATOR);
}

/** Adds a template named by the owner, holding the working copy's differences from base. */
export function SaveAsTemplate(railDocument, name, working)
{
    const saved = CloneValue(railDocument);
    const baseSlug = slugFor(name);
    let id = baseSlug;
    let attempt = 1;
    while (saved.templates[id])
    {
        attempt += 1;
        id = `${baseSlug}${SLUG_SEPARATOR}${attempt}`;
    }
    saved.templates[id] = {
        name: name.trim(),
        overrides: SettingsDiff(saved.base, working),
    };
    return {
        railDocument: saved,
        templateId: id,
    };
}

/** True when the template can be deleted: not the base template, and not the last one. */
export function CanDeleteTemplate(railDocument, templateId)
{
    return templateId !== baseTemplateId && Boolean(railDocument.templates[templateId]);
}

/** Removes a template; the game falls back to the base template if it used that one. */
export function DeleteTemplate(railDocument, templateId)
{
    const saved = CloneValue(railDocument);
    delete saved.templates[templateId];
    if (saved.activeTemplate === templateId)
    {
        saved.activeTemplate = baseTemplateId;
    }
    return saved;
}

export function SetActiveTemplate(railDocument, templateId)
{
    const saved = CloneValue(railDocument);
    saved.activeTemplate = templateId;
    return saved;
}

// ---- edits to a working copy ----

/** Moves one item of a list to another place in it. */
export function MoveItem(list, from, to)
{
    if (from === to || from === NOT_FOUND || to === NOT_FOUND)
    {
        return;
    }
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
}

export function SetAtPath(settings, path, value)
{
    const keys = path.split(PATH_SEPARATOR);
    const last = keys.pop();
    let target = settings;
    for (const key of keys)
    {
        target[key] = isPlainObject(target[key]) ? target[key] : {};
        target = target[key];
    }
    target[last] = value;
}

export function GetAtPath(settings, path)
{
    return path.split(PATH_SEPARATOR).reduce((value, key) => value?.[key], settings);
}

/** Moves a tag pattern from one group's list to a place in another's (or the same) list. */
export function MoveTagPattern(settings, move)
{
    const fromGroup = settings.groups[move.fromGroup];
    const toGroup = settings.groups[move.toGroup];
    const [pattern] = fromGroup.tags.splice(move.fromIndex, 1);
    toGroup.tags.splice(move.toIndex, 0, pattern);
}

export function AddTagPattern(settings, groupIndex, pattern)
{
    const everyPattern = settings.groups.flatMap(group => group.tags);
    if (pattern && !everyPattern.includes(pattern))
    {
        settings.groups[groupIndex].tags.push(pattern);
    }
}

export function RemoveTagPattern(settings, groupIndex, patternIndex)
{
    settings.groups[groupIndex].tags.splice(patternIndex, 1);
}

/** The tags a custom assignment gives one icon. */
export function AssignedTags(settings, iconId)
{
    return settings.assign
        .filter(entry => entry.icon === iconId)
        .flatMap(entry => entry.tags);
}

/** Gives the icon exactly these tags; a tag leaves any other icon it was assigned to. */
export function SetAssignedTags(settings, iconId, tags)
{
    const others = settings.assign
        .filter(entry => entry.icon !== iconId)
        .map(entry => ({
            icon: entry.icon,
            tags: entry.tags.filter(tag => !tags.includes(tag)),
        }))
        .filter(entry => entry.tags.length > 0);
    settings.assign = tags.length > 0
        ? [
            ...others,
            {
                icon: iconId,
                tags: [...tags],
            },
        ]
        : others;
}

/** Sets or clears (empty value) one override of one icon; an icon with none left goes. */
export function SetIconOverride(settings, iconId, key, value)
{
    const icons = settings.icons;
    const entry = icons[iconId] || {};
    const isEmpty = value === '' || value === null || value === undefined;
    if (isEmpty)
    {
        delete entry[key];
    }
    else
    {
        entry[key] = value;
    }
    if (Object.keys(entry).length === 0)
    {
        delete icons[iconId];
        return;
    }
    icons[iconId] = entry;
}

export function SetIconHidden(settings, iconId, hidden)
{
    const hiddenIcons = settings.hide.icons.filter(id => id !== iconId);
    settings.hide.icons = hidden ? [...hiddenIcons, iconId] : hiddenIcons;
}

/** Keeps groupMax keyed by exactly the groups the working copy has. */
export function SyncGroupMax(settings, fallbackMax)
{
    const kept = {};
    for (const group of settings.groups)
    {
        kept[group.id] = settings.groupMax[group.id] ?? fallbackMax;
    }
    settings.groupMax = kept;
}

// ---- the file ----

function leafPaths(value, path = [], found = [])
{
    if (Array.isArray(value))
    {
        value.forEach((item, index) => leafPaths(item, [...path, String(index)], found));
        return found;
    }
    if (isPlainObject(value))
    {
        for (const [key, child] of Object.entries(value))
        {
            if (key !== NOTE_KEY)
            {
                leafPaths(child, [...path, key], found);
            }
        }
        return found;
    }
    found.push({
        path: path.join(PATH_SEPARATOR),
        value,
    });
    return found;
}

function isDynamicNoteKey(key)
{
    return Object.values(DynamicNotePrefix).some(prefix => key.startsWith(prefix))
        && !key.includes('{');
}

function dynamicNoteFor(leaf, railDocument)
{
    const { path } = leaf;
    if (path.startsWith(DynamicNotePrefix.groupMax))
    {
        const id = path.slice(DynamicNotePrefix.groupMax.length);
        const group = railDocument.base.groups.find(candidate => candidate.id === id);
        return StudioText(NoteText.groupMax, { name: group?.name || id });
    }
    if (path.startsWith(DynamicNotePrefix.templates))
    {
        const [, templateId, , ...rest] = path.split(PATH_SEPARATOR);
        const template = railDocument.templates[templateId];
        return StudioText(NoteText.templateOverride, {
            name: template?.name || templateId,
            path: rest.join(PATH_SEPARATOR),
        });
    }
    const [, , iconId] = path.split(PATH_SEPARATOR);
    return StudioText(NoteText.iconOutlineWidth, { icon: iconId });
}

/** Rewrites the notes that follow the data (group caps, template and icon numbers). */
export function RebuildNotes(railDocument)
{
    const rebuilt = CloneValue(railDocument);
    const leaves = leafPaths(rebuilt);
    const leafKeys = new Set(leaves.map(leaf => leaf.path));
    const notes = Object.fromEntries(
        Object.entries(rebuilt[NOTE_KEY] || {})
            .filter(([key]) => !isDynamicNoteKey(key) || leafKeys.has(key)),
    );
    const numberLeaves = leaves.filter(leaf => typeof leaf.value === 'number');
    for (const leaf of numberLeaves)
    {
        const needsNote = isDynamicNoteKey(leaf.path) && !notes[leaf.path];
        if (needsNote)
        {
            notes[leaf.path] = dynamicNoteFor(leaf, rebuilt);
        }
    }
    rebuilt[NOTE_KEY] = notes;
    return rebuilt;
}

/** The file's text: two-space JSON with the notes last, as the game's other config files. */
export function SerializeDocument(railDocument)
{
    return JSON.stringify(RebuildNotes(railDocument), null, JSON_INDENT) + FILE_ENDING;
}

export function ParseDocument(text)
{
    return JSON.parse(text);
}

/** A document whose base is the working copy, so card faces draw it before it is saved. */
export function PreviewDocumentFor(working)
{
    return {
        activeTemplate: baseTemplateId,
        base: working,
        templates: {
            [baseTemplateId]: {
                name: baseTemplateId,
                overrides: {},
            },
        },
    };
}
