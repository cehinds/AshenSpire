// Score Studio's entry point: index.html loads it, and studio/boot.js does the work.
// The other imports are the names the browser tests' hooks read in this module.
import './studio/workspace/instances/storage.js';
import { BootStudio } from './studio/boot.js';
import {
    state,
    StudioUi,
} from './studio/studioState.js';
import {
    Clone,
    registries,
} from './studio/studioCore.js';
import {
    SnapshotState,
    UpdateUndoButtons,
} from './studio/history.js';
import { SyncAllViews } from './studio/views.js';
import { RenderInspector } from './studio/inspector.js';
import { CardMenuActions } from './studio/cardJsonDialog.js';
import { AUTO_TEXT_KEY } from './studio/cardEdit.js';
import { CardDefToFace } from './studio/cardModel.js';
import { WithRebalancePreviewRegistry } from './studio/rebalancePreview.js';
import { WriteStoredJson } from './studio/studioEnv.js';
import {
    CombatPower,
    RankOf,
    ScoreCard,
} from '../../src/model/combatPower.js';

BootStudio();
