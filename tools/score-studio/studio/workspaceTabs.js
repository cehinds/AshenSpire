// The workspace tabs: Cards, Items, Weights, Art, Effects, Sandbox and Game content, the gallery
// content-type selectors and the embedded Effects timing editor. Wire() adds their listeners.
import { state, StudioUi } from './studioState.js';
import { SaveWorkingContext } from './cardGallery.js';
import {
    RememberGalleryScroll,
    RestoreGalleryScroll,
} from './galleryView.js';
import { RenderArtTab } from './artTab.js';
import { RenderWeights } from './weightsPanel.js';
import { StartSandboxCombat } from './sandbox.js';
import { OpenGameRules } from './gameRulesHost.js';
import { MountPlayInTab, PLAY_VIEW_ID } from './playView.js';
import {
    GalleryKind,
    Galleries,
} from '../workingContext.js';
import { DomEvent } from './kit/dom.js';
import { DomSelectors, FillConfigTemplate } from './kit/studioConfig.js';

const TAB_SELECTOR = '.studio-tab';
const ACTIVE_TAB_SELECTOR = '.studio-tab.is-active';
const PANEL_SELECTOR = '.studio-main > .studio-panel';
const CONTENT_TYPE_SELECTOR = '.gallery-content-type';
const ACTIVE_CLASS = 'is-active';
const PANEL_ID_PREFIX = 'tab-';
const GALLERY_TYPE_ID_PREFIX = 'gallery-type-';
const EFFECTS_FRAME_ID = 'effects-timing-frame';
const SRC_ATTRIBUTE = 'src';
const ARIA_SELECTED = 'aria-selected';
const HIDDEN_VISIBILITY = 'hidden';
const EDITOR_PANEL = 'editor';
const Tab = Object.freeze({
    weights: 'weights',
    art: 'art',
    sandbox: 'sandbox',
    content: 'content',
    effects: 'effects',
});
const PaneView = Object.freeze({
    design: 'design',
    weights: 'weights',
    rules: 'rules',
});

// Weights, Art and Game content each open as a view of the customization pane.
const PANE_VIEW_OF_TAB = Object.freeze({
    [Tab.art]: PaneView.design,
    [Tab.weights]: PaneView.weights,
    [Tab.content]: PaneView.rules,
});

function tabButton(tab)
{
    return document.querySelector(FillConfigTemplate(DomSelectors.workspaceTab, { tab }));
}

function effectsFrame()
{
    return document.getElementById(EFFECTS_FRAME_ID);
}

// Keep one embedded editor so unsaved values survive changing workspaces.
function pauseEffects()
{
    effectsFrame().contentWindow?.recipientRuntimePreview?.pause();
}

// Weights and Art are views of the customization pane beside the active gallery.
function showPaneView(tab)
{
    tabButton(StudioUi.activeGallery).click();
    StudioUi.cardEditorDockUi?.setView?.(PANE_VIEW_OF_TAB[tab]);
    // Import and saved-settings flows land here; on narrow screens the pane must be shown too.
    StudioUi.cardEditorDockUi?.setPanel?.(EDITOR_PANEL);
    if (tab === Tab.art)
    {
        RenderArtTab();
    }
    else if (tab === Tab.content)
    {
        OpenGameRules();
    }
    else
    {
        RenderWeights();
    }
}

function markActiveTab(button, tab)
{
    document.querySelectorAll(TAB_SELECTOR).forEach(other =>
    {
        other.classList.toggle(ACTIVE_CLASS, other === button);
        other.setAttribute(ARIA_SELECTED, String(other === button));
    });
    document.querySelectorAll(PANEL_SELECTOR).forEach(panel =>
    {
        panel.classList.toggle(ACTIVE_CLASS, panel.id === `${PANEL_ID_PREFIX}${tab}`);
    });
}

function showGalleryTab(tab, previousTab)
{
    StudioUi.activeGallery = tab;
    for (const selector of document.querySelectorAll(CONTENT_TYPE_SELECTOR))
    {
        selector.value = tab;
    }
    state.artTarget = tab;
    StudioUi.cardEditorDockUi?.setContext?.(tab);
    RenderArtTab();
    StudioUi.deckListPanelUi?.refresh();
    StudioUi.deckWorkspaceUi?.refresh();
    StudioUi.galleryToolbarUi?.refresh();
    StudioUi.cardSaveButtonUi?.refresh();
    if (previousTab !== tab)
    {
        RestoreGalleryScroll(tab);
    }
    SaveWorkingContext();
}

function showEffectsOrPause(tab)
{
    const frame = effectsFrame();
    if (tab !== Tab.effects)
    {
        pauseEffects();
        return;
    }
    if (!frame.hasAttribute(SRC_ATTRIBUTE))
    {
        frame.src = frame.dataset.src;
    }
}

function openTab(button)
{
    const tab = button.dataset.tab;
    if (PANE_VIEW_OF_TAB[tab])
    {
        showPaneView(tab);
        return;
    }
    const previousTab = document.querySelector(ACTIVE_TAB_SELECTOR)?.dataset.tab;
    if (Galleries.includes(previousTab) && previousTab !== tab)
    {
        RememberGalleryScroll(previousTab);
    }
    markActiveTab(button, tab);
    if (tab === GalleryKind.Cards || tab === GalleryKind.Items)
    {
        showGalleryTab(tab, previousTab);
    }
    if (tab === Tab.sandbox && !state.sandbox.combat)
    {
        StartSandboxCombat();
    }
    if (tab === PLAY_VIEW_ID)
    {
        MountPlayInTab();
    }
    if (tab === Tab.art)
    {
        RenderArtTab();
    }
    showEffectsOrPause(tab);
}

function showSelectedContentType(selector)
{
    const context = selector.value;
    tabButton(context)?.click();
    document.getElementById(`${GALLERY_TYPE_ID_PREFIX}${context}`)?.focus({ preventScroll: true });
}

/** Pauses Effects timing when hidden, then wires every tab and content-type selector. */
export function Wire()
{
    window.addEventListener(DomEvent.PageHide, pauseEffects);
    document.addEventListener(DomEvent.VisibilityChange, () =>
    {
        if (document.visibilityState === HIDDEN_VISIBILITY)
        {
            pauseEffects();
        }
    });
    document.querySelectorAll(TAB_SELECTOR).forEach(button =>
    {
        button.addEventListener(DomEvent.Click, () => openTab(button));
    });
    document.querySelectorAll(CONTENT_TYPE_SELECTOR).forEach(selector =>
    {
        selector.addEventListener(DomEvent.Change, () => showSelectedContentType(selector));
    });
}
