// What the Fight setups section's buttons do: play the setup in the Playtest pane, or save it as a
// real game encounter. Registered once with the Game rules editor's section actions.
import hosted from './workspace/config/hosted.json' with { type: 'json' };
import setupConfig from './playSetup.json' with { type: 'json' };
import studioConfig from './fightSetupStudio.json' with { type: 'json' };
import { EncounterOfSetup } from '../../../src/dev/fightSetup.js';
import { RegisterSectionAction } from '../contentEditor/sectionActions.js';
import { StudioText } from '../studioText.js';
import { OpenFightSetupInCode } from './fightSetupCode.js';
import {
    ChooseSetup,
    LoadPlayFrame,
    PlayFrameBase,
    SetupAddress,
    SetupProblems,
} from './playSetup.js';
import { state } from './studioState.js';
import { RevealPane } from './workspace/hosted/revealPane.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';

const { words: wordKeys, handlers, problemJoin, textRoot } = studioConfig;
const NO_ENTRIES = [];
const NOT_FOUND = -1;

function words(key, tokens)
{
    return StudioText(`${textRoot}.${key}`, tokens);
}

function problemWords(key, problems)
{
    return words(key, { problems: problems.join(problemJoin) });
}

function setupOf(context)
{
    return context.entry.Read();
}

/** Opens the Playtest pane and loads this setup into the game frame. */
export function PlayFightSetup(setup)
{
    if (IsWorkspaceOn())
    {
        RevealPane(hosted.play.pane);
    }
    ChooseSetup(setup[setupConfig.idField]);
    LoadPlayFrame(SetupAddress(PlayFrameBase(), setup, state.customDecks || NO_ENTRIES));
}

function playFightSetup(context)
{
    const setup = setupOf(context);
    const problems = SetupProblems(setup);
    if (problems.length)
    {
        context.setStatus(problemWords(wordKeys.playRefused, problems), true);
        return;
    }
    PlayFightSetup(setup);
    context.setStatus(words(wordKeys.playing, { name: setup[setupConfig.nameField] }));
}

function problemOf(setup, file)
{
    const problems = SetupProblems(setup);
    if (problems.length)
    {
        return problemWords(wordKeys.encounterRefused, problems);
    }
    return file
        ? null
        : words(wordKeys.noFile);
}

function putEncounter(encounters, encounter)
{
    const at = encounters.findIndex((candidate) => candidate.id === encounter.id);
    if (at === NOT_FOUND)
    {
        encounters.push(encounter);
        return wordKeys.added;
    }
    encounters[at] = encounter;
    return wordKeys.replaced;
}

async function saveAsEncounter(context)
{
    const setup = setupOf(context);
    const file = setup[setupConfig.encounterSection]?.file;
    const problem = problemOf(setup, file);
    if (problem)
    {
        context.setStatus(problem, true);
        return;
    }
    await context.store.Load(file);
    const encounters = context.store.Root(file);
    if (!Array.isArray(encounters))
    {
        context.setStatus(words(wordKeys.notList, { file }), true);
        return;
    }
    const id = setup[setupConfig.idField];
    const wordKey = putEncounter(encounters, EncounterOfSetup(setup, id));
    context.store.MarkChanged(file);
    context.setStatus(words(wordKey, { id, file }));
}

/** Registers the section buttons' handlers. */
export function RegisterFightSetupActions()
{
    RegisterSectionAction(handlers.play, playFightSetup);
    RegisterSectionAction(handlers.encounter, saveAsEncounter);
    RegisterSectionAction(handlers.code, (context) => OpenFightSetupInCode(context));
}
