import config from './instance.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { PanelSession } from './storage.js';
import { RestoreSnapshot, SnapshotState, UndoLast, RedoLast } from '../../history.js';
import { StudioUi, state } from '../../studioState.js';
import { PendingWeightCount } from '../../weightStaging.js';
import { EntriesSourceRows } from '../gallery/galleryFilterState.js';
import { EditEntry } from '../gallery/galleryActions.js';
import { SetCurrentView } from '../inspector/inspectorState.js';
import { GalleryGroupId } from '../panels/panelsModelWell.js';
import { DockAsDocument, SelectWellTab } from '../panels/panelsWellActions.js';
import { PlacedPanel } from '../panels/panelsQueries.js';
import { GetPanels } from '../panels/panelsStore.js';
import { RevealPane } from '../hosted/revealPane.js';
import { NodeFoldKey } from '../panels/panelsContext.js';
import { SetFolded } from '../panels/panelsStore.js';
import { Ids, KindOfSection } from '../panels/panelsShared.js';

const { words } = config;
let focused;
let active;

function mark()
{
    const current = document.querySelector(config.overlay);
    const candidate = focused
        ? panelElement(active)
        : null;
    if (candidate !== current)
    {
        current?.removeAttribute(config.marker);
        candidate?.setAttribute(config.marker, '');
    }
}

function panelElement(id)
{
    if (id === Ids.galleryTab)
    {
        return document.querySelector(config.gallery);
    }
    const mounted = inspector.views.list.some(row => row.pane === id && row.mount);
    const key = mounted
        ? inspector.ids.properties
        : id;
    return [...document.querySelectorAll(config.node)].find(node => node.dataset.node === key);
}

function choose(id)
{
    active = id;
    const view = inspector.views.list.find(row => row.pane === id && row.mount);
    if (id === Ids.galleryTab || KindOfSection(id))
    {
        SelectWellTab(GalleryGroupId(GetPanels()), Ids.galleryTab);
    }
    else
    {
        const pane = view
            ? inspector.ids.properties
            : id;
        SetFolded(NodeFoldKey(pane), false);
        if (!PlacedPanel(GetPanels(), pane))
        {
            DockAsDocument(pane);
        }
        RevealPane(pane);
    }
    SetCurrentView(view?.id ?? inspector.views.default);
    mark();
}

function read()
{
    const data = JSON.parse(SnapshotState());
    for (const key of config.ignore)
    {
        delete data[key];
    }
    return data;
}

function mount()
{
    const {
        snapshot,
        selected,
        scoring,
    } = PanelSession;
    RestoreSnapshot(JSON.stringify(snapshot));
    const baseline = read();
    if (scoring)
    {
        RestoreSnapshot(JSON.stringify({ ...baseline, scoring }));
    }
    state.undoStack.length = state.redoStack.length = 0;
    if (selected)
    {
        const entry = EntriesSourceRows().find(row =>
            row.kind === selected.kind && row.id === selected.id
        );
        if (!entry)
        {
            throw new Error(words.unknown);
        }
        EditEntry(entry);
    }
    return baseline;
}

function editing()
{
    return Boolean(document.querySelector(config.selectors.dialog));
}

/**
 * Connect the fully mounted native pane to its private document.
 * @returns {void} The host owns this frame until the tab closes.
 */
export function ConnectPanel()
{
    const baseline = mount();
    const project = StudioUi.projectSession?.Id;
    focused = true;
    choose(PanelSession.pane);
    const observer = new MutationObserver(mark);
    observer.observe(document.body, { childList: true, subtree: true });
    PanelSession.ready({
        baseline,
        read,
        choose,
        editing,
        pending: () => PendingWeightCount() > 0,
        changedProject: () => StudioUi.projectSession?.Id !== project,
        undo: UndoLast,
        redo: RedoLast,
        focus(value)
        {
            focused = value;
            mark();
        },
        dispose: () => observer.disconnect(),
    });
}
