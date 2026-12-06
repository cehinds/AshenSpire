// Views and applies equipment/item JSON edits from the Code view, recording one Undo step,
// marking _edited, saving the draft and emitting a Studio content update so all panes sync.
import config from './codeItemApply.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { state } from '../../studioState.js';
import { PushHistory } from '../../history.js';
import { SaveDraft } from '../../draft.js';
import { EmitStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { RenderItemsGrid } from '../../itemsGallery.js';
import { RenderItemInspector } from '../../itemInspector.js';

const { indent, internalPrefix, immutableFields, types, textKeys } = config;
const baselines = new Map();

function isVisibleEntry([key])
{
    return !key.startsWith(internalPrefix);
}

function visibleFields(item)
{
    return Object.fromEntries(Object.entries(item).filter(isVisibleEntry));
}

/** Pretty-printed JSON of an equipment/item record without internal Studio flags. */
export function ItemJsonText(item)
{
    const text = JSON.stringify(visibleFields(item), null, indent);
    if (item && !baselines.has(item.key))
    {
        baselines.set(item.key, text);
    }
    return text;
}

/** Captures the initial unmodified JSON snapshot of an item once, for diff highlights. */
export function EnsureItemBaseline(item)
{
    if (item && !baselines.has(item.key))
    {
        baselines.set(item.key, JSON.stringify(visibleFields(item), null, indent));
    }
}

/** Captures baseline snapshots for every unedited item in `items` (called before Inspector edits). */
export function CaptureItemBaselines(items)
{
    for (const item of items || [])
    {
        if (item && !item._edited)
        {
            EnsureItemBaseline(item);
        }
    }
}

/** The item's baseline JSON captured before Code/Studio edits, or undefined. */
export function OriginalItemJsonText(itemKey)
{
    return baselines.get(itemKey);
}

function parseItemObject(text)
{
    let parsed;
    try
    {
        parsed = JSON.parse(text);
    }
    catch (error)
    {
        return { problem: error.message || StudioText(textKeys.invalidJson) };
    }
    if (!parsed || typeof parsed !== types.object || Array.isArray(parsed))
    {
        return { problem: StudioText(textKeys.notObject) };
    }
    return { parsed };
}

function replaceVisibleFields(item, next)
{
    const preserved = Object.fromEntries(immutableFields.map((field) => [field, item[field]]));
    for (const key of Object.keys(item))
    {
        if (!key.startsWith(internalPrefix))
        {
            delete item[key];
        }
    }
    for (const [key, value] of Object.entries(next))
    {
        if (!key.startsWith(internalPrefix))
        {
            item[key] = value;
        }
    }
    for (const field of immutableFields)
    {
        if (preserved[field] !== undefined)
        {
            item[field] = preserved[field];
        }
    }
}

/**
 * Validates and applies JSON text to the equipment/item with `itemKey`.
 * Returns { problem ('' when applied), name }.
 */
export function ApplyItemJsonText(itemKey, text)
{
    const item = state.items.find((entry) => entry.key === itemKey);
    if (!item)
    {
        return { problem: StudioText(textKeys.notFound) };
    }
    const { parsed, problem } = parseItemObject(text);
    if (problem)
    {
        return { problem };
    }
    EnsureItemBaseline(item);
    PushHistory();
    replaceVisibleFields(item, parsed);
    item._edited = true;
    SaveDraft();
    RenderItemsGrid();
    RenderItemInspector();
    EmitStudioEvent(StudioEventNames.content);
    return {
        problem: '',
        name: item.name || item.key,
    };
}
