// File > Import / export for Fight setups: download them as JSON, import a file of them and
// write them into the game. Hidden controls carry each action, as the dialog's rows expect.
import setupConfig from './playSetup.json' with { type: 'json' };
import transferConfig from './fightSetupImportExport.json' with { type: 'json' };
import studioConfig from './fightSetupStudio.json' with { type: 'json' };
import {
    MergeSetups,
    SetupsInFile,
} from '../../../src/dev/fightSetup.js';
import { ContentEditorStore } from '../contentEditor/contentEditor.js';
import { StudioText } from '../studioText.js';
import {
    DomEvent,
    DomTag,
} from './kit/dom.js';
import { RefreshKnownSetups } from './fightSetupStore.js';
import { OpenGameRules } from './gameRulesHost.js';
import { WorkspaceToast } from './workspace/kit/toast.js';

const { words: wordKeys, problemJoin, textRoot } = studioConfig;
const NO_ACTION = null;

function words(key, tokens)
{
    return StudioText(`${textRoot}.${key}`, tokens);
}

function toast(key, tokens)
{
    WorkspaceToast(words(key, tokens), NO_ACTION);
}

/** The export document for `setups`. */
export function FightSetupsDocument(setups)
{
    return {
        schema: transferConfig.schema,
        name: transferConfig.documentName,
        [setupConfig.setupsPath]: setups,
    };
}

async function openSetups()
{
    await OpenGameRules();
    return RefreshKnownSetups();
}

async function importFile(file)
{
    let parsed;
    try
    {
        parsed = JSON.parse(await file.text());
    }
    catch (error)
    {
        toast(wordKeys.badJson, { error: error.message });
        return;
    }
    const incoming = SetupsInFile(parsed, setupConfig.setupsPath);
    if (!incoming)
    {
        toast(wordKeys.notSetups);
        return;
    }
    const existing = await openSetups();
    const result = MergeSetups(existing, incoming);
    const store = await ContentEditorStore();
    store?.MarkChanged(setupConfig.setupsFile);
    toast(wordKeys.imported, {
        added: result.added,
        replaced: result.replaced,
        skipped: result.problems.length,
    });
    if (result.problems.length)
    {
        toast(wordKeys.skipped, { problems: result.problems.join(problemJoin) });
    }
}

async function downloadSetups()
{
    const setups = await openSetups();
    const text = JSON.stringify(FightSetupsDocument(setups), null, transferConfig.indent);
    const link = document.createElement(DomTag.Anchor);
    link.href = URL.createObjectURL(new Blob([text], { type: transferConfig.mime }));
    link.download = transferConfig.fileName;
    link.click();
    URL.revokeObjectURL(link.href);
}

async function saveToGame()
{
    await openSetups();
    const store = await ContentEditorStore();
    const result = await store?.File(setupConfig.setupsFile).Save();
    const wordKey = result?.saved
        ? wordKeys.saved
        : wordKeys.saveFailed;
    toast(wordKey, { reason: result?.refused ?? studioConfig.empty });
}

/** Wires the hidden controls the Import / export dialog's Fight setups row clicks. */
export function WireFightSetupImportExport()
{
    const input = document.getElementById(transferConfig.importId);
    input?.addEventListener(DomEvent.Change, async () =>
    {
        const file = input.files?.[0];
        input.value = studioConfig.empty;
        if (file)
        {
            await importFile(file);
        }
    });
    document.getElementById(transferConfig.downloadId)
        ?.addEventListener(DomEvent.Click, downloadSetups);
    document.getElementById(transferConfig.saveId)
        ?.addEventListener(DomEvent.Click, saveToGame);
}
