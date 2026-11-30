// The update modal's state machine and the words it shows; no DOM. desktopUpdateModal.js draws it.
import uiConfig from './desktopUi.json' with { type: 'json' };
import { StudioText } from './studioText.js';

const config = uiConfig.update;
const FIRST = 0;
const PERCENT_SCALE = 100;
const ZERO_TOTAL = 0;

export const Phase = Object.freeze(
    {
        idle: 'idle',
        checking: 'checking',
        current: 'current',
        offer: 'offer',
        progress: 'progress',
        ready: 'ready',
        error: 'error',
    },
);
export const Kind = Object.freeze(
    {
        snapshot: 'snapshot',
        installer: 'installer',
        reload: 'reload',
    },
);
export const EventType = Object.freeze(
    {
        check: 'check',
        checked: 'checked',
        start: 'start',
        progress: 'progress',
        done: 'done',
        fail: 'fail',
    },
);
export const Action = Object.freeze(
    {
        update: 'update',
        download: 'download',
        run: 'run',
        restart: 'restart',
        later: 'later',
        cancel: 'cancel',
        close: 'close',
        reload: 'reload',
    },
);
const CheckStatus = Object.freeze(
    {
        current: 'current',
        available: 'available',
        shellRequired: 'shell-required',
        reloadAvailable: 'reload-available',
    },
);
const StageStatus = Object.freeze(
    {
        done: 'done',
        active: 'active',
        pending: 'pending',
    },
);

/** A fresh state before any check. */
export function InitialUpdateState()
{
    return {
        phase: Phase.idle,
        kind: Kind.snapshot,
        stage: '',
        receivedBytes: 0,
        totalBytes: 0,
        message: '',
        latest: null,
        version: '',
        kept: [],
    };
}

function flowOf(kind)
{
    return config.flows[kind];
}

// The bridge answers { latest: { version } }; a bare version string or field is read too.
function latestFrom(result)
{
    const latest = result?.latest;
    if (latest && typeof latest === 'object')
    {
        return latest;
    }
    const version = typeof latest === 'string'
        ? latest
        : result?.version ?? result?.latestVersion;
    return version
        ? { version }
        : null;
}

function checkedState(state, result)
{
    const latest = latestFrom(result);
    if (result?.status === CheckStatus.current)
    {
        return { ...state, phase: Phase.current, latest };
    }
    if (result?.status === CheckStatus.available)
    {
        return { ...state, phase: Phase.offer, kind: Kind.snapshot, latest };
    }
    if (result?.status === CheckStatus.reloadAvailable)
    {
        return { ...state, phase: Phase.offer, kind: Kind.reload, latest };
    }
    if (result?.status === CheckStatus.shellRequired)
    {
        return { ...state, phase: Phase.offer, kind: Kind.installer, latest };
    }
    return { ...state, phase: Phase.error, message: result?.message ?? '' };
}

function startState(state, kind)
{
    return {
        ...state,
        phase: Phase.progress,
        kind,
        stage: flowOf(kind)[FIRST].id,
        receivedBytes: 0,
        totalBytes: 0,
    };
}

function progressState(state, event)
{
    if (state.phase !== Phase.progress)
    {
        return state;
    }
    const sameStage = event.stage === state.stage;
    return {
        ...state,
        stage: event.stage,
        receivedBytes: event.receivedBytes ?? (sameStage ? state.receivedBytes : 0),
        totalBytes: event.totalBytes ?? (sameStage ? state.totalBytes : 0),
    };
}

/** The next state after one event; an event that does not fit the phase changes nothing. */
export function ReduceUpdate(state, event)
{
    const reducers = {
        [EventType.check]: () => ({ ...InitialUpdateState(), phase: Phase.checking }),
        [EventType.checked]: () => checkedState(state, event.result),
        [EventType.start]: () => startState(state, event.kind),
        [EventType.progress]: () => progressState(state, event),
        [EventType.done]: () => ({
            ...state,
            phase: Phase.ready,
            version: event.version ?? state.latest?.version ?? '',
            kept: event.kept ?? [],
        }),
        [EventType.fail]: () => ({ ...state, phase: Phase.error, message: event.message ?? '' }),
    };
    const reduce = reducers[event.type];
    return reduce
        ? reduce()
        : state;
}

function stageFraction(state)
{
    if (state.totalBytes <= ZERO_TOTAL)
    {
        return 0;
    }
    return Math.min(1, state.receivedBytes / state.totalBytes);
}

/** The whole update's percent: finished stages' weights plus the current stage's share. */
export function OverallPercent(state)
{
    if (state.phase === Phase.ready)
    {
        return config.maxPercent;
    }
    if (state.phase !== Phase.progress)
    {
        return 0;
    }
    let percent = 0;
    for (const stage of flowOf(state.kind))
    {
        if (stage.id === state.stage)
        {
            percent += stage.weight * stageFraction(state);
            break;
        }
        percent += stage.weight;
    }
    return Math.min(config.maxPercent, Math.floor(percent));
}

/** One row per stage of this kind of update, marked done, active or pending. */
export function StageRows(state)
{
    const flow = flowOf(state.kind);
    const activeIndex = flow.findIndex((stage) => stage.id === state.stage);
    return flow.map((stage, index) =>
    {
        const isDone = state.phase === Phase.ready || index < activeIndex;
        let status = StageStatus.pending;
        if (isDone)
        {
            status = StageStatus.done;
        }
        else if (index === activeIndex)
        {
            status = StageStatus.active;
        }
        return {
            id: stage.id,
            label: StudioText(`desktopUpdate.stages.${stage.id}`),
            status,
        };
    });
}

function megabytes(bytes)
{
    return (bytes / config.bytesPerMegabyte).toFixed(config.megabyteDecimals);
}

/** "12.3 of 40.0 MB (30%)" while downloading; empty in the other stages. */
export function DownloadDetail(state)
{
    if (state.stage !== config.flows[state.kind][FIRST].id)
    {
        return '';
    }
    if (state.totalBytes <= ZERO_TOTAL)
    {
        return StudioText(
            'desktopUpdate.detail.withoutTotal',
            { received: megabytes(state.receivedBytes) },
        );
    }
    const percent = Math.floor(stageFraction(state) * PERCENT_SCALE);
    return StudioText(
        'desktopUpdate.detail.withTotal',
        {
            received: megabytes(state.receivedBytes),
            total: megabytes(state.totalBytes),
            percent,
        },
    );
}

export function InstalledLine(info)
{
    const channel = info?.installedChannel || info?.channel || '';
    const key = channel
        ? 'desktopUpdate.installed'
        : 'desktopUpdate.installedNoChannel';
    return StudioText(key, { version: info?.version ?? '', channel });
}

function keptText(kept)
{
    if (!kept.length)
    {
        return '';
    }
    return kept.length === 1
        ? StudioText('desktopUpdate.ready.keptOne')
        : StudioText('desktopUpdate.ready.kept', { count: kept.length });
}

/** The modal's heading, its message lines and its buttons for a state. */
export function UpdateView(state, info)
{
    const channel = info?.channel ?? '';
    const version = state.latest?.version ?? state.version;
    const views = {
        [Phase.checking]: () => ({
            heading: StudioText('desktopUpdate.heading'),
            lines: [InstalledLine(info), StudioText('desktopUpdate.checking')],
            actions: [Action.cancel],
        }),
        [Phase.current]: () => ({
            heading: StudioText('desktopUpdate.heading'),
            lines: [InstalledLine(info), StudioText('desktopUpdate.current')],
            actions: [Action.close],
        }),
        [Phase.offer]: () => offerView(state, info, channel, version),
        [Phase.progress]: () => ({
            heading: StudioText('desktopUpdate.heading'),
            lines: [DownloadDetail(state)].filter(Boolean),
            actions: [],
        }),
        [Phase.ready]: () => readyView(state, version),
        [Phase.error]: () => ({
            heading: StudioText('desktopUpdate.failed.heading'),
            lines: [state.message],
            actions: [Action.close],
        }),
    };
    const build = views[state.phase];
    return build
        ? build()
        : { heading: '', lines: [], actions: [] };
}

const OFFERS = Object.freeze(
    {
        [Kind.snapshot]: { key: 'desktopUpdate.available', action: Action.update },
        [Kind.installer]: { key: 'desktopUpdate.installerNeeded', action: Action.download },
        [Kind.reload]: { key: 'desktopUpdate.reloadAvailable', action: Action.reload },
    },
);

function offerView(state, info, channel, version)
{
    const offer = OFFERS[state.kind];
    return {
        heading: StudioText('desktopUpdate.heading'),
        lines: [InstalledLine(info), StudioText(offer.key, { version, channel })],
        actions: [Action.cancel, offer.action],
    };
}

function readyView(state, version)
{
    const isInstaller = state.kind === Kind.installer;
    const heading = isInstaller
        ? StudioText('desktopUpdate.installerReady.heading')
        : StudioText('desktopUpdate.ready.heading');
    const text = isInstaller
        ? StudioText('desktopUpdate.installerReady.text')
        : StudioText('desktopUpdate.ready.text', { version });
    return {
        heading,
        lines: [text, keptText(state.kept)].filter(Boolean),
        actions: [
            Action.later,
            isInstaller
                ? Action.run
                : Action.restart,
        ],
    };
}

export function ActionLabel(action)
{
    return StudioText(`desktopUpdate.actions.${action}`);
}
