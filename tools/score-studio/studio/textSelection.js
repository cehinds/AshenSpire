// Select-to-edit for the text of a card face: the title, rules, keyword line, effect, reminder
// and footer label can be hovered and selected on the card (studio/faceSelection.js draws that).
// Selecting one opens Text layout, scrolls to the rule that governs it (or to Global), and offers
// "+ Rule for ..." when only global applies.
import config from './textSelection.json' with { type: 'json' };
import { RegisterFaceParts } from './faceSelection.js';
import {
    GoverningRuleIndex,
    RulesInForce,
    RuleForSections,
    TextPartsOf,
} from '../engineAdapter.js';
import { ShowGameRulesSection } from './gameRulesHost.js';
import { RevealRulesPane } from './workspace/menus/rulesPaneReveal.js';
import { SetPendingItem } from '../contentEditor/pendingItem.js';
import { InstallPartPanel, PartPanelSection } from './partPanel.js';

const { selectors, classes, words } = config;
let shown = [];

function fieldSelector(path)
{
    return selectors.fieldTemplate.replace(config.pathToken, path);
}

function cardTypeOf(entry)
{
    const face = entry.element?.closest(config.faceSelector);

    return face?.dataset[config.cardTypeKey] ?? config.blank;
}

function clearMarks()
{
    shown.forEach((mark) => mark());
    shown = [];
}

// The panel finishes laying out a moment after it is built, so scrolling waits for it.
function scrollTo(element)
{
    setTimeout(() => element?.scrollIntoView(config.scroll), config.waitMs);
}

function mark(element, className)
{
    element.classList.add(className);
    shown.push(() => element.classList.remove(className));
}

function labelOf(sectionId)
{
    return RulesInForce().sections.find((section) => section.id === sectionId)?.label ?? sectionId;
}

function markChips(list, sectionIds)
{
    list.querySelectorAll(selectors.chip).forEach((chip) =>
    {
        if (sectionIds.includes(chip.getAttribute(config.attributes.chipId)))
        {
            mark(chip, classes.chipSelected);
        }
    });
}

function newRuleButton(sectionIds, cardTypes, list)
{
    const label = sectionIds.map(labelOf).join(words.joiner);
    const button = document.createElement(config.buttonTag);
    button.type = config.buttonType;
    button.className = classes.newRule;
    button.textContent = words.newRule.replace(config.labelToken, label);
    button.title = words.newRuleHint.replace(config.labelToken, label);
    button.addEventListener(config.clickEvent, () =>
    {
        SetPendingItem(config.rulesPath, RuleForSections(RulesInForce(), sectionIds, cardTypes));
        list.querySelector(selectors.add)?.click();
    });

    return button;
}

function showGoverning(entries, sectionIds)
{
    const list = document.querySelector(fieldSelector(config.rulesPath));
    if (!list)
    {
        return false;
    }
    const rows = [...list.querySelectorAll(selectors.ruleRow)];
    const textRules = RulesInForce();
    const ungoverned = [];
    entries.forEach((entry) =>
    {
        const index = GoverningRuleIndex(textRules, entry.partId, cardTypeOf(entry));
        if (index < 0)
        {
            ungoverned.push(entry.partId);
            return;
        }
        mark(rows[index], classes.governing);
        scrollTo(rows[index]);
    });
    markChips(list, sectionIds);
    if (ungoverned.length)
    {
        showGlobal(list, ungoverned, entries);
    }

    return true;
}

function showGlobal(list, sectionIds, entries)
{
    // A field line has no box of its own in the dense layout, so its parts carry the mark.
    config.globalPaths.forEach((path) =>
    {
        const field = document.querySelector(fieldSelector(path));
        [...(field?.children ?? [])].forEach((part) => mark(part, classes.globalGoverning));
    });
    const first = document.querySelector(fieldSelector(config.globalPaths[0]));
    scrollTo(first?.querySelector(selectors.control));
    const button = newRuleButton(sectionIds, [cardTypeOf(entries[0])].filter(Boolean), list);
    list.before(button);
    shown.push(() => button.remove());
}

// The card's own click shows the card in the inspector after the selection opens Text layout, so
// Text layout is opened again once that has settled, then the controls are marked.
async function openAndMark(texts, panelSection)
{
    await new Promise((resolve) => setTimeout(resolve, config.reopenMs));
    RevealRulesPane();
    await ShowGameRulesSection(panelSection);
    let tries = 0;
    const attempt = () =>
    {
        const ids = texts.map((entry) => entry.partId);
        if (showGoverning(texts, ids) || ++tries >= config.waitTries)
        {
            return;
        }
        setTimeout(attempt, config.waitMs);
    };
    attempt();
}

function textEntriesOf(entries)
{
    const textRules = RulesInForce();
    const sectionIds = textRules.sections.map((section) => section.id);

    return entries.filter((entry) => sectionIds.includes(entry.partId));
}

// The part panel shows a selection; this opens the whole Text layout form on its governing rules.
function showAllSettings(entries)
{
    clearMarks();
    const texts = textEntriesOf(entries);
    if (texts.length)
    {
        openAndMark(texts, RulesInForce().parts.panelSection);
    }
}

/** Makes the card's text sections selectable and wires selecting one to Text layout. */
export function InstallTextSelection()
{
    // A click opens the part panel, not the whole Text layout form.
    RegisterFaceParts(TextPartsOf(RulesInForce()).map((part) => ({
        ...part,
        section: PartPanelSection(),
    })));
    InstallPartPanel({ showAll: showAllSettings });
}
