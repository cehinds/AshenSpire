// The saved Fight setups as the Game rules editor holds them: its open file, edited in place.
// Both the section's buttons and the Code view read and write the setups here.
import setupConfig from './playSetup.json' with { type: 'json' };
import {
    ContentEditorStore,
    ReloadShownSection,
} from '../contentEditor/contentEditor.js';
import { SetKnownSetups } from './playSetup.js';

const NO_SETUPS = [];
let openStore = null;

function setupsOf(store)
{
    const root = store?.Root(setupConfig.setupsFile);
    const setups = root?.[setupConfig.setupsPath];
    return Array.isArray(setups)
        ? setups
        : NO_SETUPS;
}

/** Loads the setups file into the open editor; the setups, unsaved edits included. */
export async function RefreshKnownSetups()
{
    openStore = await ContentEditorStore();
    if (!openStore)
    {
        return NO_SETUPS;
    }
    await openStore.Load(setupConfig.setupsFile);
    const setups = setupsOf(openStore);
    SetKnownSetups(setups);
    return setups;
}

/** The setup with this id from the last refresh, or undefined. */
export function SetupById(id)
{
    return setupsOf(openStore).find((setup) => setup[setupConfig.idField] === id);
}

/** Replaces the setup with this id by `next`, marks the file changed and redraws the section. */
export function ReplaceSetup(id, next)
{
    const setups = setupsOf(openStore);
    const at = setups.findIndex((setup) => setup[setupConfig.idField] === id);
    if (at < 0)
    {
        return false;
    }
    setups[at] = next;
    openStore.MarkChanged(setupConfig.setupsFile);
    ReloadShownSection();
    return true;
}
