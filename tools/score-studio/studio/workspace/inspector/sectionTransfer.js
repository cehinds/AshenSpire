// A section's ⋮ Export and Import: the section's own keys of the card as JSON, to copy out or to
// paste back in. An import applies at once as one edit, so the section's Undo steps it back.
import tools from '../config/sectionTools.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { FormModal, Modal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { SectionName } from './sectionName.js';
import { SliceOf } from './sectionMemory.js';
import { WriteSlice } from './sectionSliceEdit.js';

const SECTION_TEXT = 'workspaceInspector.section';
const JSON_INDENT = 2;
const TEXTAREA_ROW = 'textarea';
const JSON_ROW_KEY = 'json';

function words(key, tokens)
{
    return StudioText(`${SECTION_TEXT}.${key}`, tokens);
}

function keysOf(sectionId)
{
    return tools.memory.keys[sectionId] ?? [];
}

/** The section's own keys of the card (derived values left out), as the object to export. */
export function SectionData(sectionId, card)
{
    const slice = JSON.parse(SliceOf(sectionId, card));
    return Object.fromEntries(keysOf(sectionId)
        .filter((key) => key in slice)
        .map((key) => [key, slice[key]]));
}

/**
 * The slice to write for pasted JSON: the card's current slice with the section's keys the JSON
 * holds laid over it. Returns { slice } or { empty: true } when the JSON holds none of them.
 */
export function MergedImport(sectionId, card, pasted)
{
    const known = keysOf(sectionId).filter((key) => key in pasted);
    if (known.length === 0)
    {
        return { empty: true };
    }
    const merged = JSON.parse(SliceOf(sectionId, card));
    known.forEach((key) =>
    {
        merged[key] = pasted[key];
    });
    return { slice: JSON.stringify(merged) };
}

async function copyToClipboard(text)
{
    try
    {
        await navigator.clipboard.writeText(text);
        return true;
    }
    catch
    {
        return false;
    }
}

/** Shows the section's JSON in a dialog; Copy puts it on the clipboard and says so. */
export async function ExportSection(sectionId, card)
{
    const name = SectionName(sectionId);
    const text = JSON.stringify(SectionData(sectionId, card), null, JSON_INDENT);
    const wantsCopy = await Modal({
        title: words('exportTitle', { name }),
        pre: text,
        confirm: words('exportCopy'),
    });
    if (!wantsCopy)
    {
        return;
    }
    const copied = await copyToClipboard(text);
    WorkspaceToast(
        copied
            ? words('exportCopied', { name })
            : words('exportNotCopied'),
        null,
    );
}

function isPlainObject(value)
{
    const isObject = value !== null && typeof value === 'object';
    return isObject && !Array.isArray(value);
}

function parsedObject(text)
{
    try
    {
        const parsed = JSON.parse(text);
        return isPlainObject(parsed)
            ? { data: parsed }
            : {
                data: null,
                reason: words('importNotObject'),
            };
    }
    catch (error)
    {
        return {
            data: null,
            reason: error.message,
        };
    }
}

/** Asks for JSON and puts its keys for this section on the card as one edit. */
export async function ImportSection(sectionId, card)
{
    const name = SectionName(sectionId);
    const answer = await FormModal({
        title: words('importTitle', { name }),
        text: words('importNote'),
        confirm: words('importConfirm'),
        rows: [
            {
                key: JSON_ROW_KEY,
                label: words('importLabel'),
                type: TEXTAREA_ROW,
                value: JSON.stringify(SectionData(sectionId, card), null, JSON_INDENT),
            },
        ],
    });
    if (!answer)
    {
        return;
    }
    const { data, reason } = parsedObject(answer[JSON_ROW_KEY]);
    if (!data)
    {
        WorkspaceToast(words('importBad', { reason }), null);
        return;
    }
    const result = MergedImport(sectionId, card, data);
    if (result.empty)
    {
        WorkspaceToast(words('importEmpty', { name, keys: keysOf(sectionId).join(', ') }), null);
        return;
    }
    WriteSlice(sectionId, card.id, result.slice);
    WorkspaceToast(words('importDone', { name, card: card.name }), null);
}
