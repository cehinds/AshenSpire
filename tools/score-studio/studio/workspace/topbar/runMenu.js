// The Run control (A6, A9, A10): Studio's chosen build target on the Run button, its caret menu
// of targets, where the game opens, and Configure Deploy Lists. The target is Studio's own
// (deployTopbar.json, kept in this browser); Pause and Step have no Studio feature behind them.
import topbarConfig from '../../deployTopbar.json' with { type: 'json' };
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DeleteLocalDeploy } from '../../deployClient.js';
import {
    ApplyDeploySummary,
    DeployStatus,
    OnDeployStatusChanged,
} from '../../deployStatus.js';
import {
    DeployText,
    Words,
} from '../../deployText.js';
import {
    NotifyError,
    NotifyInfo,
} from '../../deployNotify.js';
import {
    NotifyRunTargetChanged,
    OnRunTargetChanged,
} from '../../deployRunTarget.js';
import { RevealDeployPane } from '../../deployPaneRegistry.js';
import { DeployToFeatureBranch } from '../../git/featureDeploy.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../../studioEnv.js';
import { DomEvent } from '../../kit/dom.js';
import { PluralStudioText } from '../../kit/plural.js';
import {
    BindPauseButton,
    BindStepButton,
} from '../../playDebug/playDebugButtons.js';
import { KitFrame } from '../kit/kitHost.js';
import { GalleryGroupId, InWell } from '../panels/panelsModelWell.js';
import { DockZoneOf } from '../panels/panelsQueries.js';
import { MovePane } from '../panels/panelsActions.js';
import { DropTypes } from '../panels/panelsShared.js';
import { GetPanels } from '../panels/panelsStore.js';
import { RefreshBranches } from './branchMenu.js';
import { ShowGame } from './showGame.js';
import { BindStateMenu } from './stateMenu.js';

const { glyphs, ids, runPlaces } = topbar;
const { actions: Actions, storageKeys: StorageKey } = topbarConfig;
const TEXT_ROOT = 'workspaceTopbar.run';
const NO_LISTS = 0;

function findTarget(id)
{
    const wanted = topbarConfig.targets.find((target) => target.id === id);
    return wanted ?? topbarConfig.targets.find(
        (target) => target.id === topbarConfig.defaultTarget,
    );
}

function runWords(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function targetLabel(target)
{
    return DeployText(Words.topbar.targets[target.id].label);
}

/** The chosen run target (from Studio's own storage). */
export function ChosenRunTarget()
{
    return findTarget(ReadStoredJson(StorageKey.target, null));
}

/** The words on the Run button: the target, with the deployed list count for Local Overlay. */
export function RunLabelText()
{
    const target = ChosenRunTarget();
    const status = DeployStatus();
    const showCount = target.action === Actions.localOverlay && status.listCount > NO_LISTS;
    if (!showCount)
    {
        return runWords('label', { target: targetLabel(target) });
    }
    return PluralStudioText(`${TEXT_ROOT}.labelWithLists`, status.listCount, {
        target: targetLabel(target),
    });
}

async function restoreStock()
{
    const answer = await DeleteLocalDeploy();
    if (!answer.ok)
    {
        NotifyError(DeployText(Words.topbar.toasts.runFailed, { error: answer.error }));
        return false;
    }
    ApplyDeploySummary(answer.data.summary);
    return true;
}

/** What the Run button does for the chosen target, as Studio's own Run does. */
export async function RunChosenTarget()
{
    const target = ChosenRunTarget();
    if (target.action === Actions.openUrl)
    {
        window.open(target.url, topbarConfig.openUrlTarget, topbarConfig.openUrlFeatures);
        NotifyInfo(DeployText(Words.topbar.toasts.runUrl, { target: targetLabel(target) }));
        return;
    }
    if (target.action === Actions.featureBranch)
    {
        await DeployToFeatureBranch(RefreshBranches);
        return;
    }
    if (target.action === Actions.stock && !(await restoreStock()))
    {
        return;
    }
    ShowGame();
    NotifyInfo(DeployText(target.action === Actions.stock
        ? Words.topbar.toasts.runStock
        : Words.topbar.toasts.runLocal));
}

function chooseTarget(target)
{
    WriteStoredJson(StorageKey.target, target.id);
    NotifyRunTargetChanged();
    NotifyInfo(DeployText(Words.topbar.toasts.targetSelected, { target: targetLabel(target) }));
}

/** Where the Playtest pane sits now: a Run in place id, or null when it is not placed. */
export function GamePlaceNow(panels)
{
    const pane = runPlaces.pane;
    const dockZone = DockZoneOf(panels, pane);
    const nowIn = runPlaces.list.find((place) =>
    {
        if (place.kind === DropTypes.float)
        {
            return Boolean(panels.floats[pane]);
        }
        if (place.kind === DropTypes.well)
        {
            return InWell(panels, pane);
        }
        return dockZone === place.zone;
    });
    return nowIn?.id ?? null;
}

function placeTarget(place)
{
    if (place.kind === DropTypes.well)
    {
        return {
            type: DropTypes.well,
            group: GalleryGroupId(GetPanels()),
        };
    }
    return place.kind === DropTypes.zone
        ? {
            type: DropTypes.zone,
            zone: place.zone,
        }
        : {
            type: DropTypes.float,
            rect: { ...place.rect },
        };
}

/** Puts the Playtest pane at a Run in place (center, side or float). */
export function PlaceGame(placeId)
{
    const place = runPlaces.list.find((candidate) => candidate.id === placeId);
    if (place)
    {
        MovePane(runPlaces.pane, placeTarget(place));
    }
}

function targetItems()
{
    const unavailable = DeployStatus().unavailable;
    const chosen = ChosenRunTarget();
    return topbarConfig.targets.map((target) =>
    {
        const blocked = unavailable && target.usesLocalServer;
        return {
            icon: target.id === chosen.id
                ? glyphs.selected
                : '',
            label: targetLabel(target),
            hint: DeployText(Words.topbar.targets[target.id].hint),
            stateTip: blocked
                ? DeployText(Words.topbar.unavailableTip)
                : undefined,
            run: blocked
                ? undefined
                : () => chooseTarget(target),
        };
    });
}

function placeItems()
{
    const now = GamePlaceNow(GetPanels());
    return runPlaces.list.map((place) => ({
        icon: place.id === now
            ? glyphs.selected
            : '',
        label: runWords(`places.${place.id}.label`),
        tip: runWords(`places.${place.id}.tip`),
        run: () => PlaceGame(place.id),
    }));
}

/** The Run caret menu: build targets, where the game runs, and the deploy lists. */
export function RunMenuItems()
{
    return [
        { head: DeployText(Words.topbar.targetMenuHead) },
        ...targetItems(),
        '-',
        { head: runWords('inHead') },
        ...placeItems(),
        '-',
        {
            icon: glyphs.configure,
            label: DeployText(Words.topbar.configure),
            run: RevealDeployPane,
        },
    ];
}

/** Writes the chosen target (and list count) on the Run button. */
export function SyncRunControl()
{
    const frame = KitFrame();
    const label = frame.querySelector(`#${ids.runText}`);
    const button = frame.querySelector(`#${ids.run}`);
    label.textContent = RunLabelText();
    const blocked = DeployStatus().unavailable && ChosenRunTarget().usesLocalServer;
    button.title = blocked
        ? DeployText(Words.topbar.unavailableTip)
        : DeployText(Words.topbar.runTip);
}

/** Binds Run, its caret, Pause and Step; keeps the label in step with Studio's deploy state. */
export function InstallRunControl()
{
    const frame = KitFrame();
    frame.querySelector(`#${ids.run}`).addEventListener(DomEvent.Click, RunChosenTarget);
    BindStateMenu(frame.querySelector(`#${ids.runCaret}`), RunMenuItems);
    BindPauseButton(frame.querySelector(`#${ids.pause}`));
    BindStepButton(frame.querySelector(`#${ids.step}`));
    OnDeployStatusChanged(SyncRunControl);
    OnRunTargetChanged(SyncRunControl);
    SyncRunControl();
}
