// Score Studio's own words, read from studioText/*.json so the tool can be reworded without code.
// Keys are dot paths, area first; {tokens} fill through the game's one template filler.
import { FillTemplate } from '../../src/model/textTemplate.js';
import { LookUpPath } from '../../src/model/valuePath.js';
import editorDockText from './studioText/editorDock.json' with { type: 'json' };
import galleryText from './studioText/gallery.json' with { type: 'json' };
import menusText from './studioText/menus.json' with { type: 'json' };
import toolsDialogsText from './studioText/toolsDialogs.json' with { type: 'json' };
import cardsTabText from './studioText/cardsTab.json' with { type: 'json' };
import itemsTabText from './studioText/itemsTab.json' with { type: 'json' };
import weightsTabText from './studioText/weightsTab.json' with { type: 'json' };
import artTabText from './studioText/artTab.json' with { type: 'json' };
import sandboxTabText from './studioText/sandboxTab.json' with { type: 'json' };
import dialogsText from './studioText/dialogs.json' with { type: 'json' };
import cardTemplatesText from './studioText/cardTemplates.json' with { type: 'json' };
import rebalanceText from './studioText/rebalance.json' with { type: 'json' };

const STUDIO_TEXT = Object.freeze(
    {
        editorDock: editorDockText,
        gallery: galleryText,
        menus: menusText,
        toolsDialogs: toolsDialogsText,
        cardsTab: cardsTabText,
        itemsTab: itemsTabText,
        weightsTab: weightsTabText,
        artTab: artTabText,
        sandboxTab: sandboxTabText,
        dialogs: dialogsText,
        cardTemplates: cardTemplatesText,
        rebalance: rebalanceText,
    },
);

// Each data attribute (dataset name) a page element carries, and what it fills.
// data-text is the text, or the leading text before child elements; data-text-end trails them.
const TEXT_KEY_DATASET = 'text';
const TEXT_END_DATASET = 'textEnd';
const ATTRIBUTE_DATASETS = Object.freeze(
    {
        textTitle: 'title',
        textAriaLabel: 'aria-label',
        textPlaceholder: 'placeholder',
        textValue: 'value',
    },
);
const DATASET_ATTRIBUTE_PREFIX = 'data-';
const DATASET_WORD_START = /[A-Z]/g;
const ATTRIBUTE_WORD_SEPARATOR = '-';
const STRING_TYPE = 'string';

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
export function StudioText(key, tokens = {})
{
    const { found, value } = LookUpPath(STUDIO_TEXT, key);
    const template = found && typeof value === STRING_TYPE
        ? value
        : key;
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
