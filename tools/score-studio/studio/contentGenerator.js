// Tools > Generate content modal: tabbed generator for decks, loadouts, classes, enemies,
// custom tags, weapons, armors, and relics with live preview and Undo support.
import { StudioText } from '../studioText.js';
import { createCustomClass, createCustomDeck } from '../customDecks.js';
import {
    AddItemsToLoadout,
    ListLoadouts,
    RunWithoutUndoPoint,
    UpsertLoadout,
} from '../loadoutStore.js';
import { GenerateCardBatch, GenerateItemBatch } from '../studioToolsModal.js';
import { state, StudioUi } from './studioState.js';
import { registries, studioCardOverrides } from './studioCore.js';
import { NormalizeStudioCard } from './cardModel.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { CurrentCustomTagsConfig, SyncCustomTagsFromDraft } from './gameRulesHost.js';
import { Notify } from './kit/text.js';
import {
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
} from './kit/dom.js';
import { RecordsOf } from './workspace/kinds/kindRecords.js';
import { TagChoices } from './workspace/inspector/triggerTagChoices.js';
import { CreateCustomCharacterRecord } from './workspace/character/characterFactory.js';
import {
    GenerateClasses,
    GenerateDecks,
    GenerateEnemies,
    GenerateEquipment,
    GenerateLoadouts,
    GenerateTags,
    MergeCustomTagsDocument,
} from './contentGeneratorModel.js';
import { MountTabForm } from './contentGeneratorForm.js';
import modelConfig from './contentGeneratorModel.json' with { type: 'json' };
import config from './contentGenerator.json' with { type: 'json' };

const { characterTags, defaults, flags } = modelConfig;
const {
    cardFlags,
    customTagsEvent,
    customTagsFile,
    defaultTab,
    dom,
    draftOptions,
    idPrefixes,
    jsonIndent,
    kindIds,
    maxPreviewRows,
    salts,
    tabIds,
    tabs,
    text,
} = config;
const {
    classes,
    empty,
    zero,
} = dom;

function makeNode(
    tag,
    className = empty,
    content = empty,
)
{
    const node = document.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (content)
    {
        node.textContent = content;
    }
    return node;
}

function classIdsNow()
{
    const builtIn = (registries.classes?.all?.() || []).map(entry => entry.id);
    const custom = (state.customClasses || []).map(entry => entry.id);
    return [...new Set([...builtIn, ...custom])];
}

function currentAttributeIds()
{
    const sample = CreateCustomCharacterRecord({ name: salts.attributeProbeName }, new Set());
    return Object.keys(sample.attributes || {});
}

function existingCustomTagsDoc()
{
    const raw = state.gameContent?.[customTagsFile];
    if (raw)
    {
        try
        {
            return JSON.parse(raw);
        }
        catch
        {
            return CurrentCustomTagsConfig();
        }
    }
    return CurrentCustomTagsConfig();
}

function generatorContext(idSalt)
{
    const existingTags = existingCustomTagsDoc()?.tags || [];
    const allCharacters = RecordsOf(kindIds.character);
    const allLoadouts = ListLoadouts();
    return {
        cards: state.cards || [],
        items: state.items || [],
        classIds: classIdsNow(),
        attributeIds: currentAttributeIds(),
        existingDeckIds: (state.customDecks || []).map(entry => entry.id),
        existingDeckNames: (state.customDecks || []).map(entry => entry.name),
        existingLoadoutIds: allLoadouts.map(entry => entry.id),
        existingLoadoutNames: allLoadouts.map(entry => entry.name),
        existingClassIds: classIdsNow(),
        existingClassNames: (state.customClasses || []).map(entry => entry.name),
        existingCharacterIds: allCharacters.map(entry => entry.id),
        existingCharacterNames: allCharacters.map(entry => entry.name),
        existingTagIds: existingTags.map(entry => entry?.id).filter(Boolean),
        existingTagNames: existingTags.map(entry => entry?.name).filter(Boolean),
        availableTags: TagChoices().map(choice => choice.id).filter(Boolean),
        generateCards: criteria => GenerateCardBatch(
            {
                ...criteria,
                idPrefix: `${idPrefixes.card}${idSalt}`,
            },
            { scoring: state.scoring },
        ),
        generateItems: criteria => GenerateItemBatch(
            {
                ...criteria,
                idPrefix: `${idPrefixes.item}${idSalt}`,
            },
            {
                scoring: state.scoring,
                rules: state.itemRules,
            },
        ),
    };
}

function runModel(tabId, criteria, idSalt)
{
    const context = generatorContext(idSalt);
    if (tabId === tabIds.decks)
    {
        return GenerateDecks(criteria, context);
    }
    if (tabId === tabIds.loadouts)
    {
        return GenerateLoadouts(criteria, context);
    }
    if (tabId === tabIds.classes)
    {
        return GenerateClasses(criteria, context);
    }
    if (tabId === tabIds.enemies)
    {
        return GenerateEnemies(criteria, context);
    }
    if (tabId === tabIds.tags)
    {
        return GenerateTags(criteria, context);
    }
    return GenerateEquipment(criteria, context);
}

function previewDataFor(tabId, result)
{
    if (tabId === tabIds.decks)
    {
        return {
            summary: StudioText(text.previewDecks, {
                count: result.decks.length,
                cards: result.cards.length,
            }),
            rows: result.decks.map(deck => ({
                name: deck.name,
                meta: StudioText(text.rowDeckMeta, {
                    cards: deck.cardIds.length,
                    cls: deck.assignedClassId || StudioText(text.classNone),
                }),
            })),
        };
    }
    if (tabId === tabIds.loadouts)
    {
        return {
            summary: StudioText(text.previewLoadouts, {
                count: result.loadouts.length,
                items: result.items.length,
            }),
            rows: result.loadouts.map(loadout => ({
                name: loadout.name,
                meta: StudioText(text.rowLoadoutMeta, {
                    items: loadout.itemKeys.length,
                    cls: loadout.assignedClassId || StudioText(text.classNone),
                }),
            })),
        };
    }
    if (tabId === tabIds.classes)
    {
        return {
            summary: StudioText(text.previewClasses, {
                count: result.classes.length,
                decks: result.decks.length,
                loadouts: result.loadouts.length,
            }),
            rows: result.classes.map(cls => ({
                name: cls.name,
                meta: StudioText(text.rowClassMeta, {
                    hp: cls.maxHp,
                    archetype: cls.archetype,
                }),
            })),
        };
    }
    if (tabId === tabIds.enemies)
    {
        return {
            summary: StudioText(text.previewEnemies, {
                count: result.characters.length,
                items: result.items.length,
                cards: result.cards.length,
            }),
            rows: result.characters.map(character => ({
                name: character.name,
                meta: StudioText(text.rowEnemyMeta, {
                    tier: character.tier || StudioText(text.classNone),
                    level: character.level,
                    moves: character.deck?.entries?.length || zero,
                }),
            })),
        };
    }
    if (tabId === tabIds.tags)
    {
        return {
            summary: StudioText(text.previewTags, { count: result.tags.length }),
            rows: result.tags.map(tag => ({
                name: tag.name,
                meta: StudioText(text.rowTagMeta, {
                    id: tag.id,
                    members: tag.members.length,
                    effects: tag.effects.length,
                }),
            })),
        };
    }
    return {
        summary: StudioText(text.previewEquipment, { count: result.items.length }),
        rows: result.items.map(item => ({
            name: item.name,
            meta: StudioText(text.rowItemMeta, {
                kind: item.kind,
                rarity: item.rarity,
            }),
        })),
    };
}

function appendGeneratedCards(cards)
{
    for (const raw of [...(cards || [])].reverse())
    {
        const normalized = NormalizeStudioCard({
            ...raw,
            ...cardFlags,
        });
        state.cards.unshift(normalized);
    }
}

function appendGeneratedItems(items)
{
    for (const item of [...(items || [])].reverse())
    {
        state.items.unshift(item);
    }
}

function appendGeneratedDecks(decks)
{
    const takenIds = new Set((state.customDecks || []).map(entry => entry.id));
    if (decks.some(entry => entry.isActiveDeckList))
    {
        for (const existing of state.customDecks || [])
        {
            existing.isActiveDeckList = flags.no;
        }
    }
    for (const deck of decks || [])
    {
        const record = createCustomDeck(deck, takenIds);
        takenIds.add(record.id);
        state.customDecks.push(record);
    }
}

function appendGeneratedLoadouts(loadouts)
{
    RunWithoutUndoPoint(() =>
    {
        for (const loadout of loadouts || [])
        {
            UpsertLoadout(loadout);
        }
    });
}

function appendGeneratedClasses(generatedClasses)
{
    const takenIds = new Set(classIdsNow());
    for (const entry of generatedClasses || [])
    {
        const record = createCustomClass(entry, takenIds);
        takenIds.add(record.id);
        state.customClasses.push(record);
    }
}

function appendGeneratedCharacters(characters)
{
    const takenIds = new Set(RecordsOf(kindIds.character).map(entry => entry.id));
    for (const entry of characters || [])
    {
        const extraTags = (entry.tags || []).filter(
            tag => tag !== characterTags.enemyPrefix
                && tag !== characterTags.playerPrefix,
        );
        const record = CreateCustomCharacterRecord(
            {
                ...entry,
                tags: undefined,
            },
            takenIds,
        );
        record.tags = [...new Set([...(record.tags || []), ...extraTags])];
        takenIds.add(record.id);
        state.characterOverrides.push(record);
    }
}

function commitGeneratedTags(generatedTags)
{
    const { document: merged, addedCount } = MergeCustomTagsDocument(
        existingCustomTagsDoc(),
        generatedTags,
    );
    state.gameContent[customTagsFile] = JSON.stringify(merged, null, jsonIndent);
    SyncCustomTagsFromDraft();
    if (globalThis.window?.dispatchEvent)
    {
        window.dispatchEvent(new Event(customTagsEvent));
    }
    return addedCount;
}

function commitResult(tabId, criteria, result)
{
    PushHistory();
    if (tabId === tabIds.decks)
    {
        appendGeneratedCards(result.cards);
        appendGeneratedDecks(result.decks);
        return Notify(text.toastDecks, {
            count: result.decks.length,
            cards: result.cards.length,
        });
    }
    if (tabId === tabIds.loadouts)
    {
        appendGeneratedItems(result.items);
        appendGeneratedLoadouts(result.loadouts);
        return Notify(text.toastLoadouts, {
            count: result.loadouts.length,
            items: result.items.length,
        });
    }
    if (tabId === tabIds.classes)
    {
        appendGeneratedCards(result.cards);
        appendGeneratedItems(result.items);
        appendGeneratedDecks(result.decks);
        appendGeneratedLoadouts(result.loadouts);
        appendGeneratedClasses(result.classes);
        return Notify(text.toastClasses, {
            count: result.classes.length,
            decks: result.decks.length,
            loadouts: result.loadouts.length,
        });
    }
    if (tabId === tabIds.enemies)
    {
        appendGeneratedCards(result.cards);
        appendGeneratedItems(result.items);
        appendGeneratedCharacters(result.characters);
        return Notify(text.toastEnemies, { count: result.characters.length });
    }
    if (tabId === tabIds.tags)
    {
        const added = commitGeneratedTags(result.tags);
        return Notify(text.toastTags, { count: added });
    }
    appendGeneratedItems(result.items);
    if (criteria.targetLoadoutId && result.items.length)
    {
        RunWithoutUndoPoint(() =>
        {
            AddItemsToLoadout(
                criteria.targetLoadoutId,
                result.items.map(item => item.key),
            );
        });
    }
    return Notify(text.toastEquipment, { count: result.items.length });
}

function renderPreview(controls, tabId, result)
{
    const data = previewDataFor(tabId, result);
    controls.summary.textContent = data.rows.length
        ? data.summary
        : StudioText(text.previewEmpty);
    controls.list.replaceChildren();
    const visible = data.rows.slice(zero, maxPreviewRows);
    for (const row of visible)
    {
        const item = makeNode(DomTag.ListItem, classes.row);
        item.append(
            makeNode(DomTag.Span, classes.rowName, row.name),
            makeNode(DomTag.Span, classes.rowMeta, row.meta),
        );
        controls.list.append(item);
    }
    const overflow = data.rows.length - visible.length;
    controls.more.textContent = overflow > zero
        ? StudioText(text.previewMore, { count: overflow })
        : empty;
    controls.more.hidden = overflow <= zero;
    controls.generateButton.disabled = data.rows.length === zero;
}

function buildDialogShell(dialog)
{
    const heading = makeNode(DomTag.Heading3, empty, StudioText(text.heading));
    heading.id = dom.headingId;
    const intro = makeNode(DomTag.Paragraph, classes.intro, StudioText(text.intro));
    const tabBar = makeNode(DomTag.Div, classes.tabs);
    tabBar.setAttribute(DomAttr.role, dom.roleTablist);
    const formHost = makeNode(DomTag.Div);
    const previewBox = makeNode(DomTag.Div, classes.previewBox);
    const summary = makeNode(DomTag.Paragraph, classes.summary);
    const list = makeNode(DomTag.UnorderedList, classes.list);
    const more = makeNode(DomTag.Paragraph, classes.more);
    previewBox.append(summary, list, more);
    const actions = makeNode(DomTag.Div, classes.actions);
    const cancelButton = makeNode(DomTag.Button, classes.button, StudioText(text.cancel));
    cancelButton.type = InputType.button;
    const generateButton = makeNode(DomTag.Button, classes.primary, StudioText(text.generate));
    generateButton.type = InputType.button;
    actions.append(cancelButton, generateButton);
    const body = makeNode(DomTag.Div, classes.body);
    body.append(heading, intro, tabBar, formHost, previewBox, actions);
    dialog.append(body);
    return {
        tabBar,
        formHost,
        summary,
        list,
        more,
        cancelButton,
        generateButton,
    };
}

/** Opens Tools > Generate content on the requested content tab. */
export function OpenContentGeneratorDialog(initialTab = defaultTab)
{
    const existing = document.getElementById(dom.dialogId);
    existing?.remove();
    const dialog = makeNode(DomTag.Dialog, classes.dialog);
    dialog.id = dom.dialogId;
    dialog.setAttribute(DomAttr.ariaLabelledBy, dom.headingId);
    const controls = buildDialogShell(dialog);
    const validTabIds = new Set(tabs.map(tab => tab.id));
    let activeTab = validTabIds.has(initialTab)
        ? initialTab
        : defaultTab;
    let currentSeed = defaults.seed;
    let readCriteria = () => ({});
    const tabButtons = new Map();

    const refreshPreview = () =>
    {
        const criteria = readCriteria();
        currentSeed = criteria.seed || currentSeed;
        const preview = runModel(activeTab, criteria, salts.preview);
        renderPreview(controls, activeTab, preview);
    };

    const selectTab = tabId =>
    {
        activeTab = tabId;
        for (const [id, button] of tabButtons.entries())
        {
            const active = id === tabId;
            button.classList.toggle(classes.tabActive, active);
            button.setAttribute(dom.ariaSelected, String(active));
        }
        readCriteria = MountTabForm(controls.formHost, tabId, currentSeed, refreshPreview);
        refreshPreview();
    };

    for (const tab of tabs)
    {
        const button = makeNode(DomTag.Button, classes.tab, StudioText(tab.labelKey));
        button.type = InputType.button;
        button.setAttribute(DomAttr.role, dom.roleTab);
        button.dataset.genTab = tab.id;
        button.addEventListener(DomEvent.Click, () => selectTab(tab.id));
        tabButtons.set(tab.id, button);
        controls.tabBar.append(button);
    }

    controls.cancelButton.addEventListener(DomEvent.Click, () => dialog.close());
    controls.generateButton.addEventListener(DomEvent.Click, () =>
    {
        const criteria = readCriteria();
        const salt = Date.now().toString(config.diceRadix);
        const result = runModel(activeTab, criteria, salt);
        commitResult(activeTab, criteria, result);
        studioCardOverrides.clear();
        SyncAllViews();
        StudioUi.studioToolsUi?.populateDeckAndClassDropdowns?.();
        StudioUi.cardSaveButtonUi?.refresh?.();
        SaveDraft(draftOptions);
        dialog.close();
    });
    dialog.addEventListener(DomEvent.Close, () => dialog.remove());
    document.body.append(dialog);
    selectTab(activeTab);
    dialog.showModal();
}

export function Wire()
{
    StudioUi.contentGeneratorUi = {
        open: () => OpenContentGeneratorDialog(defaultTab),
        openDecks: () => OpenContentGeneratorDialog(tabIds.decks),
        openLoadouts: () => OpenContentGeneratorDialog(tabIds.loadouts),
        openClasses: () => OpenContentGeneratorDialog(tabIds.classes),
        openEnemies: () => OpenContentGeneratorDialog(tabIds.enemies),
        openTags: () => OpenContentGeneratorDialog(tabIds.tags),
        openWeapons: () => OpenContentGeneratorDialog(tabIds.weapons),
        openArmors: () => OpenContentGeneratorDialog(tabIds.armors),
        openRelics: () => OpenContentGeneratorDialog(tabIds.relics),
    };
}
