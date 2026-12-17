import playConfig from './playView.json' with { type: 'json' };
import draftConfig from './draft.json' with { type: 'json' };
import { DraftScope } from './draftScope.js';
import { BindControls } from './kit/controlBinder.js';
import fitConfig from './playFit.json' with { type: 'json' };
import { FightAddress, StartsInFightOnReload, WirePlayFight } from './playFightView.js';
import { WithDebugFlag } from './playDebug/playDebugFlag.js';
import { SetPlayPreset, WirePlayFit } from './playFitView.js';

export const PLAY_VIEW_ID = playConfig.viewId;
export const PLAY_HOST_ID = playConfig.hostId;

function frameElement()
{
    return document.getElementById(playConfig.frameId);
}

function hostElement()
{
    return document.getElementById(playConfig.hostId);
}

function setViewportMode(isMobile)
{
    const frame = frameElement();
    const desktop = document.getElementById(playConfig.desktopId);
    const mobile = document.getElementById(playConfig.mobileId);
    frame?.classList.toggle(playConfig.mobileClass, isMobile);
    desktop?.classList.toggle(playConfig.activeClass, !isMobile);
    mobile?.classList.toggle(playConfig.activeClass, isMobile);
    SetPlayPreset(
        isMobile
            ? fitConfig.mobilePreset
            : fitConfig.defaultPreset,
    );
}

function withQueryValue(baseUrl, name, value)
{
    const joiner = baseUrl.includes(playConfig.queryJoin)
        ? playConfig.ampersand
        : playConfig.queryJoin;
    return [
        baseUrl,
        joiner,
        name,
        playConfig.querySeparator,
        encodeURIComponent(value),
    ].join('');
}

let extraQuery = () => ({});

/** Sets what else is put on the game's address: a function answering { name: value }. */
export function SetPlayExtraQuery(provider)
{
    extraQuery = provider;
}

function withExtraQuery(baseUrl)
{
    return Object.entries(extraQuery()).reduce(
        (url, [name, value]) => withQueryValue(url, name, value),
        baseUrl,
    );
}

function cacheBustedUrl(baseUrl)
{
    return withQueryValue(baseUrl, playConfig.reloadParam, String(Date.now()));
}

function playFrameBaseSrc(frame)
{
    const pagePath = globalThis.location?.pathname;
    if (playConfig.publishedSrc && pagePath && DraftScope(pagePath, draftConfig.entryPath))
    {
        return playConfig.publishedSrc;
    }
    return frame.dataset[playConfig.dataSrcField] || frame.src;
}

let deferInitialLoad = false;

/** Runs work without triggering EnsurePlayViewLoaded, when a reload immediately follows. */
export function WithoutInitialPlayLoad(run)
{
    deferInitialLoad = true;
    try
    {
        return run();
    }
    finally
    {
        deferInitialLoad = false;
    }
}

export function EnsurePlayViewLoaded()
{
    if (deferInitialLoad)
    {
        return;
    }
    const frame = frameElement();
    if (!frame || frame.hasAttribute(playConfig.srcAttribute))
    {
        return;
    }
    const targetSrc = playFrameBaseSrc(frame);
    if (targetSrc)
    {
        frame.src = withExtraQuery(WithDebugFlag(targetSrc));
    }
}

export function MountPlayInTab()
{
    const tabPanel = document.getElementById(playConfig.tabPanelId);
    const host = hostElement();
    if (
        tabPanel && host && host.parentNode !== tabPanel
        && !host.hasAttribute(playConfig.persistentAttribute)
    )
    {
        tabPanel.append(host);
    }
    EnsurePlayViewLoaded();
}

// Loaded when first needed: the chooser pulls in the whole Game rules editor.
async function chooser()
{
    return import('./playSetupChooser.js');
}

function reloadFrame(opensInFight)
{
    const frame = frameElement();
    if (!frame)
    {
        return;
    }
    const baseSrc = playFrameBaseSrc(frame);
    if (!baseSrc)
    {
        return;
    }
    const address = opensInFight
        ? FightAddress(baseSrc)
        : baseSrc;
    frame.src = cacheBustedUrl(withExtraQuery(WithDebugFlag(address)));
}

let reloadGuard = null;

/** Sets what is asked before the game reloads: it resolves true to go on, false to stay. */
export function SetPlayReloadGuard(guard)
{
    reloadGuard = guard;
}

// True at once when nothing needs asking, so a plain reload still starts in the same step.
function reloadVerdict(options)
{
    return options?.skipGuard || !reloadGuard
        ? true
        : reloadGuard();
}

/** Reloads the game, in a fight when the toolbar's Start in a fight on reload is on. */
export async function ReloadPlayView(options)
{
    const verdict = reloadVerdict(options);
    if (verdict !== true && !(await verdict))
    {
        return;
    }
    const opensInFight = StartsInFightOnReload();
    if (opensInFight)
    {
        await (await chooser()).RefreshPlaySetups();
    }
    reloadFrame(opensInFight);
}

/** Reloads the game straight into the chosen fight, else a fight with the deployed deck. */
export async function StartPlayFight(options)
{
    const verdict = reloadVerdict(options);
    if (verdict !== true && !(await verdict))
    {
        return;
    }
    await (await chooser()).RefreshPlaySetups();
    reloadFrame(true);
}

const PlayActions = Object.freeze({
    reload: ReloadPlayView,
    setViewportMode: (event, isMobile) =>
    {
        setViewportMode(isMobile);
    },
});

/** The fit and fight controls, then playView.json's bindings. */
export function Wire()
{
    WirePlayFit();
    chooser().then((loaded) => loaded.WirePlaySetup());
    WirePlayFight(StartPlayFight);
    BindControls(
        playConfig.bindings,
        PlayActions,
        { ids: playConfig },
    );
}
