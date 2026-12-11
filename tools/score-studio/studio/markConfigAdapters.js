// Reads and writes a mark group's box in the Game rules files the content editor holds, so the
// Studio fields, the card faces and the hand handles all see one value. The editing code works in
// cqw; a group kept in percent is converted here.
import { GetFieldValue, SetFieldValue } from '../contentEditor/fieldPaths.js';
import { ContentEditorStore } from '../contentEditor/contentEditor.js';
import { OpenGameRules } from './gameRulesHost.js';
import config from './markConfigAdapters.json' with { type: 'json' };

const { keys } = config;

/** The target a selected part edits (footer or rail), or null when the part has no box. */
export function MarkTargetOf(partId)
{
    const name = config.partTargets[partId];
    return name
        ? {
            name,
            ...config.targets[name],
        }
        : null;
}

async function openRoot(target)
{
    await OpenGameRules();
    const store = await ContentEditorStore();
    await store.Load(target.file);
    return {
        root: () => GetFieldValue(store.Root(target.file), target.root),
        changed: () => store.MarkChanged(target.file),
    };
}

function axisFactor(target, axis)
{
    return axis === keys.offsetX
        ? target.xScale * target.xSign
        : target.yScale * target.ySign;
}

function overridesIn(root, target)
{
    const holder = GetFieldValue(root, target.overridesPath);
    if (holder)
    {
        return holder;
    }
    SetFieldValue(root, target.overridesPath, {});
    return GetFieldValue(root, target.overridesPath);
}

function groupBoxOf(root, target, sizePath)
{
    const fromFile = (path, axis) => (GetFieldValue(root, path) ?? config.zero)
        / axisFactor(target, axis);
    return {
        [keys.size]: GetFieldValue(root, sizePath),
        [keys.offsetX]: fromFile(target.offsetXPath, keys.offsetX),
        [keys.offsetY]: fromFile(target.offsetYPath, keys.offsetY),
    };
}

// A mark inherits the group's offset only where the marks move with it (the footer's do).
function markGroupBoxOf(root, target, sizePath)
{
    const group = groupBoxOf(root, target, sizePath);
    return target.marksFollowGroup
        ? group
        : {
            ...group,
            [keys.offsetX]: config.zero,
            [keys.offsetY]: config.zero,
        };
}

function writeGroupTo(root, target, sizePath, values)
{
    const writes = [
        [sizePath, values[keys.size], 1],
        [target.offsetXPath, values[keys.offsetX], axisFactor(target, keys.offsetX)],
        [target.offsetYPath, values[keys.offsetY], axisFactor(target, keys.offsetY)],
    ];
    writes
        .filter(([, value]) => value !== undefined)
        .forEach(([path, value, factor]) => SetFieldValue(root, path, value * factor));
}

/** An adapter over one target's file for markBoxEdit; markCount picks the footer's size row. */
export async function OpenMarkAdapter(target, markCount)
{
    const file = await openRoot(target);
    const sizePath = target.sizePath.replace(config.countPlaceholder, String(markCount));
    return {
        groupBox: () => groupBoxOf(file.root(), target, sizePath),
        markGroupBox: () => markGroupBoxOf(file.root(), target, sizePath),
        overrideOf: (markId) => overridesIn(file.root(), target)[markId],
        writeGroup: (values) =>
        {
            writeGroupTo(file.root(), target, sizePath, values);
            file.changed();
        },
        writeOverride: (markId, values) =>
        {
            const overrides = overridesIn(file.root(), target);
            overrides[markId] = {
                ...(overrides[markId] ?? {}),
                ...values,
            };
            file.changed();
        },
    };
}
