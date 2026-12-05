// What the Fight setups section's buttons do: play the setup in the Playtest pane, or save it as a
// real game encounter. Registered once with the Game rules editor's section actions.
import hosted from './workspace/config/hosted.json' with { type: 'json' };
import setupConfig from './playSetup.json' with { type: 'json' };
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

const PROBLEM_JOIN = ' ';
const TEXT_ROOT = 'fightSetups';
const NO_ENTRIES = [];

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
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
    ChooseSetup(setup[setupConfig.idKey]);
    LoadPlayFrame(SetupAddress(PlayFrameBase(), setup, state.customDecks || NO_ENTRIES));
}

function playFightSetup(context)
{
    const setup = setupOf(context);
    const problems = SetupProblems(setup);
    if (problems.length > 0)
    {
        const text = words('play.refused', { problems: problems.join(PROBLEM_JOIN) });
        context.setStatus(text, true);
        return;
    }
    PlayFightSetup(setup);
    context.setStatus(words('play.playing', { name: setup[setupConfig.nameKey] }));
}

async function saveAsEncounter(context)
{
    const setup = setupOf(context);
    const file = setup[setupConfig.encounterSection]?.file;
    const problems = SetupProblems(setup);
    if (problems.length > 0)
    {
        const text = words('encounter.refused', { problems: problems.join(PROBLEM_JOIN) });
        context.setStatus(text, true);
        return;
    }
    if (!file)
    {
        context.setStatus(words('encounter.noFile'), true);
        return;
    }
    await context.store.Load(file);
    const encounters = context.store.Root(file);
    if (!Array.isArray(encounters))
    {
        context.setStatus(words('encounter.notList', { file }), true);
        return;
    }
    const id = setup[setupConfig.idKey];
    const encounter = EncounterOfSetup(setup, id);
    const at = encounters.findIndex((candidate) => candidate.id === id);
    if (at >= 0)
    {
        encounters[at] = encounter;
    }
    else
    {
        encounters.push(encounter);
    }
    context.store.MarkChanged(file);
    context.setStatus(words(at >= 0
        ? 'encounter.replaced'
        : 'encounter.added', { id, file }));
}

/** Registers the section buttons' handlers. */
export function RegisterFightSetupActions()
{
    RegisterSectionAction('playFightSetup', playFightSetup);
    RegisterSectionAction('saveFightSetupAsEncounter', saveAsEncounter);
    RegisterSectionAction('openFightSetupInCode', (context) => OpenFightSetupInCode(context));
}
