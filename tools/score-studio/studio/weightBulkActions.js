// What each Weights menu item does: bulk value changes (staged until Apply), Export and Import,
// the categories, and the scoring layer switches.
import menuConfig from './weightBulkMenu.json' with { type: 'json' };
import { state } from './studioState.js';
import { Toast } from './toast.js';
import { BuildWeightGroups } from './weightRows.js';
import { ApplyWeightEdit, ShownScoring } from './weightStaging.js';
import { CurrentShownWeightEntries, RenderWeights } from './weightsPanel.js';
import {
    AllWeightsFilter,
    CategoryName,
    ShownWeightEntries,
} from './weightCategoryCards.js';
import {
    AssignCategory,
    CategoryLabel,
    CountInCategory,
    CreateCategory,
    DeleteCategory,
    MergeWeightSettings,
    RenameCategory,
    SetDefaults,
} from './weightSettings.js';
import { CurrentWeightSettings, StoreWeightSettings } from './weightSettingsState.js';
import {
    ApplyImportedWeights,
    IsWeightsImport,
    ResetToDefault,
    SetToZero,
    ShownValues,
    WeightsExport,
    WeightsExportFileName,
    ZeroSkippedCount,
} from './weightBulk.js';
import { PromptWeightChoice } from './weightPrompt.js';
import { ConfirmDeckChange } from '../deckConfirm.js';
import { downloadJsonFile } from '../studioToolsModal.js';
import { StudioText } from '../studioText.js';

const text = menuConfig.text;
const ResetAsk = Object.freeze({
    headingKey: text.resetHeadingKey,
    noteKey: text.resetNoteKey,
    confirmKey: text.resetConfirmKey,
});
const SetDefaultAsk = Object.freeze({
    headingKey: text.setDefaultHeadingKey,
    noteKey: text.setDefaultNoteKey,
    confirmKey: text.setDefaultConfirmKey,
});
const ZeroAsk = Object.freeze({
    headingKey: text.zeroHeadingKey,
    noteKey: text.zeroNoteKey,
    confirmKey: text.zeroConfirmKey,
});
const MoveAsk = Object.freeze({
    headingKey: text.moveHeadingKey,
    noteKey: text.moveNoteKey,
    confirmKey: text.moveConfirmKey,
});
const NewAsk = Object.freeze({
    headingKey: text.newHeadingKey,
    noteKey: text.newNoteKey,
    confirmKey: text.newConfirmKey,
});
const RenameAsk = Object.freeze({
    headingKey: text.renameHeadingKey,
    noteKey: text.renameNoteKey,
    confirmKey: text.renameConfirmKey,
});
const DeleteAsk = Object.freeze({
    headingKey: text.deleteHeadingKey,
    noteKey: text.deleteNoteKey,
    confirmKey: text.deleteConfirmKey,
});

function askTexts(ask, tokens)
{
    return {
        heading: StudioText(ask.headingKey, tokens),
        note: StudioText(ask.noteKey, tokens),
        confirmText: StudioText(ask.confirmKey),
        cancelText: StudioText(text.cancelKey),
    };
}

function confirmAsk(ask, tokens)
{
    return ConfirmDeckChange(document, askTexts(ask, tokens));
}

function keysOf(entries)
{
    return entries.map((entry) => entry.key);
}

function filterValue()
{
    return document.getElementById(menuConfig.filterId).value;
}

// Rows rebuilt from the config being edited, so their setters write into the staged copy.
function stagedEntries(keys)
{
    const all = ShownWeightEntries(
        BuildWeightGroups(),
        '',
        AllWeightsFilter,
    );
    if (!keys)
    {
        return all;
    }
    const wanted = new Set(keys);
    return all.filter((entry) => wanted.has(entry.key));
}

// Runs operate on the rows with these keys (every row for null) as one staged edit.
function stageOnRows(keys, operate)
{
    let result = null;
    ApplyWeightEdit(() =>
    {
        result = operate(stagedEntries(keys));
    });
    RenderWeights({ shifts: false });
    return result;
}

function storeAndShow(
    settings,
    doneKey,
    tokens,
)
{
    StoreWeightSettings(settings);
    RenderWeights({ shifts: false });
    Toast(StudioText(doneKey, tokens));
}

async function resetShown()
{
    const entries = CurrentShownWeightEntries();
    if (!await confirmAsk(ResetAsk, { count: entries.length }))
    {
        return;
    }
    const settings = CurrentWeightSettings();
    const count = stageOnRows(keysOf(entries), (rows) => ResetToDefault(rows, settings));
    Toast(StudioText(text.resetDoneKey, { count }));
}

async function setShownAsDefault()
{
    const entries = CurrentShownWeightEntries();
    const tokens = { count: entries.length };
    if (!await confirmAsk(SetDefaultAsk, tokens))
    {
        return;
    }
    const settings = SetDefaults(CurrentWeightSettings(), ShownValues(entries));
    storeAndShow(
        settings,
        text.setDefaultDoneKey,
        tokens,
    );
}

async function zeroShown()
{
    const entries = CurrentShownWeightEntries();
    const skipped = ZeroSkippedCount(entries);
    const tokens = {
        count: entries.length - skipped,
        skipped,
    };
    if (!await confirmAsk(ZeroAsk, tokens))
    {
        return;
    }
    const counts = stageOnRows(keysOf(entries), (rows) => SetToZero(rows));
    Toast(StudioText(text.zeroDoneKey, {
        count: counts.changed,
        skipped: counts.skipped,
    }));
}

function exportShown()
{
    const entries = CurrentShownWeightEntries();
    downloadJsonFile(WeightsExportFileName, WeightsExport(entries, CurrentWeightSettings()));
    Toast(StudioText(text.exportDoneKey, { count: entries.length }));
}

function chooseImportFile()
{
    document.getElementById(menuConfig.importInputId).click();
}

async function readJsonFile(file)
{
    try
    {
        return JSON.parse(await file.text());
    }
    catch
    {
        return null;
    }
}

function moveAskOptions(settings)
{
    return {
        options: settings.categories,
        selected: filterValue(),
        selectLabel: StudioText(text.categoryLabelKey),
        nameLabel: StudioText(text.newNameLabelKey),
    };
}

// The move's target: a new category when a name was typed, else the chosen one.
function moveTarget(settings, answer)
{
    if (answer.name)
    {
        return CreateCategory(settings, answer.name);
    }
    return {
        settings,
        id: answer.choice,
    };
}

async function moveShown()
{
    const entries = CurrentShownWeightEntries();
    const settings = CurrentWeightSettings();
    const answer = await PromptWeightChoice(
        askTexts(MoveAsk, { count: entries.length }),
        moveAskOptions(settings),
    );
    if (!answer)
    {
        return;
    }
    const target = moveTarget(settings, answer);
    const moved = AssignCategory(
        target.settings,
        keysOf(entries),
        target.id,
    );
    storeAndShow(moved, text.moveDoneKey, {
        count: entries.length,
        category: CategoryLabel(moved, target.id),
    });
}

async function newCategory()
{
    const answer = await PromptWeightChoice(askTexts(NewAsk), {
        nameLabel: StudioText(text.nameLabelKey),
    });
    if (!answer?.name)
    {
        return;
    }
    const created = CreateCategory(CurrentWeightSettings(), answer.name);
    storeAndShow(
        created.settings,
        text.newDoneKey,
        { category: answer.name },
    );
}

async function renameCategory()
{
    const categoryId = FilteredCategoryId();
    if (!categoryId)
    {
        return;
    }
    const current = CategoryName(categoryId);
    const answer = await PromptWeightChoice(askTexts(RenameAsk, { category: current }), {
        nameLabel: StudioText(text.nameLabelKey),
        name: current,
    });
    if (!answer?.name)
    {
        return;
    }
    const renamed = RenameCategory(
        CurrentWeightSettings(),
        categoryId,
        answer.name,
    );
    storeAndShow(
        renamed,
        text.renameDoneKey,
        { category: answer.name },
    );
}

async function deleteCategory()
{
    const categoryId = FilteredCategoryId();
    if (!categoryId)
    {
        return;
    }
    const settings = CurrentWeightSettings();
    const tokens = {
        category: CategoryName(categoryId),
        count: CountInCategory(
            settings,
            stagedEntries(null),
            categoryId,
        ),
    };
    if (!await confirmAsk(DeleteAsk, tokens))
    {
        return;
    }
    storeAndShow(
        DeleteCategory(settings, categoryId),
        text.deleteDoneKey,
        tokens,
    );
}

/** Stages an exported weights file's values and merges its categories, moves and defaults. */
export async function ImportWeightsFile(event)
{
    const input = event.target;
    const file = input.files?.[0];
    if (!file)
    {
        return;
    }
    const imported = await readJsonFile(file);
    input.value = '';
    if (!IsWeightsImport(imported))
    {
        Toast(StudioText(text.importInvalidKey, { name: file.name }));
        return;
    }
    StoreWeightSettings(MergeWeightSettings(CurrentWeightSettings(), imported));
    const counts = stageOnRows(null, (rows) => ApplyImportedWeights(rows, imported.weights));
    Toast(StudioText(text.importDoneKey, counts));
}

/** The category the filter shows, or null when it shows All or Naming. */
export function FilteredCategoryId()
{
    const value = filterValue();
    const known = CurrentWeightSettings().categories.some((category) => category.id === value);
    return known
        ? value
        : null;
}

export function LayerLabel(layerId)
{
    const key = menuConfig.layerLabelPrefix + layerId;
    const label = StudioText(key);
    return label === key
        ? layerId
        : label;
}

/** The scoring layers as the Weights rows show them: { id, label, note, enabled }. */
export function ScoringLayerEntries()
{
    const layers = ShownScoring().layers ?? {};
    return Object.entries(layers)
        .filter(([id]) => !id.startsWith(menuConfig.notePrefix))
        .map(([id, layer]) => ({
            id,
            label: LayerLabel(id),
            note: layer?.[menuConfig.noteField] ?? '',
            enabled: layer?.enabled !== false,
        }));
}

/** A layer checkbox stages its layer's enabled switch like any other weight edit. */
export function ToggleScoringLayer(event, input)
{
    const layerId = input.dataset[menuConfig.layerDataset];
    const enabled = input.checked;
    ApplyWeightEdit(() =>
    {
        const layer = state.scoring.layers?.[layerId];
        if (layer)
        {
            layer.enabled = enabled;
        }
    });
    const stateKey = enabled
        ? text.layerOnKey
        : text.layerOffKey;
    Toast(StudioText(text.layerDoneKey, {
        layer: LayerLabel(layerId),
        state: StudioText(stateKey),
    }));
}

/** Each menu item's action, by the action name weightBulkMenu.json gives it. */
export const WeightBulkActions = Object.freeze({
    reset: resetShown,
    setDefault: setShownAsDefault,
    zero: zeroShown,
    export: exportShown,
    import: chooseImportFile,
    move: moveShown,
    newCategory,
    rename: renameCategory,
    delete: deleteCategory,
});
