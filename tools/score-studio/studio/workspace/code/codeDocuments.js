// What the Code view shows for a listed file: the JSON text Studio holds for it, whether Studio can
// write it back, and how an edit is applied. Cards go through the "View or edit JSON" apply path.
import explorer from '../config/explorerConfig.js';
import { StudioText } from '../../../studioText.js';
import { ListLoadouts } from '../../../loadoutStore.js';
import { RegisteredStudioSaveFiles } from '../../../studioSave.js';
import { StudioSaveDocument } from '../../../studioSaveFiles.js';
import { ApplyCardJsonText, CardJsonText } from '../../cardJsonDialog.js';
import { state } from '../../studioState.js';
import { FightSetupCodeSource } from '../../fightSetupCode.js';
import { FindRecord } from '../kinds/kindRecords.js';

const { kinds, json } = explorer;
const READ_ONLY_KEY = 'workspaceExplorer.code.readOnly';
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

const Sources = Object.freeze({
    [kinds.card]: {
        find: (ref) => state.cards.find((card) => card.id === ref),
        text: CardJsonText,
        apply: ApplyCardJsonText,
    },
    [kinds.item]: {
        find: (ref) => state.items.find((item) => item.key === ref),
        text: recordText,
    },
    [kinds.deck]: {
        find: (ref) => (state.customDecks || []).find((deck) => deck.id === ref),
        text: recordText,
    },
    [kinds.loadout]: {
        find: (ref) => ListLoadouts().find((loadout) => loadout.id === ref),
        text: recordText,
    },
    [kinds.fight]: {
        ...FightSetupCodeSource,
        text: recordText,
    },
    [kinds.class]: {
        find: (ref) => FindRecord(kinds.class, ref),
        text: recordText,
    },
    [kinds.character]: {
        find: (ref) => FindRecord(kinds.character, ref),
        text: recordText,
    },
    [kinds.save]: {
        find: (ref) => RegisteredStudioSaveFiles().find((saveFile) => saveFile.name === ref),
        text: saveFileText,
    },
});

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

/**
 * The document of a listed file: { exists, text, writable, notice, apply(text) }. notice is why a
 * file cannot be edited; apply returns { problem ('' when applied), name }.
 */
export function DocumentOf(file)
{
    const source = Sources[file.kind];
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
            : StudioText(`${READ_ONLY_KEY}.${file.kind}`),
        apply: (text) => source.apply(file.ref, text),
    };
}
