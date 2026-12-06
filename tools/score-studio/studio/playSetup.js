// A Fight setup played in the Playtest frame: the address that carries it, the setups the toolbar
// chooser lists and the one it has chosen. Game-agnostic: the record's own parts stay opaque here.
import setupConfig from './playSetup.json' with { type: 'json' };
import fightConfig from './playFight.json' with { type: 'json' };
import { WithDebugFlag } from './playDebug/playDebugFlag.js';
import studioConfig from './fightSetupStudio.json' with { type: 'json' };
import {
    FightSetupParamName,
    ValidateFightSetup,
} from '../../../src/dev/fightSetup.js';
import { FightUrl } from './playFight.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from './studioEnv.js';

const NO_SETUPS = [];
const NO_PROBLEMS = [];
let knownSetups = NO_SETUPS;

function deckLinesOf(deck)
{
    return (deck?.[setupConfig.deckCardsField] || NO_SETUPS).map((card) => (
        {
            card,
            count: 1,
        }
    ));
}

/** The setup as the game takes it: the Studio deck's cards dealt, the save-only parts gone. */
export function SetupForGame(setup, decks)
{
    const copy = structuredClone(setup);
    const side = copy[setupConfig.deckSection];
    delete copy[setupConfig.encounterSection];
    if (!side?.[setupConfig.deckIdField])
    {
        return copy;
    }
    const deck = decks.find((candidate) => candidate.id === side[setupConfig.deckIdField]);
    if (deck && !side[setupConfig.deckLinesField]?.length)
    {
        side[setupConfig.deckLinesField] = deckLinesOf(deck);
    }
    delete side[setupConfig.deckIdField];
    return copy;
}

/** The game address that opens `baseUrl` in this fight setup. */
export function SetupAddress(baseUrl, setup, decks)
{
    const params = { [FightSetupParamName()]: JSON.stringify(SetupForGame(setup, decks)) };
    return FightUrl(baseUrl, studioConfig.empty, {
        ...fightConfig,
        params,
    });
}

/** The plain-words problems that stop a setup from running. */
export function SetupProblems(setup)
{
    return setup
        ? ValidateFightSetup(setup)
        : NO_PROBLEMS;
}

/** Replaces the setups the chooser lists, as the saved file and its unsaved edits hold them. */
export function SetKnownSetups(setups)
{
    knownSetups = Array.isArray(setups)
        ? setups
        : NO_SETUPS;
}

/** The setups the chooser lists now. */
export function KnownSetups()
{
    return knownSetups;
}

/** The id of the chosen setup, or the default value for the default fight. */
export function ChosenSetupId()
{
    return ReadStoredJson(setupConfig.storageName, setupConfig.defaultValue);
}

/** Remembers the chosen setup. */
export function ChooseSetup(id)
{
    WriteStoredJson(setupConfig.storageName, id);
    globalThis.document?.dispatchEvent(new CustomEvent(setupConfig.chosenEvent));
}

/** The chosen setup, or null when the default fight is chosen or the setup is gone. */
export function ChosenSetup()
{
    const id = ChosenSetupId();
    return knownSetups.find((setup) => setup[setupConfig.idField] === id) ?? null;
}

/** Loads the frame with the game address; a reload stamp keeps the browser from reusing it. */
export function LoadPlayFrame(address)
{
    const frame = document.getElementById(setupConfig.frameId);
    if (!frame)
    {
        return;
    }
    const debugAddress = WithDebugFlag(address);
    const joiner = debugAddress.includes(setupConfig.queryJoin)
        ? setupConfig.ampersand
        : setupConfig.queryJoin;
    frame.src = `${debugAddress}${joiner}${setupConfig.reloadParam}=${Date.now()}`;
}

/** The frame's own page, which a fight address is built on. */
export function PlayFrameBase()
{
    const frame = document.getElementById(setupConfig.frameId);
    return frame?.dataset[setupConfig.frameSrcField] || frame?.getAttribute(studioConfig.srcAttribute) || '';
}
