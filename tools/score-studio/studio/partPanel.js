// The part panel: selecting text parts on a card shows only their settings in the Inspector, in
// Typography, Position and Spacing groups, written to the rules that govern those parts (once
// per rule). "Applies to" picks one rule for all of them, or a new rule.
import config from './partPanel.json' with { type: 'json' };
import { OnFaceSelectionChange } from './faceSelection.js';
import {
    BoxFields,
    GoverningRuleIndex,
    GoverningRules,
    IsDetached,
    PanelFields,
    ResolveTextRule,
    RulesInForce,
    SetVisibility,
    StyleFromPart,
    TextPartsOf,
    VisibilityRows,
} from '../engineAdapter.js';
import { RuleName, RuleSummary } from './textRuleSource.js';
import { AttachPart, DetachPart } from './partFrameApi.js';
import { PinToggles } from './pinToggles.js';
import { PlaceFlowOrder } from './flowOrderList.js';
import { ShowGameRulesSection } from './gameRulesHost.js';
import { RevealRulesPane } from './workspace/menus/rulesPaneReveal.js';
import {
    ContentEditorStore,
    RedrawContentSection,
    SectionFieldChildren,
    SectionFields,
    SetSectionFields,
} from '../contentEditor/contentEditor.js';

const { words, tokens, classes, selectors, values, tags } = config;
let showAll = () => {};
let selected = [];
let forcedRule = config.none;
let selectionKey = config.blank;
let shownSection = config.blank;
let markEntries = [];

function element(tag, className, text)
{
    const node = document.createElement(tag);
    node.className = className ?? config.blank;
    node.textContent = text ?? config.blank;

    return node;
}

function cardIdOf(entry)
{
    const face = entry.element?.closest(config.faceSelector);

    return face?.dataset[config.cardIdKey] ?? config.blank;
}

function newStyleFor(entries)
{
    const textRules = RulesInForce();
    const [first] = entries;
    const cardType = cardTypeOf(first);
    const cardId = cardIdOf(first);

    return StyleFromPart({
        label: entries.map((entry) => labelOfPart(entry.partId)).join(words.joiner),
        sectionIds: entries.map((entry) => entry.partId),
        cardTypes: [],
        cardIds: [],
        current: ResolveTextRule(first.partId, cardType, textRules, null, cardId),
        copyFields: config.copyFields,
        inherit: Object.values(textRules.inherit),
        targets: config.targets,
    });
}

function cardTypeOf(entry)
{
    const face = entry.element?.closest(config.faceSelector);

    return face?.dataset[config.cardTypeKey] ?? config.blank;
}

function fill(template, token, value)
{
    return template.replace(token, value);
}

function labelOfPart(partId)
{
    return RulesInForce().sections.find((section) => section.id === partId)?.label ?? partId;
}

function textEntries(entries)
{
    const ids = TextPartsOf(RulesInForce()).map((part) => part.id);

    return entries.filter((entry) => ids.includes(entry.partId));
}

function governing(entries)
{
    const textRules = RulesInForce();

    return GoverningRules(entries, (entry) =>
    {
        return GoverningRuleIndex(textRules, entry.partId, cardTypeOf(entry));
    });
}

function ruleIndexes(entries)
{
    const found = governing(entries);

    return forcedRule > config.none
        ? [forcedRule]
        : found.rules;
}

function isBoxOnly(entries)
{
    return entries.length === config.one && entries[0].partId === config.box.partId;
}

function buildFields(entries)
{
    if (isBoxOnly(entries))
    {
        const own = SectionFields(config.fullSection);

        return BoxFields(own, config.box.groups, words, config.pathJoin);
    }
    const textRules = RulesInForce();

    return PanelFields({
        ruleFields: SectionFieldChildren(config.fullSection, config.rulesField),
        groups: config.groups,
        rulesPath: config.rulesField,
        indexes: ruleIndexes(entries),
        rules: textRules.rules,
        words,
        pathJoin: config.pathJoin,
    });
}

async function artRoot()
{
    const store = await ContentEditorStore();
    await store.Load(config.artFile);

    return {
        store,
        root: store.Root(config.artFile),
    };
}

async function writeRules(change)
{
    const { store, root } = await artRoot();
    const textRules = root[config.textRulesKey];
    const result = change(textRules[config.rulesKey]);
    store.MarkChanged(config.artFile);
    RedrawContentSection(config.fullSection);

    return result;
}

function addSections(rule, sectionIds)
{
    const targets = rule[config.targetsKey] ?? {};
    const current = targets[config.sectionsKey] ?? [];
    rule[config.targetsKey] = {
        ...targets,
        [config.sectionsKey]: [...new Set([...current, ...sectionIds])],
    };
}

async function chooseRule(choice, entries)
{
    const ids = entries.map((entry) => entry.partId);
    if (choice === values.own)
    {
        forcedRule = config.none;
    }
    else if (choice === values.new)
    {
        forcedRule = await writeRules((rules) =>
        {
            rules.push(newStyleFor(entries));

            return rules.length - config.one;
        });
    }
    else
    {
        forcedRule = Number(choice);
        await writeRules((rules) => addSections(rules[forcedRule], ids));
    }
    await present(entries);
}

function choiceText(index)
{
    return words.choiceTemplate
        .replace(tokens.name, RuleName(index))
        .replace(tokens.summary, RuleSummary(index));
}

// One governing rule is shown by name; several different ones read as each part's own.
function shownChoice(entries)
{
    if (forcedRule > config.none)
    {
        return String(forcedRule);
    }
    const { rules } = governing(entries);

    return rules.length === config.one
        ? String(rules[config.zero])
        : values.own;
}

function appliesToSelect(entries)
{
    const select = element(tags.select, classes.select);
    const rules = RulesInForce().rules;
    const choices = [
        [values.own, words.own],
        ...rules.map((rule, index) => [String(index), choiceText(index)]),
        [values.new, words.newRule],
    ];
    choices.forEach(([value, label]) =>
    {
        const option = element(tags.option, config.blank, label);
        option.value = value;
        select.append(option);
    });
    select.value = shownChoice(entries);
    select.addEventListener(config.changeEvent, () => chooseRule(select.value, entries));

    return select;
}

function chipRow(entries)
{
    const row = element(tags.div, classes.chips);
    entries.forEach((entry) => row.append(element(tags.span, classes.chip, labelOfPart(entry.partId))));

    return row;
}

function headLine(entries)
{
    const text = entries.length > config.one
        ? fill(words.selected, tokens.count, entries.length)
        : fill(words.oneSelected, tokens.part, labelOfPart(entries[0].partId));

    return element(tags.div, classes.row, text);
}

function noRuleBlock(entries)
{
    const names = entries.map((entry) => labelOfPart(entry.partId)).join(words.joiner);
    const button = element(tags.button, classes.button, fill(words.createRule, tokens.parts, names));
    button.type = config.buttonType;
    button.addEventListener(config.clickEvent, () => chooseRule(values.new, entries));

    return [element(tags.div, classes.note, words.noRule), button];
}

function allSettingsButton()
{
    const button = element(tags.button, classes.button, words.allSettings);
    button.type = config.buttonType;
    button.addEventListener(config.clickEvent, () => showAll(selected));

    return button;
}

function detachButton(entries)
{
    const [entry] = entries;
    const lineIds = RulesInForce().sections
        .filter((section) => section.scalesSize)
        .map((section) => section.id);
    if (entries.length !== config.one || !lineIds.includes(entry.partId))
    {
        return null;
    }
    const isDetached = IsDetached(RulesInForce().flow ?? {}, entry.partId);
    const label = isDetached
        ? words.attach
        : words.detach;
    const button = element(tags.button, classes.button, label);
    button.addEventListener(config.clickEvent, async () =>
    {
        await (isDetached
            ? AttachPart(entry.partId)
            : DetachPart(entry.partId));
        showHead(selected);
    });

    return button;
}

function isOverflowing(entries)
{
    return entries.some((entry) =>
    {
        const live = entry.element?.isConnected;

        return live
            ? entry.element.closest(config.overflowSelector)
            : document.querySelector(config.overflowSelector);
    });
}

function overflowWarning(entries)
{
    const warning = element(tags.div, classes.warning, words.overflow);
    warning.hidden = !isOverflowing(entries);

    return [warning];
}

// The note follows the face: it shows and clears as the fit marks the text as overflowing.
function refreshOverflowWarning()
{
    const warning = document.querySelector(config.warningSelector);
    if (warning)
    {
        warning.hidden = !isOverflowing(selected);
    }
}

function watchOverflow()
{
    const watcher = new MutationObserver(() => requestAnimationFrame(refreshOverflowWarning));
    watcher.observe(document.body, {
        attributes: true,
        childList: true,
        attributeFilter: [config.overflowAttribute],
        subtree: true,
    });
}

function buildHead(entries)
{
    const head = element(tags.div, classes.head);
    const applies = element(tags.div, classes.row, words.appliesTo);
    applies.append(appliesToSelect(entries));
    head.append(headLine(entries));
    head.append(...overflowWarning(entries));
    if (isBoxOnly(entries))
    {
        const face = entries[0].element.closest(config.faceSelector);
        head.append(PinToggles(face, () => showHead(selected)));
        head.append(allSettingsButton());

        return head;
    }
    if (entries.length > config.one)
    {
        head.append(chipRow(entries));
    }
    head.append(applies);
    if (!ruleIndexes(entries).length)
    {
        head.append(...noRuleBlock(entries));
    }
    head.append(...[detachButton(entries)].filter(Boolean));
    head.append(allSettingsButton());

    return head;
}

async function cardViewsRoot()
{
    const store = await ContentEditorStore();
    await store.Load(config.visibility.file);

    return {
        store,
        root: store.Root(config.visibility.file),
    };
}

function viewPartIds(entries)
{
    return entries
        .map((entry) => config.visibility.partMap[entry.partId])
        .filter(Boolean);
}

async function setViewState(entries, viewId, state)
{
    const { store, root } = await cardViewsRoot();
    const key = config.visibility.viewsKey;
    root[key] = SetVisibility(root[key], viewId, viewPartIds(entries), state, config.visibility.inherit);
    store.MarkChanged(config.visibility.file);
    showVisibility(entries);
}

function visibilitySelect(entries, row, states)
{
    const select = element(tags.select, classes.select);
    const choices = row.state === config.visibility.mixed
        ? [config.visibility.mixed, ...states]
        : states;
    choices.forEach((choice) =>
    {
        const option = element(tags.option, config.blank, choice);
        option.value = choice;
        select.append(option);
    });
    select.value = row.state;
    select.addEventListener(config.changeEvent, () => setViewState(entries, row.viewId, select.value));

    return select;
}

async function showVisibility(entries)
{
    const body = document.querySelector(selectors.formBody);
    const ids = viewPartIds(entries);
    if (!body?.parentElement || !ids.length || shownSection !== config.section)
    {
        return;
    }
    const { root } = await cardViewsRoot();
    const block = element(tags.div, classes.head);
    block.classList.add(classes.visible);
    block.append(element(tags.div, classes.row, words.visibility));
    const rows = VisibilityRows(root[config.visibility.viewsKey], ids, config.visibility);
    rows.forEach((row) =>
    {
        const line = element(tags.div, classes.row, row.label);
        line.append(visibilitySelect(entries, row, config.visibility.states));
        block.append(line);
    });
    body.parentElement.querySelector(selectors.visible)?.remove();
    body.after(block);
}

function showHead(entries)
{
    const body = document.querySelector(selectors.formBody);
    if (!body?.parentElement || shownSection !== config.section)
    {
        return;
    }
    body.parentElement.querySelector(selectors.head)?.remove();
    body.before(buildHead(entries));
    if (isBoxOnly(entries))
    {
        PlaceFlowOrder(body, () => showHead(selected));
    }
    showVisibility(entries);
}

// A selected mark opens its own section; this names the mark and links to its sigil or tag.
function showMarkHead()
{
    const [entry] = markEntries;
    const mark = config.marks[entry?.partId];
    const body = document.querySelector(selectors.formBody);
    if (!mark || !body?.parentElement || mark.section !== shownSection)
    {
        return;
    }
    const head = element(tags.div, classes.head);
    head.classList.add(classes.mark);
    const named = fill(words.markLine, tokens.label, mark.label);
    head.append(element(tags.div, classes.row, fill(named, tokens.id, entry.markId)));
    const edit = element(tags.button, classes.button, mark.editLabel);
    edit.addEventListener(config.clickEvent, () => ShowGameRulesSection(mark.editSection, entry.markId));
    head.append(edit);
    body.parentElement.querySelector(selectors.mark)?.remove();
    body.before(head);
}

function revealForm()
{
    const body = document.querySelector(selectors.formBody);
    body?.parentElement?.scrollIntoView?.(config.reveal);
}

/** Text selection already opens the generated form. Marks use their registered section. */
export async function OpenFaceSection(section)
{
    if (section === config.section)
    {
        return;
    }
    RevealRulesPane();
    await ShowGameRulesSection(section);
    revealForm();
}

async function present(entries)
{
    selected = entries;
    SetSectionFields(config.section, buildFields(entries));
    RevealRulesPane();
    await ShowGameRulesSection(config.section);
    if (selected !== entries)
    {
        return;
    }
    showHead(entries);
    revealForm();
}

function onSelection(entries)
{
    const texts = textEntries(entries);
    markEntries = entries.filter((entry) => config.marks[entry.partId]);
    if (!texts.length)
    {
        selected = [];
        selectionKey = config.blank;

        return;
    }
    const key = texts.map((entry) => entry.partId).join(config.blank);
    if (key !== selectionKey)
    {
        forcedRule = config.none;
        selectionKey = key;
    }
    present(texts);
}

function onSync()
{
    if (selected.length)
    {
        setTimeout(() => showHead(selected), config.settleMs);
    }
}

/** The section a click on a text part opens: the part panel. */
export function PartPanelSection()
{
    return config.section;
}

/** True when the panel owns the selection (text parts are selected). */
export function PartPanelShowing()
{
    return selected.length > 0;
}

/** Starts following the card selection; later calls add nothing. */
export function InstallPartPanel(hooks)
{
    showAll = hooks.showAll;
    watchOverflow();
    OnFaceSelectionChange(onSelection);
    window.addEventListener(config.events.section, (event) =>
    {
        shownSection = event.detail?.sectionId ?? config.blank;
        setTimeout(showMarkHead, config.settleMs);
    });
    window.addEventListener(config.events.sync, onSync);
}
