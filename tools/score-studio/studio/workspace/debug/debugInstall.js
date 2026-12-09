// Starts the Debug tools: the log level filter always, the overlay (labels, outlines, unwired
// highlights) where the environment shows the Debug menu.
import debug from '../config/debug.json' with { type: 'json' };
import hosted from '../config/hosted.json' with { type: 'json' };
import { KitFrame } from '../kit/kitHost.js';
import {
    GetFlyout,
    GetPanels,
    Subscribe as OnPanelsChange,
} from '../panels/panelsStore.js';
import { InstallDebugOutput } from './debugOutput.js';
import { DebugMenuVisible } from './debugMenu.js';
import {
    IsToggleOn,
    OnToggleChange,
} from './debugState.js';
import { InstallLabelParentsSave } from './labels/labelParentsSave.js';
import { SetPicker } from './labels/labelPicker.js';
import {
    LabelRegistry,
    LabelStore,
} from './labels/labelRuntime.js';
import { PaneShown } from './labels/labelsPaneShown.js';
import { CreateScanGate } from './labels/labelScanGate.js';
import {
    StartLabelScanner,
    StopLabelScanner,
} from './labels/labelScanner.js';
import {
    OverlayNode,
    RefreshOverlay,
} from './labelLayer.js';
import { DomEvent } from '../../kit/dom.js';

const {
    labelUsers,
    overlay } = debug;
const PICK_TOGGLE = 'pickLabel';
let queued = false;

function queueRefresh()
{
    if (queued)
    {
        return;
    }
    queued = true;
    requestAnimationFrame(() =>
    {
        queued = false;
        RefreshOverlay();
    });
}

function labelsWanted()
{
    return labelUsers.toggles.some(IsToggleOn) || PaneShown(GetPanels(), hosted.labels.pane, GetFlyout());
}

function createScannerGate()
{
    return CreateScanGate({
        wanted: labelsWanted,
        start: () => StartLabelScanner(KitFrame()),
        stop: StopLabelScanner,
    });
}

function syncPicker(id)
{
    if (id === PICK_TOGGLE)
    {
        SetPicker(IsToggleOn(PICK_TOGGLE));
    }
}

function watchLayout(frame)
{
    const watcher = new MutationObserver((records) =>
    {
        const outside = records.some((record) => !OverlayNode()?.contains(record.target));
        if (outside)
        {
            queueRefresh();
        }
    });
    watcher.observe(frame, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: overlay.watchedAttributes,
    });
    window.addEventListener(overlay.events.resize, queueRefresh);
    frame.addEventListener(DomEvent.Scroll, queueRefresh, true);
}

/** Installs the Debug tools; call once the frame exists. */
export function InstallDebug()
{
    InstallDebugOutput();
    if (!DebugMenuVisible())
    {
        return;
    }
    const scannerGate = createScannerGate();
    OnToggleChange(scannerGate.Sync);
    OnPanelsChange(scannerGate.Sync);
    scannerGate.Sync();
    InstallLabelParentsSave();
    watchLayout(KitFrame());
    OnToggleChange(queueRefresh);
    OnToggleChange(syncPicker);
    SetPicker(IsToggleOn(PICK_TOGGLE));
    LabelRegistry.OnChange(queueRefresh);
    LabelStore.Subscribe(queueRefresh);
    queueRefresh();
}
