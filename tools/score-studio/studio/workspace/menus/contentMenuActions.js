// Actions for the Content menu and File > New: browse any content kind in the Gallery, create a
// new loadout, open a pane directly, or jump straight to a specific Game rules section.
import config from './contentMenuActions.json' with { type: 'json' };
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { ShowGameRulesSection } from '../../gameRulesHost.js';
import { NewFromSection } from '../../newFromSection.js';
import { RevealDeployPaneWindow } from '../deploy/deployReveal.js';
import { DeployPaneState, RedrawDeployNow } from '../deploy/deployState.js';
import { NewActions } from '../gallery/galleryActions.js';
import {
    GalleryFilterState,
    NotifyGalleryFilter,
    SetGrouped,
} from '../gallery/galleryFilterState.js';
import { RevealPane } from '../hosted/revealPane.js';
import { RevealRulesPane } from './rulesPaneReveal.js';
import { ShowInspectedRecord } from '../inspector/inspectorState.js';
import { NodeFoldKey, TitleOf } from '../panels/panelsContext.js';
import { AddToWell } from '../panels/panelsModelWell.js';
import { PlacedPanel } from '../panels/panelsQueries.js';
import { RenderPanelsNow } from '../panels/panelsSchedule.js';
import { GetPanels, MutatePanels, SetFolded } from '../panels/panelsStore.js';

const {
    panes,
    loadoutKind,
    firstSlot,
    sectionPrefix,
    sectionSelector,
    idToken,
    scroll } = config;

function ensureGalleryOpen()
{
    if (!PlacedPanel(GetPanels(), panes.gallery))
    {
        MutatePanels((panels) => AddToWell(panels, panes.gallery, undefined, firstSlot));
        return;
    }
    RevealPane(panes.gallery);
}

function revealKindSection(kind)
{
    const id = `${sectionPrefix}${kind}`;
    RevealPane(id);
    ensureGalleryOpen();
    const title = TitleOf(GetPanels(), id);
    SetFolded(NodeFoldKey(id), false);
    SetFolded(`${render.foldKeys.gridPrefix}${title}`, false);
    const filterState = GalleryFilterState();
    if (!filterState.grouped)
    {
        SetGrouped(true);
    }
    if (!filterState.filter.shown.has(kind))
    {
        filterState.filter.shown.add(kind);
        NotifyGalleryFilter();
    }
    RenderPanelsNow();
    requestAnimationFrame(() =>
    {
        const selector = sectionSelector.replaceAll(idToken, id);
        document.querySelector(selector)?.scrollIntoView(scroll);
    });
}

function createLoadoutAndReveal()
{
    const created = NewActions.newLoadout();
    RevealDeployPaneWindow();
    if (created?.id)
    {
        DeployPaneState().openIds.add(created.id);
        RedrawDeployNow();
        ShowInspectedRecord(loadoutKind, created.id);
    }
}

function revealOrDeployPane(paneId)
{
    if (paneId === panes.deploy)
    {
        RevealDeployPaneWindow();
        return;
    }
    SetFolded(NodeFoldKey(paneId), false);
    RevealPane(paneId);
}

function openRulesSection(sectionId)
{
    RevealRulesPane();
    Promise.resolve(ShowGameRulesSection(sectionId)).catch(() => undefined);
}

/** Menu actions for Content browsing, loadout creation, pane reveal, and Game rules jumps. */
export const ContentMenuActions = Object.freeze({
    bellwornImpact: (entry) => ({
        label: entry.label,
        run: async () => (await import('./bellworn.js')).OpenImpact(entry),
    }),
    browseKind: (entry) => ({
        label: StudioText(entry.labelKey),
        run: () => revealKindSection(entry.arg),
    }),
    newLoadout: (entry) => ({
        label: StudioText(entry.labelKey),
        run: createLoadoutAndReveal,
    }),
    newFromSection: (entry) => ({
        label: StudioText(entry.labelKey),
        run: () => NewFromSection(entry.arg),
    }),
    openPane: (entry) => ({
        label: StudioText(entry.labelKey),
        run: () => revealOrDeployPane(entry.arg),
    }),
    rulesSection: (entry) => ({
        label: StudioText(entry.labelKey),
        run: () => openRulesSection(entry.arg),
    }),
});
