// File > Import / export for Fight setups: download them as JSON, import a file of them and
// write them into the game. Hidden controls carry each action, as the dialog's rows expect.
import setupConfig from './playSetup.json' with { type: 'json' };
import transferConfig from './fightSetupImportExport.json' with { type: 'json' };
import { ValidateStoredSetup } from '../../../src/dev/fightSetup.js';
import { ContentEditorStore } from '../contentEditor/contentEditor.js';
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';
import { RefreshKnownSetups } from './fightSetupStore.js';
import { OpenGameRules } from './gameRulesHost.js';
import { WorkspaceToast } from './workspace/kit/toast.js';

const TEXT_ROOT = 'fightSetups.transfer';
const NO_ACTION = null;
const PROBLEM_JOIN = ' ';

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function toast(key, tokens)
{
    WorkspaceToast(words(key, tokens), NO_ACTION);
}

// The setups a file holds: this export's document, the game's file, a list, or one setup.
function setupsIn(parsed)
{
    if (Array.isArray(parsed))
    {
        return parsed;
    }
    if (Array.isArray(parsed?.[setupConfig.setupsPath]))
    {
        return parsed[setupConfig.setupsPath];
    }
    return parsed?.[setupConfig.idKey]
        ? [parsed]
        : null;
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

/** Adds or replaces the setups in the open file; { added, replaced, problems }. */
export function MergeSetups(existing, incoming)
{
    const result = {
        added: 0,
        replaced: 0,
        problems: [],
    };
    for (const setup of incoming)
    {
        const problems = ValidateStoredSetup(setup);
        if (problems.length > 0)
        {
            const label = setup?.[setupConfig.idKey] ?? transferConfig.unknownId;
            result.problems.push(`${label}: ${problems.join(PROBLEM_JOIN)}`);
            continue;
        }
        const at = existing.findIndex((candidate) => candidate.id === setup.id);
        if (at >= 0)
        {
            existing[at] = setup;
            result.replaced += 1;
            continue;
        }
        existing.push(setup);
        result.added += 1;
    }
    return result;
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
        toast('badJson', { error: error.message });
        return;
    }
    const incoming = setupsIn(parsed);
    if (!incoming)
    {
        toast('notSetups');
        return;
    }
    const existing = await openSetups();
    const result = MergeSetups(existing, incoming);
    const store = await ContentEditorStore();
    store?.MarkChanged(setupConfig.setupsFile);
    toast('imported', {
        added: result.added,
        replaced: result.replaced,
        skipped: result.problems.length,
    });
    if (result.problems.length > 0)
    {
        toast('skipped', { problems: result.problems.join(PROBLEM_JOIN) });
    }
}

async function downloadSetups()
{
    const setups = await openSetups();
    const text = JSON.stringify(FightSetupsDocument(setups), null, transferConfig.indent);
    const link = document.createElement('a');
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
    toast(result?.saved
        ? 'saved'
        : 'saveFailed', { reason: result?.refused ?? '' });
}

/** Wires the hidden controls the Import / export dialog's Fight setups row clicks. */
export function WireFightSetupImportExport()
{
    const input = document.getElementById(transferConfig.importId);
    input?.addEventListener(DomEvent.Change, async () =>
    {
        const file = input.files?.[0];
        input.value = '';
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
