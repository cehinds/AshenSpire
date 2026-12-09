// Debug > Labels…: a pane (floating, docked or tabbed like any other) with a searchable tree of
// every registered label, a checkbox per layer, All, None and Only, counts that follow the
// registry as objects come and go, and drag or right-click to move a label under another parent.
import debug from '../../config/debug.json' with { type: 'json' };
import { StudioText } from '../../../../studioText.js';
import { El } from '../../kit/el.js';
import {
    FloatPane,
} from '../../panels/panelsActions.js';
import { PlacedPanel } from '../../panels/panelsQueries.js';
import { GetPanels } from '../../panels/panelsStore.js';
import hosted from '../../config/hosted.json' with { type: 'json' };
import { RevealPane } from '../../hosted/revealPane.js';
import {
    CurrentTree,
    DrawnKeys,
} from '../labelModel.js';
import {
    LabelRegistry,
    LabelStore,
} from './labelRuntime.js';
import { NewTopGroup } from './labelsMenu.js';
import {
    RenderLabelTree,
    TopLevelDrop,
} from './labelsTreeView.js';
import { EveryChoice } from './labelTree.js';
import { DomTag } from '../../../kit/dom.js';

const { labelsModal } = debug;
const { classes } = labelsModal;
const TEXT_ROOT = 'workspaceDebug.labels.modal';
const NO_PARENT = null;
const BUTTON_TYPE = 'button';

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function toolButton(label, run)
{
    const button = El(DomTag.Button, classes.tool, label);
    button.type = BUTTON_TYPE;
    button.addEventListener(labelsModal.click, run);
    return button;
}

function searchBox(view)
{
    const search = El(DomTag.Input, classes.search);
    search.type = labelsModal.searchType;
    search.placeholder = words('search');
    view.search = search;
    search.addEventListener(labelsModal.input, () =>
    {
        view.query = search.value;
        view.refresh();
    });
    return search;
}

function buildBar(view)
{
    const bar = El(DomTag.Div, classes.bar);
    view.undo = toolButton(words('undo'), () => LabelStore.Undo());
    view.redo = toolButton(words('redo'), () => LabelStore.Redo());
    bar.append(
        searchBox(view),
        toolButton(words('all'), () => LabelStore.SetChoice(EveryChoice(CurrentTree(), true))),
        toolButton(words('none'), () => LabelStore.SetChoice(EveryChoice(CurrentTree(), false))),
        view.undo,
        view.redo,
        toolButton(words('newGroup'), () => NewTopGroup(view)),
    );
    return bar;
}

function countsText()
{
    const tree = CurrentTree();
    return words('counts', {
        total: tree.entries.filter((entry) => !entry.isGroup).length,
        layers: (tree.children.get(NO_PARENT) ?? []).length,
        drawn: DrawnKeys().size,
    });
}

function refreshView(view)
{
    RenderLabelTree(view, DrawnKeys());
    view.counts.textContent = countsText();
    view.undo.disabled = !LabelStore.CanUndo();
    view.redo.disabled = !LabelStore.CanRedo();
}

function stopWhenGone(view, stops)
{
    const stop = () =>
    {
        if (view.root.isConnected)
        {
            return;
        }
        stops.forEach((end) => end());
    };
    stops.push(LabelRegistry.OnChange(stop), LabelStore.Subscribe(stop));
}

/** Fills the Labels pane's body; its views stop listening once the body is gone. */
export function DrawLabelsBody(body)
{
    const view = {
        query: '',
        expanded: new Set(),
        dragKey: null,
        root: body,
    };
    const stops = [];
    body.labelsStop?.();
    body.labelsStop = () => stops.forEach((end) => end());
    body.replaceChildren();
    body.classList.add(classes.box);
    view.counts = El(DomTag.Div, classes.counts);
    view.list = El(DomTag.Div, classes.tree);
    view.refresh = () => refreshView(view);
    body.append(
        El(DomTag.Div, classes.intro, words('intro')),
        buildBar(view),
        view.counts,
        TopLevelDrop(view),
        view.list,
    );
    refreshView(view);
    stops.push(LabelRegistry.OnChange(view.refresh), LabelStore.Subscribe(view.refresh));
    stopWhenGone(view, stops);
}

/** Opens the Labels pane: floating at first, or shown where it sits. */
export function ShowLabelsPane()
{
    if (PlacedPanel(GetPanels(), hosted.labels.pane))
    {
        RevealPane(hosted.labels.pane);
        return;
    }
    FloatPane(hosted.labels.pane);
}
