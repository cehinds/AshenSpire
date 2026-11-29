// The scoring toolbar and More menu controls from scoringControls.json: auto-save, the repo path,
// Revert, Export, Download, Import and the Weights toolbar. Wire() binds each one in order.
import controlTable from './scoringControls.json' with { type: 'json' };
import { state } from './studioState.js';
import { WriteDraftNow } from './draft.js';
import {
    ApplyPendingWeights,
    DiscardPendingWeights,
} from './weightStaging.js';
import {
    DiscardSummaryHtml,
    DownloadScoringJson,
    ExportPath,
    ImportScoringFile,
    LoadFromRepo,
    OpenExportDialog,
    OpenSavedConfig,
    RevertToRepo,
    SaveStudioConfig,
    WriteScoringToGame,
} from './scoringPersistence.js';
import {
    AcceptNewRanks,
    OpenAcceptRanksDialog,
} from './scoringRanks.js';

// Handlers the scoring functions take as they are get the event, as they always have.
const ControlActions = Object.freeze({
    autosave: event =>
    {
        state.autosave = event.target.checked;
        WriteDraftNow();
    },
    loadPath: () => LoadFromRepo(document.getElementById(controlTable.repoPathInputId).value),
    openRevert: () =>
    {
        document.getElementById(controlTable.revertSummaryId).innerHTML = DiscardSummaryHtml();
        document.getElementById(controlTable.revertDialogId).showModal();
    },
    revert: RevertToRepo,
    openExport: OpenExportDialog,
    export: () => WriteScoringToGame(ExportPath()),
    download: DownloadScoringJson,
    import: ImportScoringFile,
    applyWeights: ApplyPendingWeights,
    discardWeights: DiscardPendingWeights,
    saveConfig: SaveStudioConfig,
    openSavedConfig: OpenSavedConfig,
    openAcceptRanks: OpenAcceptRanksDialog,
    acceptRanks: AcceptNewRanks,
});

/** Binds every control in scoringControls.json, in its order. */
export function Wire()
{
    for (const binding of controlTable.bindings)
    {
        const control = document.getElementById(binding.id);
        control.addEventListener(binding.event, ControlActions[binding.action]);
    }
}
