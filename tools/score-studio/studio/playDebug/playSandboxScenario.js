// Merged Sandbox scenario customizer UI row inside Playtest's Sandbox toolbar:
// A/B weight slots, Class and Enemy pickers, Include-edited-card toggle, pinned deck chip, Apply.
import config from './playSandboxScenario.json' with { type: 'json' };
import setupConfig from '../playSetup.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { state } from '../studioState.js';
import { registries } from '../studioCore.js';
import { ReferenceFight } from '../chargedCosts.js';
import { resolveStudioDeck } from '../../deckCatalog.js';
import { Notify } from '../kit/text.js';
import { ChooseSetup } from '../playSetup.js';
import { El } from '../workspace/kit/el.js';
import { BindMenu } from '../workspace/kit/menu.js';
import {
    ActiveEditedCard,
    SandboxScenarioState,
    UpdateSandboxScenario,
} from './playSandboxScenarioModel.js';

const {
    tags,
    classes,
    events,
    numbers,
    slotButtonIds,
    textKeys,
    aria,
    emptyText,
    separator,
} = config;

function words(key, tokens)
{
    return StudioText(`${config.textRoot}${config.textDot}${key}`, tokens);
}

function classChoices()
{
    const fromRegistry = registries.classes?.all?.() ?? [];
    if (fromRegistry.length > numbers.zero)
    {
        return fromRegistry.map((entry) => ({
            id: entry.id,
            label: entry.name || entry.id,
        }));
    }
    return [{
        id: ReferenceFight.defaultClassId,
        label: ReferenceFight.defaultClassId,
    }];
}

function enemyChoices()
{
    const fromRegistry = registries.enemies?.all?.() ?? [];
    return fromRegistry.map((entry) => ({
        id: entry.id,
        label: entry.name || entry.id,
    }));
}

function clickSlotButton(id)
{
    document.getElementById(id)?.click();
    globalThis.document?.dispatchEvent?.(new CustomEvent(config.eventName));
}

function slotMenuItems()
{
    return [
        {
            label: words(textKeys.saveA),
            run: () => clickSlotButton(slotButtonIds.saveA),
        },
        {
            label: words(textKeys.loadA),
            run: () => clickSlotButton(slotButtonIds.loadA),
        },
        separator,
        {
            label: words(textKeys.saveB),
            run: () => clickSlotButton(slotButtonIds.saveB),
        },
        {
            label: words(textKeys.loadB),
            run: () => clickSlotButton(slotButtonIds.loadB),
        },
    ];
}

function populateSelect(select, choices, selectedValue)
{
    const options = choices.map((choice) =>
    {
        const option = El(tags.option, emptyText, choice.label);
        option.value = choice.id;
        return option;
    });
    select.replaceChildren(...options);
    const hasSelected = choices.some((choice) => choice.id === selectedValue);
    if (hasSelected)
    {
        select.value = selectedValue;
    }
    else if (choices.length > numbers.zero)
    {
        select.value = choices[numbers.zero].id;
    }
}

function buildSelectField(labelKey, tipKey, onChange)
{
    const wrapper = El(tags.label, classes.field);
    wrapper.title = words(tipKey);
    const text = El(tags.span, emptyText, words(labelKey));
    const select = El(tags.select, classes.select);
    select.setAttribute(aria.label, words(labelKey));
    select.addEventListener(events.change, () => onChange(select.value));
    wrapper.append(text, select);
    return { wrapper, select };
}

function applyCustomScenario(onApply)
{
    ChooseSetup(setupConfig.defaultValue);
    UpdateSandboxScenario({ customActive: true });
    const current = SandboxScenarioState();
    if (current.includeEditedCard)
    {
        const edited = ActiveEditedCard();
        if (edited && !registries.cards.has(edited.id))
        {
            Notify(words(textKeys.unsavedCardNote, { card: edited.name || edited.id }));
        }
    }
    onApply?.();
}

/** Builds the Scenario Customizer row that sits at the top of Playtest's Sandbox toolbar. */
export function CreateSandboxScenarioRow({ onApply })
{
    const row = El(tags.box, classes.row);

    const slotsButton = El(tags.button, classes.button, words(textKeys.slots));
    slotsButton.type = config.buttonType;
    slotsButton.title = words(textKeys.slotsTip);
    BindMenu(slotsButton, slotMenuItems);

    const slotPill = El(tags.span, classes.pill);

    const classField = buildSelectField(
        textKeys.classLabel,
        textKeys.classTip,
        (classId) =>
        {
            UpdateSandboxScenario({ classId, customActive: true });
            applyCustomScenario(onApply);
        },
    );

    const enemyField = buildSelectField(
        textKeys.enemyLabel,
        textKeys.enemyTip,
        (enemyId) =>
        {
            UpdateSandboxScenario({ enemyId, customActive: true });
            applyCustomScenario(onApply);
        },
    );

    const editedLabel = El(tags.label, classes.check);
    const editedInput = El(tags.input, emptyText);
    editedInput.type = config.checkboxType;
    editedInput.addEventListener(events.change, () =>
    {
        UpdateSandboxScenario({
            includeEditedCard: editedInput.checked,
            customActive: true,
        });
    });
    editedLabel.append(editedInput, El(tags.span, emptyText, words(textKeys.editedCard)));

    const deckChip = El(tags.span, classes.deckChip);
    const deckChipText = El(tags.span, emptyText);
    const deckChipClear = El(tags.button, classes.deckClear, words(textKeys.clearGlyph));
    deckChipClear.type = config.buttonType;
    deckChipClear.title = words(textKeys.clearDeckTip);
    deckChipClear.addEventListener(events.click, () =>
    {
        UpdateSandboxScenario({ pinnedDeckId: null });
    });
    deckChip.append(deckChipText, deckChipClear);
    deckChip.hidden = true;

    const applyButton = El(tags.button, classes.apply, words(textKeys.apply));
    applyButton.type = config.buttonType;
    applyButton.title = words(textKeys.applyTip);
    applyButton.addEventListener(events.click, () => applyCustomScenario(onApply));

    const paint = () =>
    {
        const current = SandboxScenarioState();
        slotPill.textContent = state.abSlots?.activeLabel || words(textKeys.draft);
        populateSelect(classField.select, classChoices(), current.classId);
        populateSelect(enemyField.select, enemyChoices(), current.enemyId);
        editedInput.checked = Boolean(current.includeEditedCard);
        const edited = ActiveEditedCard();
        editedLabel.title = edited
            ? words(textKeys.editedCardTip, { card: edited.name || edited.id })
            : words(textKeys.editedCardNoneTip);
        const pinnedDeck = current.pinnedDeckId
            ? resolveStudioDeck(state, current.pinnedDeckId)
            : null;
        deckChip.hidden = !pinnedDeck;
        if (pinnedDeck)
        {
            deckChipText.textContent = words(textKeys.pinnedDeck, {
                deck: pinnedDeck.name || pinnedDeck.id,
            });
        }
    };

    const onChange = () =>
    {
        if (!row.isConnected)
        {
            document.removeEventListener(config.eventName, onChange);
            return;
        }
        paint();
    };
    document.addEventListener(config.eventName, onChange);

    row.append(
        slotsButton,
        slotPill,
        classField.wrapper,
        enemyField.wrapper,
        editedLabel,
        deckChip,
        applyButton,
    );
    paint();
    return row;
}
