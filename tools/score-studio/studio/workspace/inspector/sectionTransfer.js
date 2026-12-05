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

// Each name the section's JSON may hold, and where its value sits in the section's slice: a
// card key sits under its own name, a derived value under its prefixed name.
function entriesOf(sectionId)
{
    const keys = (tools.memory.keys[sectionId] ?? []).map((name) => [name, name]);
    const derived = (tools.memory.derived[sectionId] ?? [])
        .map((name) => [name, `${tools.memory.derivedPrefix}${name}`]);
    return [...keys, ...derived];
}

function namesOf(sectionId)
{
    return entriesOf(sectionId).map(([name]) => name);
}

/** What the section holds of the card (its keys and derived values), as the object to export. */
export function SectionData(sectionId, card)
{
    const slice = JSON.parse(SliceOf(sectionId, card));
    return Object.fromEntries(entriesOf(sectionId)
        .filter(([, sliceKey]) => sliceKey in slice)
        .map(([name, sliceKey]) => [name, slice[sliceKey]]));
}

const ARRAY_KIND = 'array';
const NULL_KIND = 'null';

function kindOf(value)
{
    if (Array.isArray(value))
    {
        return ARRAY_KIND;
    }
    return value === null
        ? NULL_KIND
        : typeof value;
}

// A nullable key's null is an absent value (no Scoring override), which any kind may fill or clear.
function sameKind(name, current, pasted)
{
    const either = [kindOf(current), kindOf(pasted)];
    const isNullable = tools.memory.nullableKeys.keys.includes(name);
    return (isNullable && either.includes(NULL_KIND)) || either[0] === either[1];
}

/**
 * The slice to write for pasted JSON: the card's current slice with the section's keys the JSON
 * holds laid over it. Returns { slice }, { empty: true } when the JSON holds none of them, or
 * { mismatched } naming keys whose value is not the kind the card holds (a word for a number).
 */
export function MergedImport(sectionId, card, pasted)
{
    const known = entriesOf(sectionId).filter(([name]) => name in pasted);
    if (known.length === 0)
    {
        return { empty: true };
    }
    const merged = JSON.parse(SliceOf(sectionId, card));
    const isWrongKind = ([name, sliceKey]) =>
        sliceKey in merged && !sameKind(name, merged[sliceKey], pasted[name]);
    const mismatched = known.filter(isWrongKind).map(([name]) => name);
    if (mismatched.length)
    {
        return { mismatched };
    }
    known.forEach(([name, sliceKey]) =>
    {
        merged[sliceKey] = pasted[name];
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
        WorkspaceToast(words('importEmpty', { name, keys: namesOf(sectionId).join(', ') }), null);
        return;
    }
    if (result.mismatched)
    {
        WorkspaceToast(words('importWrongKind', { keys: result.mismatched.join(', ') }), null);
        return;
    }
    WriteSlice(sectionId, card.id, result.slice);
    WorkspaceToast(words('importDone', { name, card: card.name }), null);
}
