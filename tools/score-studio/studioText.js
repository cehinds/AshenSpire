// Score Studio's own words, read from studioText/*.json or uiStrings.csv as studioSettings.json
// says. Keys are dot paths, area first; {tokens} fill through the game's one template filler.
import { UiFormTemplate } from '../../src/model/strings.js';
import { FillTemplate } from '../../src/model/textTemplate.js';
import { LookUpPath } from '../../src/model/valuePath.js';
import { DomAttr } from './studio/kit/dom.js';
import contextMenuText from './studioText/contextMenu.json' with { type: 'json' };
import editorDockText from './studioText/editorDock.json' with { type: 'json' };
import galleryText from './studioText/gallery.json' with { type: 'json' };
import menusText from './studioText/menus.json' with { type: 'json' };
import toolsDialogsText from './studioText/toolsDialogs.json' with { type: 'json' };
import cardsTabText from './studioText/cardsTab.json' with { type: 'json' };
import itemsTabText from './studioText/itemsTab.json' with { type: 'json' };
import weightsTabText from './studioText/weightsTab.json' with { type: 'json' };
import cardArtText from './studioText/cardArt.json' with { type: 'json' };
import artTabText from './studioText/artTab.json' with { type: 'json' };
import sandboxTabText from './studioText/sandboxTab.json' with { type: 'json' };
import dialogsText from './studioText/dialogs.json' with { type: 'json' };
import cardIconsText from './studioText/cardIcons.json' with { type: 'json' };
import cardTemplatesText from './studioText/cardTemplates.json' with { type: 'json' };
import rebalanceText from './studioText/rebalance.json' with { type: 'json' };
import desktopMenuText from './studioText/desktopMenu.json' with { type: 'json' };
import desktopUpdateText from './studioText/desktopUpdate.json' with { type: 'json' };
import advancedSettingsText from './studioText/advancedSettings.json' with { type: 'json' };
import fileMenuText from './studioText/fileMenu.json' with { type: 'json' };
import projectsText from './studioText/projects.json' with { type: 'json' };
import deployListsText from './studioText/deployLists.json' with { type: 'json' };
import gitText from './studioText/git.json' with { type: 'json' };
import historyText from './studioText/history.json' with { type: 'json' };
import statusBarText from './studioText/statusBar.json' with { type: 'json' };
import dockText from './studioText/dock.json' with { type: 'json' };
import workspaceText from './studioText/workspace.json' with { type: 'json' };
import workspaceKitText from './studioText/workspaceKit.json' with { type: 'json' };
import workspacePanelsText from './studioText/workspacePanels.json' with { type: 'json' };
import workspaceDeployText from './studioText/workspaceDeploy.json' with { type: 'json' };
import workspaceRowBText from './studioText/workspaceRowB.json' with { type: 'json' };
import workspaceStatusText from './studioText/workspaceStatus.json' with { type: 'json' };
import workspaceGalleryText from './studioText/workspaceGallery.json' with { type: 'json' };
import workspaceInspectorText from './studioText/workspaceInspector.json' with { type: 'json' };
import workspaceTopbarText from './studioText/workspaceTopbar.json' with { type: 'json' };
import workspaceHostedText from './studioText/workspaceHosted.json' with { type: 'json' };
import workspaceDebugText from './studioText/workspaceDebug.json' with { type: 'json' };
import workspaceWatchText from './studioText/workspaceWatch.json' with { type: 'json' };
import workspaceExplorerText from './studioText/workspaceExplorer.json' with { type: 'json' };
import workspaceNavText from './studioText/workspaceNav.json' with { type: 'json' };
import cardTriggersText from './studioText/cardTriggers.json' with { type: 'json' };
import fightSetupsText from './studioText/fightSetups.json' with { type: 'json' };
import characterInspectorText from './studioText/characterInspector.json' with { type: 'json' };
import spriteStudioText from './studioText/spriteStudio.json' with { type: 'json' };
import backdropStudioText from './studioText/backdropStudio.json' with { type: 'json' };
import artPacksText from './studioText/artPacks.json' with { type: 'json' };
import pathFieldText from './studioText/pathField.json' with { type: 'json' };
import featuresText from './studioText/features.json' with { type: 'json' };
import studioSettings from './studio/config/studioSettings.json' with { type: 'json' };

const STUDIO_TEXT = Object.freeze(
    {
        contextMenu: contextMenuText,
        editorDock: editorDockText,
        gallery: galleryText,
        menus: menusText,
        toolsDialogs: toolsDialogsText,
        cardsTab: cardsTabText,
        itemsTab: itemsTabText,
        weightsTab: weightsTabText,
        artTab: artTabText,
        cardArt: cardArtText,
        sandboxTab: sandboxTabText,
        dialogs: dialogsText,
        cardTemplates: cardTemplatesText,
        cardIcons: cardIconsText,
        rebalance: rebalanceText,
        desktopMenu: desktopMenuText,
        desktopUpdate: desktopUpdateText,
        advancedSettings: advancedSettingsText,
        projects: projectsText,
        fileMenu: fileMenuText,
        deployLists: deployListsText,
        statusBar: statusBarText,
        git: gitText,
        history: historyText,
        dock: dockText,
        workspace: workspaceText,
        workspaceKit: workspaceKitText,
        workspacePanels: workspacePanelsText,
        workspaceDeploy: workspaceDeployText,
        workspaceRowB: workspaceRowBText,
        workspaceStatus: workspaceStatusText,
        workspaceGallery: workspaceGalleryText,
        workspaceInspector: workspaceInspectorText,
        workspaceTopbar: workspaceTopbarText,
        workspaceHosted: workspaceHostedText,
        workspaceDebug: workspaceDebugText,
        workspaceWatch: workspaceWatchText,
        workspaceExplorer: workspaceExplorerText,
        workspaceNav: workspaceNavText,
        cardTriggers: cardTriggersText,
        fightSetups: fightSetupsText,
        characterInspector: characterInspectorText,
        spriteStudio: spriteStudioText,
        backdropStudio: backdropStudioText,
        artPacks: artPacksText,
        pathField: pathFieldText,
        features: featuresText,
    },
);

const STRING_TYPE = 'string';

// A template from studioText/*.json, or null when the key names no text.
function studioTextTemplate(key)
{
    const { found, value } = LookUpPath(STUDIO_TEXT, key);
    return found && typeof value === STRING_TYPE
        ? value
        : null;
}

/**
 * Resolve an authored control label using the game's active text table.
 * @param {string} id Key in the game text table.
 * @returns {string} The short label, or an empty string when missing.
 */
export function GameControlLabel(id)
{
    return UiFormTemplate(id);
}

// The uiStrings row named by the prefix and key; a key with no row keeps its studioText word,
// so switching the source never leaves a label showing its raw key.
function uiStringsTemplate(key, settings)
{
    const id = `${settings.uiStringsPrefix}${key}`;
    return UiFormTemplate(id, settings.uiStringsForm) || studioTextTemplate(key);
}

// The text sources studioSettings.json may name in text.source.
const TEMPLATE_READERS = Object.freeze(
    {
        studioText: studioTextTemplate,
        uiStrings: uiStringsTemplate,
    },
);

// Each data attribute (dataset name) a page element carries, and what it fills. data-text is
// the element's text, or its leading text when it has child elements; data-text-end trails them.
const TEXT_KEY_DATASET = 'text';
const TEXT_END_DATASET = 'textEnd';
const ATTRIBUTE_DATASETS = Object.freeze(
    {
        textTitle: DomAttr.title,
        textAriaLabel: DomAttr.ariaLabel,
        textPlaceholder: DomAttr.placeholder,
        textValue: DomAttr.value,
    },
);
const DATASET_ATTRIBUTE_PREFIX = 'data-';
const DATASET_WORD_START = /[A-Z]/g;
const ATTRIBUTE_WORD_SEPARATOR = '-';

function datasetSelector(datasetName)
{
    const kebab = datasetName.replace(DATASET_WORD_START, (letter) =>
    {
        return `${ATTRIBUTE_WORD_SEPARATOR}${letter.toLowerCase()}`;
    });
    return `[${DATASET_ATTRIBUTE_PREFIX}${kebab}]`;
}

function fillElementText(element)
{
    const text = StudioText(element.dataset[TEXT_KEY_DATASET]);
    if (!element.childElementCount)
    {
        element.textContent = text;
        return;
    }
    element.prepend(text);
}

function fillElementEndText(element)
{
    element.append(StudioText(element.dataset[TEXT_END_DATASET]));
}

function fillElementAttributes(root, datasetName)
{
    const attributeName = ATTRIBUTE_DATASETS[datasetName];
    for (const element of root.querySelectorAll(datasetSelector(datasetName)))
    {
        const text = StudioText(element.dataset[datasetName]);
        element.setAttribute(attributeName, text);
    }
}

// The text at `key` with its {tokens} filled; a missing key comes back as the key itself.
// `settings` is studioSettings.json's text group; its source picks where the words come from.
export function StudioText(
    key,
    tokens = {},
    settings = studioSettings.text,
)
{
    // An unknown source reads like the default one rather than breaking every label.
    const readTemplate = TEMPLATE_READERS[settings.source] ?? studioTextTemplate;
    const template = readTemplate(key, settings) ?? key;
    return FillTemplate(template, tokens);
}

// Every key the Studio text files hold, for the test that checks each page key resolves.
export function StudioTextAreas()
{
    return STUDIO_TEXT;
}

// Fills the text and attributes of every element under `root` that names a Studio text key.
export function ApplyStudioText(root)
{
    for (const element of root.querySelectorAll(datasetSelector(TEXT_KEY_DATASET)))
    {
        fillElementText(element);
    }
    for (const element of root.querySelectorAll(datasetSelector(TEXT_END_DATASET)))
    {
        fillElementEndText(element);
    }
    for (const datasetName of Object.keys(ATTRIBUTE_DATASETS))
    {
        fillElementAttributes(root, datasetName);
    }
}
