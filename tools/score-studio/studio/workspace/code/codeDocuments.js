// What the Code view shows for a listed file: its current JSON text, its baseline text for diff
// highlights, whether Studio can write it back, and how an edit is applied.
import explorer from '../config/explorerConfig.js';
import { StudioText } from '../../../studioText.js';
import { RegisteredStudioSaveFiles } from '../../../studioSave.js';
import { StudioSaveDocument } from '../../../studioSaveFiles.js';
import { ApplyCardJsonText, CardJsonText } from '../../cardJsonDialog.js';
import { registries } from '../../studioCore.js';
import { state } from '../../studioState.js';
import { PushHistory } from '../../history.js';
import { SaveDraft } from '../../draft.js';
import { FightSetupCodeSource } from '../../fightSetupCode.js';
import { KindOf } from '../kinds/kindRegistry.js';
import { BuiltinRecordsOf, FindRecord, UpdateRecord } from '../kinds/kindRecords.js';
import { ClearStagedRecordEdits } from '../inspector/recordSectionTools.js';
import {
    IsEditableSourcePath,
    OriginalSourceTextOf,
    SaveSourceText,
    SourceTextOf,
} from '../nav/sourceFiles.js';
import {
    ApplyItemJsonText,
    ItemJsonText,
    OriginalItemJsonText,
} from './codeItemApply.js';

const { kinds, json } = explorer;
const READ_ONLY_KEY = 'workspaceExplorer.code.readOnly';
const DEFAULT_NOTICE = 'record';
const GONE_KEY = 'workspaceExplorer.code.gone';
const NO_SAVED_AT = undefined;
const NO_TEXT = '';

function jsonText(value)
{
    return JSON.stringify(
        value,
        null,
        json.indent,
    );
}

function isVisible([key])
{
    return !key.startsWith(json.internalFieldPrefix);
}

function recordText(record)
{
    return jsonText(Object.fromEntries(Object.entries(record).filter(isVisible)));
}

function saveFileText(saveFile)
{
    return jsonText(StudioSaveDocument(
        saveFile.name,
        saveFile.read(),
        NO_SAVED_AT,
        saveFile.kind,
    ));
}

function originalCardText(ref)
{
    if (!registries.cards.has(ref))
    {
        return undefined;
    }
    return CardJsonText(registries.cards.get(ref));
}

const Sources = Object.freeze({
    [kinds.card]: {
        find: (ref) => state.cards.find((card) => card.id === ref),
        text: CardJsonText,
        original: originalCardText,
        apply: ApplyCardJsonText,
    },
    [kinds.fight]: {
        ...FightSetupCodeSource,
        text: recordText,
    },
    [kinds.item]: {
        find: (ref) => state.items.find((item) => item.key === ref),
        text: ItemJsonText,
        original: OriginalItemJsonText,
        apply: ApplyItemJsonText,
    },
    [kinds.save]: {
        find: (ref) => RegisteredStudioSaveFiles().find((saveFile) => saveFile.name === ref),
        text: saveFileText,
    },
    [kinds.source]: {
        find: SourceTextOf,
        text: (text) => text,
        original: OriginalSourceTextOf,
        isWritable: IsEditableSourcePath,
        applyAsync: SaveSourceText,
    },
});

function applyRecordJsonText(kindId, ref, nextText)
{
    const current = FindRecord(kindId, ref);
    if (!current)
    {
        return { problem: StudioText(GONE_KEY) };
    }
    let parsed;
    try
    {
        parsed = JSON.parse(nextText);
    }
    catch (error)
    {
        return { problem: error.message || StudioText(GONE_KEY) };
    }
    if (!parsed || typeof parsed !== typeof current || Array.isArray(parsed))
    {
        return { problem: readOnlyNotice(kindId) };
    }
    const { idField, nameField } = KindOf(kindId).source;
    const cleaned = Object.fromEntries(
        Object.entries(parsed).filter(isVisible),
    );
    cleaned[idField] = current[idField];
    PushHistory();
    UpdateRecord(kindId, ref, existing => ({
        ...existing,
        ...cleaned,
    }));
    ClearStagedRecordEdits(kindId, ref);
    SaveDraft({ autoName: false });
    return {
        problem: NO_TEXT,
        name: cleaned[nameField] || ref,
    };
}

function recordSource(kindId)
{
    const kind = KindOf(kindId);
    const editable = Boolean(kind?.source?.editableBuiltin);
    const idField = kind?.source?.idField;
    return {
        find: (ref) => FindRecord(kindId, ref),
        text: recordText,
        original: editable
            ? (ref) =>
            {
                const base = BuiltinRecordsOf(kindId).find(row => row[idField] === ref);
                return base
                    ? recordText(base)
                    : undefined;
            }
            : undefined,
        apply: editable
            ? (ref, nextText) => applyRecordJsonText(kindId, ref, nextText)
            : undefined,
    };
}

function sourceOf(kindId)
{
    return Sources[kindId] ?? recordSource(kindId);
}

function missingDocument()
{
    return {
        exists: false,
        text: NO_TEXT,
        baselineText: NO_TEXT,
        writable: false,
        notice: StudioText(GONE_KEY),
        apply: () => ({ problem: StudioText(GONE_KEY) }),
    };
}

function readOnlyNotice(kindId)
{
    const specific = `${READ_ONLY_KEY}.${kindId}`;
    const notice = StudioText(specific);
    return notice === specific
        ? StudioText(`${READ_ONLY_KEY}.${DEFAULT_NOTICE}`)
        : notice;
}

/**
 * The document of a listed file: { exists, text, baselineText, writable, notice, apply(text),
 * applyAsync?(text) }. notice is why a file cannot be edited.
 */
export function DocumentOf(file)
{
    const source = sourceOf(file.kind);
    const record = source.find(file.ref);
    if (record === undefined || record === null)
    {
        return missingDocument();
    }
    const text = source.text(record);
    const writable = source.isWritable
        ? source.isWritable(file.ref)
        : Boolean(source.apply || source.applyAsync);
    const baseline = source.original?.(file.ref);
    const doc = {
        exists: true,
        text,
        baselineText: baseline !== undefined ? baseline : text,
        writable,
        notice: writable
            ? NO_TEXT
            : readOnlyNotice(file.kind),
        apply: source.apply
            ? (nextText) => source.apply(file.ref, nextText)
            : () => ({ problem: readOnlyNotice(file.kind) }),
    };
    if (source.applyAsync && writable)
    {
        doc.applyAsync = (nextText) => source.applyAsync(file.ref, nextText);
    }
    return doc;
}
