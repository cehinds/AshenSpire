import playConfig from './playView.json' with { type: 'json' };
import controls from './sandboxControls.json' with { type: 'json' };
import { downloadJsonFile } from '../studioToolsModal.js';
import { StudioText } from '../studioText.js';
import { deckCatalogOptions } from '../deckCatalog.js';
import { ShowPlayMode } from './playView.js';
import { state } from './studioState.js';
import { ClearSandboxDeck, StartSandboxCombat } from './sandbox.js';
import { SaveDraft } from './draft.js';
import { PushHistory } from './history.js';
import { Toast } from './toast.js';
import { SyncSearchableChoice } from './kit/searchableChoice.js';
import { LoadScenarios, UpsertScenario, ScenarioProblem, ScenarioFile, ParseScenarioFile } from './playScenarioModel.js';

const config = controls.scenario;
const TEXT_PREFIX = 'sandboxTab.scenario.';
const CHANGE_EVENT = 'change';
const CLICK_EVENT = 'click';
let bound = false;

function field(key)
{
    return document.getElementById(config.ids[key]);
}

function report(key, tokens)
{
    const message = StudioText(TEXT_PREFIX + key, tokens);
    field('result').textContent = message;
    Toast(message, config.successKeys.includes(key) ? config.success : config.error);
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
    SyncSearchableChoice(field('deck'));
}

function refreshPicker(selected = '')
{
    field('picker').replaceChildren(option('', StudioText(TEXT_PREFIX + 'fresh')),
        ...state.scenarios.map(row => option(row.id, row.name)));
    field('picker').value = selected;
    SyncSearchableChoice(field('picker'));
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
    const row = state.scenarios.find(value => value.id === field('picker').value);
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
        SyncSearchableChoice(field(key));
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
    PushHistory();
    state.scenarios = UpsertScenario(state.scenarios, row);
    SaveDraft({ autoName: false });
    refreshPicker(row.id);
    report('saved');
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
    StartSandboxCombat({ deckId: row.deckId, seed: row.seed, classId: row.classId });
    report('started', row);
}

export function OpenPlayScenarios(action)
{
    ShowPlayMode(true);
    refreshDecks();
    refreshPicker(field('picker').value);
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
    document.addEventListener(playConfig.scenario.refreshEvent, () =>
    {
        refreshPicker(field('picker').value);
        refreshDecks();
    });
    mountTransferControls();
    field('save').title = config.savedTooltip;
    refreshPicker();
    refreshDecks();
    field('seed').value = state.sandbox.seed ?? 0;
    field('picker').addEventListener(CHANGE_EVENT, choose);
    field('configure').addEventListener(CLICK_EVENT, () => OpenPlayScenarios('configure'));
    field('launch').addEventListener(CLICK_EVENT, launch);
    field('save').addEventListener(CLICK_EVENT, save);
}

function adoptScenarios(imported)
{
    PushHistory();
    for (const row of imported)
    {
        state.scenarios = UpsertScenario(state.scenarios, row);
    }
    SaveDraft({ autoName: false });
    refreshPicker();
    report('imported');
}

function mountTransferControls()
{
    const transfer = config.transfer;
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = transfer.accept;
    file.hidden = true;
    file.addEventListener(CHANGE_EVENT, async () =>
    {
        try
        {
            if (file.files?.[0])
            {
                adoptScenarios(ParseScenarioFile(await file.files[0].text()));
            }
        }
        catch
        {
            report('invalidFile');
        }
        file.value = '';
    });
    const parent = field('configure').parentElement;
    parent.append(file);
    const actions = [
        [transfer.importLabel, () => file.click()],
        [transfer.exportLabel, () =>
        {
            downloadJsonFile(transfer.filename, ScenarioFile(state.scenarios));
            report('exported');
        }],
        [transfer.legacyLabel, () =>
        {
            try
            {
                const rows = LoadScenarios(localStorage);
                adoptScenarios(ParseScenarioFile(JSON.stringify(ScenarioFile(rows))));
            }
            catch
            {
                report('invalidFile');
            }
        }],
    ];
    for (const [label, run] of actions)
    {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = field('configure').className;
        button.textContent = label;
        button.addEventListener(CLICK_EVENT, run);
        parent.append(button);
    }
}
