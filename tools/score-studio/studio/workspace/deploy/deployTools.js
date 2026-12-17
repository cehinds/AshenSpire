// The Deploy & Lists pane's tool rows: search and Filter (the mockup's renderGTools) and the deploy
// split button in the pane's header (renderHTools), with its Reset, Promote and merge menu.
import deployConfig from '../config/deploy.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { CurrentDeploy } from '../../deployManifestStore.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { BindFilter, FilterChanges } from '../kit/filterPopover.js';
import { BindMenu } from '../kit/menu.js';
import { DeployActions } from './deployActions.js';
import {
    CountKinds,
    DeployButtonText,
    DeployButtonTip,
    DeployFilterVocabulary,
    SyncFilterClasses,
} from './deployRowsModel.js';
import {
    AllDeployLists,
    DeployFilterClassNames,
    DeployStrategies,
    IsDeployUnavailable,
} from './deployStudioSource.js';
import { DeployPaneState, RequestDeployRedraw } from './deployState.js';

const { classes, ids, textKeys, glyphs } = deployConfig;
const NONE = 0;

function text(key)
{
    return StudioText(textKeys[key]);
}

function filterVocabulary()
{
    const classNames = DeployFilterClassNames();
    SyncFilterClasses(DeployPaneState().filter, classNames);
    return DeployFilterVocabulary(classNames);
}

function buildSearch()
{
    const search = El(DomTag.Input, classes.control);
    search.placeholder = text('searchPlaceholder');
    search.value = DeployPaneState().query;
    search.setAttribute(DomAttr.ariaLabel, text('searchLabel'));
    search.style.flex = deployConfig.searchFlex;
    search.addEventListener(DomEvent.Input, () =>
    {
        DeployPaneState().query = search.value;
        RequestDeployRedraw();
    });
    return search;
}

function buildFilterButton()
{
    const button = El(DomTag.Button, classes.control);
    button.id = ids.filterButton;
    const count = El(DomTag.Span, classes.count);
    count.id = ids.filterCount;
    count.hidden = true;
    button.append(
        `${text('filterLabel')} `,
        count,
        El(DomTag.Span, classes.caret, text('filterCaret')),
    );
    BindFilter(
        button,
        DeployPaneState().filter,
        () => CountKinds(AllDeployLists()),
        RequestDeployRedraw,
        {
            deployedToggle: true,
            get vocabulary()
            {
                return filterVocabulary();
            },
        },
    );
    return button;
}

/** Search and Filter, into the tools row. */
export function RenderDeployTools(host)
{
    host.append(buildSearch(), buildFilterButton());
}

/** Shows how many of the filter's three groups differ from their defaults. */
export function SyncFilterCount()
{
    const badge = document.getElementById(ids.filterCount);
    if (!badge)
    {
        return;
    }
    const changes = FilterChanges(DeployPaneState().filter, filterVocabulary());
    badge.hidden = changes === NONE;
    badge.textContent = changes;
}

function deployMenuEntries()
{
    const current = CurrentDeploy().mergeStrategy;
    return [
        {
            icon: glyphs.reset,
            label: text('reset'),
            run: DeployActions.reset,
        },
        {
            icon: glyphs.promote,
            label: text('promote'),
            run: DeployActions.promote,
        },
        '-',
        { head: text('mergeHead') },
        ...DeployStrategies().map(strategy => ({
            icon: strategy.value === current
                ? glyphs.selected
                : glyphs.none,
            label: strategy.label,
            run: () => DeployActions.setStrategy(strategy.value),
        })),
    ];
}

function buildSplitButton()
{
    const split = El(DomTag.Span, classes.split);
    const play = El(DomTag.Button, classes.primary);
    play.id = ids.deployPlay;
    play.addEventListener(DomEvent.Click, () => DeployActions.deployAndPlay());
    const caret = El(DomTag.Button, classes.primary, text('caret'));
    caret.id = ids.deployCaret;
    caret.setAttribute(DomAttr.ariaLabel, text('caretLabel'));
    BindMenu(caret, deployMenuEntries);
    split.append(play, caret);
    syncHeadButtons(play, caret);
    return split;
}

// The count on the button; both parts are off while the local server is not there.
function syncHeadButtons(play, caret)
{
    const unavailable = IsDeployUnavailable();
    play.textContent = DeployButtonText(CurrentDeploy().lists.length);
    play.title = unavailable
        ? text('unavailable')
        : DeployButtonTip(CurrentDeploy().lists.length);
    play.disabled = unavailable;
    caret.disabled = unavailable;
    caret.title = unavailable
        ? text('unavailable')
        : '';
}

/** The pane header's tools: a spacer and the deploy split button. */
export function RenderDeployHead(host)
{
    host.append(El(DomTag.Span, classes.grow), buildSplitButton());
}

/** Brings the drawn header button up to date with the deploy and the server. */
export function SyncDeployHead()
{
    const play = document.getElementById(ids.deployPlay);
    const caret = document.getElementById(ids.deployCaret);
    if (play && caret)
    {
        syncHeadButtons(play, caret);
    }
}
