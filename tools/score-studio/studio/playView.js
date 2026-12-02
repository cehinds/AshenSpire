import playConfig from './playView.json' with { type: 'json' };
import { SyncSearchableChoice } from './kit/searchableChoice.js';
import { DomEvent } from './kit/dom.js';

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
}

function cacheBustedUrl(baseUrl)
{
    const joiner = baseUrl.includes(playConfig.queryJoin)
        ? playConfig.ampersand
        : playConfig.queryJoin;
    return [
        baseUrl,
        joiner,
        playConfig.reloadParam,
        playConfig.querySeparator,
        String(Date.now()),
    ].join('');
}

export function EnsurePlayViewLoaded()
{
    const frame = frameElement();
    if (!frame || frame.hasAttribute(playConfig.srcAttribute))
    {
        return;
    }
    const targetSrc = frame.dataset[playConfig.dataSrcField];
    if (targetSrc)
    {
        frame.src = targetSrc;
    }
}

export function MountPlayInTab()
{
    const tabPanel = document.getElementById(playConfig.tabPanelId);
    const host = hostElement();
    if (tabPanel && host && host.parentNode !== tabPanel)
    {
        tabPanel.append(host);
    }
    EnsurePlayViewLoaded();
}

export function ReloadPlayView()
{
    const frame = frameElement();
    if (!frame)
    {
        return;
    }
    const baseSrc = frame.dataset[playConfig.dataSrcField] || frame.src;
    if (baseSrc)
    {
        frame.src = cacheBustedUrl(baseSrc);
    }
}

export function Wire()
{
    mountModeButtons();
    document.getElementById(playConfig.reloadId)?.addEventListener(
        DomEvent.Click,
        ReloadPlayView,
    );
    document.getElementById(playConfig.desktopId)?.addEventListener(
        DomEvent.Click,
        () => setViewportMode(false),
    );
    document.getElementById(playConfig.mobileId)?.addEventListener(
        DomEvent.Click,
        () => setViewportMode(true),
    );
}

/** Keeps normal runs and configured fights in the same dockable Play host. */
export function ShowPlayMode(scenario = false)
{
    const host = hostElement();
    const config = playConfig.scenario;
    let arena = document.getElementById(config.hostId);
    if (!host)
    {
        return;
    }
    if (!arena)
    {
        arena = document.createElement(config.hostTag);
        arena.id = config.hostId;
        arena.className = config.hostClass;
        const source = document.getElementById(config.sourceId);
        arena.append(...Array.from(source?.children || []));
        host.append(arena);
    }
    arena.hidden = !scenario;
    if (scenario)
    {
        host.dispatchEvent(new Event(config.refreshEvent, { bubbles: true }));
    }
    host.querySelector(config.frameStageSelector).hidden = scenario;
    const picker = document.getElementById(config.modeId);
    if (picker)
    {
        picker.value = String(scenario);
        SyncSearchableChoice(picker);
    }
    if (!scenario)
    {
        EnsurePlayViewLoaded();
    }
}

function mountModeButtons()
{
    const config = playConfig.scenario;
    const toolbar = document.getElementById(config.toolbarId);
    if (!toolbar || document.getElementById(config.modeId))
    {
        return;
    }
    const picker = document.createElement(config.pickerTag);
    picker.id = config.modeId;
    picker.setAttribute(config.labelAttribute, config.modeLabel);
    for (const [value, label] of [
        [false, config.normalLabel],
        [true, config.scenarioLabel],
    ])
    {
        const option = document.createElement(config.optionTag);
        option.value = String(value);
        option.textContent = label;
        picker.append(option);
    }
    picker.addEventListener(DomEvent.Change, () => ShowPlayMode(picker.value === String(true)));
    toolbar.append(picker);
    ShowPlayMode();
}
