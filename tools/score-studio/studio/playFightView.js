// The Start in a fight button and the remembered Start in a fight on reload choice.
import fightConfig from './playFight.json' with { type: 'json' };
import pricingConfig from './chargedCosts.json' with { type: 'json' };
import { CurrentDeploy } from './deployManifestStore.js';
import { state } from './studioState.js';
import {
    ChosenSetup,
    SetupAddress,
} from './playSetup.js';
import { ActiveSandboxFightSetup } from './playDebug/playSandboxScenarioModel.js';
import { BindControls } from './kit/controlBinder.js';
import {
    DeployedFightClass,
    FightUrl,
} from './playFight.js';

const referenceClassId = pricingConfig.referenceFight.defaultClassId;

function readChoice()
{
    try
    {
        return localStorage.getItem(fightConfig.storageName) === fightConfig.onValue;
    }
    catch
    {
        return false;
    }
}

function writeChoice(isOn)
{
    try
    {
        if (isOn)
        {
            localStorage.setItem(fightConfig.storageName, fightConfig.onValue);
            return;
        }
        localStorage.removeItem(fightConfig.storageName);
    }
    catch
    {
        // The choice is only a convenience; without storage it lasts until the page closes.
    }
}

/** True when a reload should open in a fight. */
export function StartsInFightOnReload()
{
    return readChoice();
}

/** The address that opens `baseUrl`'s game in the chosen fight setup, else sandbox, else deployed. */
export function FightAddress(baseUrl)
{
    const setup = ChosenSetup() ?? ActiveSandboxFightSetup();
    if (setup)
    {
        return SetupAddress(baseUrl, setup, state.customDecks || []);
    }
    const classId = DeployedFightClass(
        CurrentDeploy().lists,
        state.customDecks || [],
        referenceClassId,
    );
    return FightUrl(baseUrl, classId);
}

/** Wires the toggle to the remembered choice and the button to `startFight`. */
export function WirePlayFight(startFight)
{
    const toggle = document.getElementById(fightConfig.toggleId);
    if (toggle)
    {
        toggle.checked = readChoice();
    }
    const actions = {
        rememberChoice: event => writeChoice(event.currentTarget.checked),
        startFight,
    };
    BindControls(
        fightConfig.bindings,
        actions,
        { ids: fightConfig },
    );
}
