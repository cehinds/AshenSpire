import controls from './sandboxControls.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { deckCatalogOptions } from '../deckCatalog.js';
import { ShowPlayMode } from './playView.js';
import { state } from './studioState.js';
import { ClearSandboxDeck, StartSandboxCombat } from './sandbox.js';
import { LoadScenarios, SaveScenario, ScenarioProblem } from './playScenarioModel.js';

const config = controls.scenario;
const TEXT_PREFIX = 'sandboxTab.scenario.';
const CHANGE_EVENT = 'change';
const CLICK_EVENT = 'click';
let rows = [];
let bound = false;

function field(key)
{
    return document.getElementById(config.ids[key]);
}

function report(key, tokens)
{
    field('result').textContent = StudioText(TEXT_PREFIX + key, tokens);
}

function option(id, label)
{
    const node = document.createElement('option');
    node.value = id;
    node.textContent = label;
    return node;
}

function decks()
{
    return deckCatalogOptions(state).filter(row => row.cardCount > 0 && row.kind !== 'all');
}

function refreshDecks()
{
    const selected = field('deck').value;
    field('deck').replaceChildren(option('', StudioText(TEXT_PREFIX + 'selectedCard')),
        ...decks().map(row => option(row.id, row.label)));
    if (selected && !decks().some(row => row.id === selected))
    {
        field('deck').append(option(selected, selected));
    }
    field('deck').value = selected;
}

function refreshPicker(selected = '')
{
    field('picker').replaceChildren(option('', StudioText(TEXT_PREFIX + 'fresh')),
        ...rows.map(row => option(row.id, row.name)));
    field('picker').value = selected;
}

function read()
{
    const seed = field('seed').value;
    return {
        id: field('picker').value || config.samplePrefix + crypto.randomUUID(),
        name: field('name').value.trim(),
        classId: field('classId').value,
        enemyId: field('enemyId').value,
        deckId: field('deck').value,
        seed: seed.trim() ? Number(seed) : NaN,
    };
}

function available()
{
    return {
        classes: config.classes,
        enemies: [...field('enemyId').options].map(row => row.value),
        decks: decks().map(row => row.id),
    };
}

function choose()
{
    refreshDecks();
    const row = rows.find(value => value.id === field('picker').value);
    if (!row)
    {
        field('name').value = '';
        return;
    }
    if (row.deckId && !decks().some(deck => deck.id === row.deckId))
    {
        field('deck').append(option(row.deckId, row.deckId));
    }
    for (const key of ['name', 'classId', 'enemyId', 'deck', 'seed'])
    {
        field(key).value = key === 'deck' ? row.deckId : row[key];
    }
    if (ScenarioProblem(row, available()))
    {
        report('unavailable');
    }
}

function save()
{
    const row = read();
    const problem = row.name ? ScenarioProblem(row, available()) : 'needName';
    if (problem)
    {
        report(problem);
        return;
    }
    try
    {
        rows = SaveScenario(localStorage, rows, row);
        refreshPicker(row.id);
        report('saved');
    }
    catch
    {
        report('unsaved');
    }
}

function launch()
{
    const row = read();
    const problem = ScenarioProblem(row, available());
    if (problem)
    {
        report(problem);
        return;
    }
    ClearSandboxDeck();
    StartSandboxCombat({ deckId: row.deckId, seed: row.seed });
    report('started', row);
}

export function OpenPlayScenarios(action)
{
    ShowPlayMode(true);
    refreshDecks();
    if (action === 'launch')
    {
        launch();
        return;
    }
    field('fields').hidden = action !== 'configure';
    field(action === 'configure' ? 'name' : 'picker').focus();
}

export function BindPlayScenarios()
{
    if (bound || !field('picker'))
    {
        return;
    }
    bound = true;
    try
    {
        rows = LoadScenarios(localStorage);
    }
    catch
    {
        rows = [];
        report('unsaved');
    }
    refreshPicker();
    refreshDecks();
    field('seed').value = state.sandbox.seed ?? 0;
    field('picker').addEventListener(CHANGE_EVENT, choose);
    field('configure').addEventListener(CLICK_EVENT, () => OpenPlayScenarios('configure'));
    field('launch').addEventListener(CLICK_EVENT, launch);
    field('save').addEventListener(CLICK_EVENT, save);
}
