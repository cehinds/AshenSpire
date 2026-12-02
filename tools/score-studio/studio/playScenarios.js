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
const TEXT_PREFIX = config.tokens.sandboxTabScenario;
const CHANGE_EVENT = config.tokens.change;
const CLICK_EVENT = config.tokens.click;
let bound = false;

function field(key)
{
    return document.getElementById(config.ids[key]);
}

function report(key, tokens)
{
    const message = StudioText(TEXT_PREFIX + key, tokens);
    field(config.tokens.result).textContent = message;
    Toast(message, config.successKeys.includes(key) ? config.success : config.error);
}

function option(id, label)
{
    const node = document.createElement(config.tokens.option);
    node.value = id;
    node.textContent = label;
    return node;
}

function decks()
{
    return deckCatalogOptions(state).filter(row => row.cardCount > 0 && row.kind !== config.tokens.all);
}

function refreshDecks()
{
    const selected = field(config.tokens.deck).value;
    field(config.tokens.deck).replaceChildren(option('', StudioText(TEXT_PREFIX + config.tokens.selectedCard)),
        ...decks().map(row => option(row.id, row.label)));
    if (selected && !decks().some(row => row.id === selected))
    {
        field(config.tokens.deck).append(option(selected, selected));
    }
    field(config.tokens.deck).value = selected;
    SyncSearchableChoice(field(config.tokens.deck));
}

function refreshPicker(selected = '')
{
    field(config.tokens.picker).replaceChildren(option('', StudioText(TEXT_PREFIX + config.tokens.fresh)),
        ...state.scenarios.map(row => option(row.id, row.name)));
    field(config.tokens.picker).value = selected;
    SyncSearchableChoice(field(config.tokens.picker));
}

function read()
{
    const seed = field(config.tokens.seed).value;
    return {
        id: field(config.tokens.picker).value || config.samplePrefix + crypto.randomUUID(),
        name: field(config.tokens.name).value.trim(),
        classId: field(config.tokens.classId).value,
        enemyId: field(config.tokens.enemyId).value,
        deckId: field(config.tokens.deck).value,
        seed: seed.trim() ? Number(seed) : NaN,
    };
}

function available()
{
    return {
        classes: config.classes,
        enemies: [...field(config.tokens.enemyId).options].map(row => row.value),
        decks: decks().map(row => row.id),
    };
}

function choose()
{
    refreshDecks();
    const row = state.scenarios.find(value => value.id === field(config.tokens.picker).value);
    if (!row)
    {
        field(config.tokens.name).value = '';
        return;
    }
    if (row.deckId && !decks().some(deck => deck.id === row.deckId))
    {
        field(config.tokens.deck).append(option(row.deckId, row.deckId));
    }
    for (const key of [config.tokens.name, config.tokens.classId, config.tokens.enemyId, config.tokens.deck, config.tokens.seed])
    {
        field(key).value = key === config.tokens.deck ? row.deckId : row[key];
        SyncSearchableChoice(field(key));
    }
    if (ScenarioProblem(row, available()))
    {
        report(config.tokens.unavailable);
    }
}

function save()
{
    const row = read();
    const problem = row.name ? ScenarioProblem(row, available()) : config.tokens.needName;
    if (problem)
    {
        report(problem);
        return;
    }
    PushHistory();
    state.scenarios = UpsertScenario(state.scenarios, row);
    SaveDraft({ autoName: false });
    refreshPicker(row.id);
    report(config.tokens.saved);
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
    report(config.tokens.started, row);
}

export function OpenPlayScenarios(action)
{
    ShowPlayMode(true);
    refreshDecks();
    refreshPicker(field(config.tokens.picker).value);
    if (action === config.tokens.launch)
    {
        launch();
        return;
    }
    field(config.tokens.fields).hidden = action !== config.tokens.configure;
    field(action === config.tokens.configure ? config.tokens.name : config.tokens.picker).focus();
}

export function BindPlayScenarios()
{
    if (bound || !field(config.tokens.picker))
    {
        return;
    }
    bound = true;
    document.addEventListener(playConfig.scenario.refreshEvent, () =>
    {
        refreshPicker(field(config.tokens.picker).value);
        refreshDecks();
    });
    mountTransferControls();
    field(config.tokens.save).title = config.savedTooltip;
    refreshPicker();
    refreshDecks();
    field(config.tokens.seed).value = state.sandbox.seed ?? 0;
    field(config.tokens.picker).addEventListener(CHANGE_EVENT, choose);
    field(config.tokens.configure).addEventListener(CLICK_EVENT, () => OpenPlayScenarios(config.tokens.configure));
    field(config.tokens.launch).addEventListener(CLICK_EVENT, launch);
    field(config.tokens.save).addEventListener(CLICK_EVENT, save);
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
    report(config.tokens.imported);
}

function mountTransferControls()
{
    const transfer = config.transfer;
    const file = document.createElement(config.tokens.input);
    file.type = config.tokens.file;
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
            report(config.tokens.invalidFile);
        }
        file.value = '';
    });
    const parent = field(config.tokens.configure).parentElement;
    parent.append(file);
    const actions = [
        [transfer.importLabel, () => file.click()],
        [transfer.exportLabel, () =>
        {
            downloadJsonFile(transfer.filename, ScenarioFile(state.scenarios));
            report(config.tokens.exported);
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
                report(config.tokens.invalidFile);
            }
        }],
    ];
    for (const [label, run] of actions)
    {
        const button = document.createElement(config.tokens.button);
        button.type = config.tokens.button;
        button.className = field(config.tokens.configure).className;
        button.textContent = label;
        button.addEventListener(CLICK_EVENT, run);
        parent.append(button);
    }
}
