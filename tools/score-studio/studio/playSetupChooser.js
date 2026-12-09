// The Playtest toolbar's fight chooser: the default fight, or one of the saved Fight setups.
import setupConfig from './playSetup.json' with { type: 'json' };
import studioConfig from './fightSetupStudio.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import {
    DomEvent,
    DomTag,
} from './kit/dom.js';
import { RefreshKnownSetups } from './fightSetupStore.js';
import { WireFightSetupImportExport } from './fightSetupImportExport.js';
import { OpenGameRules } from './gameRulesHost.js';
import {
    ChooseSetup,
    ChosenSetupId,
    KnownSetups,
} from './playSetup.js';

const { words: wordKeys, textRoot } = studioConfig;
const NO_SETUPS = [];

function option(value, label)
{
    const element = document.createElement(DomTag.Option);
    element.value = value;
    element.textContent = label;
    return element;
}

function drawOptions(select)
{
    const chosen = ChosenSetupId();
    const setups = KnownSetups() || NO_SETUPS;
    const rows = [
        option(setupConfig.defaultValue, StudioText(`${textRoot}.${wordKeys.chooserDefault}`)),
        ...setups.map((setup) => option(
            setup[setupConfig.idField],
            setup[setupConfig.nameField] || setup[setupConfig.idField],
        )),
    ];
    select.replaceChildren(...rows);
    const isListed = setups.some((setup) => setup[setupConfig.idField] === chosen);
    select.value = isListed
        ? chosen
        : setupConfig.defaultValue;
}

/** Loads the saved setups, opening the Game rules editor that holds them, and redraws. */
export async function RefreshPlaySetups()
{
    await OpenGameRules();
    await RefreshKnownSetups();
    const select = document.getElementById(setupConfig.selectId);
    if (select)
    {
        drawOptions(select);
    }
}

/** Wires the chooser: it refreshes when opened and remembers the pick. */
export function WirePlaySetup()
{
    WireFightSetupImportExport();
    const select = document.getElementById(setupConfig.selectId);
    if (!select)
    {
        return;
    }
    drawOptions(select);
    select.addEventListener(DomEvent.Focus, () =>
    {
        drawOptions(select);
        RefreshPlaySetups();
    });
    select.addEventListener(DomEvent.Change, () => ChooseSetup(select.value));
    document.addEventListener(setupConfig.chosenEvent, () => drawOptions(select));
}
