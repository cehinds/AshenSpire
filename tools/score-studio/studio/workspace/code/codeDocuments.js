// What the Code view shows for a listed file: the JSON text Studio holds for it, whether Studio can
// write it back, and how an edit is applied. Cards go through the "View or edit JSON" apply path.
import explorer from '../config/explorerConfig.js';
import { StudioText } from '../../../studioText.js';
import { RegisteredStudioSaveFiles } from '../../../studioSave.js';
import { StudioSaveDocument } from '../../../studioSaveFiles.js';
import { ApplyCardJsonText, CardJsonText } from '../../cardJsonDialog.js';
import { state } from '../../studioState.js';
import { FightSetupCodeSource } from '../../fightSetupCode.js';
import { FindRecord } from '../kinds/kindRecords.js';
import { SourceTextOf } from '../nav/sourceFiles.js';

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

// Cards write back through the card JSON dialog's apply path and the save files are generated;
// every other kind is read from the kind registry and read-only here.
const Sources = Object.freeze({
    [kinds.card]: {
        find: (ref) => state.cards.find((card) => card.id === ref),
        text: CardJsonText,
        apply: ApplyCardJsonText,
    },
    [kinds.fight]: {
        ...FightSetupCodeSource,
        text: recordText,
    },
    [kinds.save]: {
        find: (ref) => RegisteredStudioSaveFiles().find((saveFile) => saveFile.name === ref),
        text: saveFileText,
    },
    [kinds.source]: {
        find: SourceTextOf,
        text: (text) => text,
    },
});

function recordSource(kindId)
{
    return {
        find: (ref) => FindRecord(kindId, ref),
        text: recordText,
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
 * The document of a listed file: { exists, text, writable, notice, apply(text) }. notice is why a
 * file cannot be edited; apply returns { problem ('' when applied), name }.
 */
export function DocumentOf(file)
{
    const source = sourceOf(file.kind);
    const record = source.find(file.ref);
    if (!record)
    {
        return missingDocument();
    }
    const writable = Boolean(source.apply);
    return {
        exists: true,
        text: source.text(record),
        writable,
        notice: writable
            ? NO_TEXT
            : readOnlyNotice(file.kind),
        apply: (text) => source.apply(file.ref, text),
    };
}
