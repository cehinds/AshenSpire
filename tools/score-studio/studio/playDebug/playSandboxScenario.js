// Merged Sandbox scenario customizer UI row inside Playtest's Sandbox toolbar:
// A/B weight slots, Class and Enemy pickers, Include-edited-card toggle, pinned deck chip, Apply.
import config from './playSandboxScenario.json' with { type: 'json' };
import setupConfig from '../playSetup.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { state } from '../studioState.js';
import { registries } from '../studioCore.js';
import { GalleryClasses } from '../galleryClasses.js';
import { ReferenceFight } from '../chargedCosts.js';
import { resolveStudioDeck } from '../../deckCatalog.js';
import { Notify } from '../kit/text.js';
import { ChooseSetup } from '../playSetup.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../kit/dom.js';
import { El } from '../workspace/kit/el.js';
import { BindMenu } from '../workspace/kit/menu.js';
import {
    ActiveEditedCard,
    RollSandboxScenarioSpoils,
    SandboxScenarioState,
    UpdateSandboxScenario,
} from './playSandboxScenarioModel.js';

const {
    classes,
    numbers,
    slotButtonIds,
    textKeys,
    emptyText,
    separator,
} = config;

function words(key, tokens)
{
    return StudioText(`${config.textRoot}${config.textDot}${key}`, tokens);
}

function classChoices()
{
    const fromProject = GalleryClasses();
    if (fromProject.length > numbers.zero)
    {
        return fromProject.map((entry) => ({
            id: entry.id,
            label: entry.name,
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

function encounterChoices()
{
    const list = registries.encounters?.all?.() ?? [];
    return [
        { id: emptyText, label: words(textKeys.singleEnemyOption) },
        ...list.map((entry) => ({
            id: entry.id,
            label: `${entry.name || entry.id} (${(entry.enemies || []).length})`,
        })),
    ];
}

function rangeChoices(min, max)
{
    const items = [];
    for (let value = min; value <= max; value += numbers.one)
    {
        items.push({ id: String(value), label: String(value) });
    }
    return items;
}

function joinIds(list, separator)
{
    return list
        .map((item) => item.id)
        .join(separator);
}

function formatSpoilsParts(spoils)
{
    const itemJoin = config.spoilsItemJoin;
    const parts = [];
    if (spoils.cinders > numbers.zero)
    {
        parts.push(words(textKeys.spoilsCinders, { count: spoils.cinders }));
    }
    if (spoils.cards.length > numbers.zero)
    {
        parts.push(words(textKeys.spoilsCards, { count: spoils.cards.length }));
    }
    if (spoils.relics.length > numbers.zero)
    {
        parts.push(
            words(textKeys.spoilsRelics, { items: joinIds(spoils.relics, itemJoin) }),
        );
    }
    if (spoils.weapons.length > numbers.zero)
    {
        parts.push(
            words(textKeys.spoilsWeapons, { items: joinIds(spoils.weapons, itemJoin) }),
        );
    }
    if (spoils.armors.length > numbers.zero)
    {
        parts.push(
            words(textKeys.spoilsArmors, { items: joinIds(spoils.armors, itemJoin) }),
        );
    }
    if (spoils.flasks > numbers.zero)
    {
        parts.push(words(textKeys.spoilsFlasks, { count: spoils.flasks }));
    }
    if (spoils.xp > numbers.zero)
    {
        parts.push(words(textKeys.spoilsXp, { count: spoils.xp }));
    }
    if (spoils.feats > numbers.zero)
    {
        parts.push(words(textKeys.spoilsFeats, { count: spoils.feats }));
    }
    if (spoils.firedRules.length > numbers.zero)
    {
        parts.push(
            words(textKeys.spoilsRules, { rules: spoils.firedRules.join(itemJoin) }),
        );
    }
    return parts;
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
        const option = El(DomTag.Option, emptyText, choice.label);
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
    const wrapper = El(DomTag.Label, classes.field);
    wrapper.title = words(tipKey);
    const text = El(DomTag.Span, emptyText, words(labelKey));
    const select = El(DomTag.Select, classes.select);
    select.setAttribute(DomAttr.ariaLabel, words(labelKey));
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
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
    const row = El(DomTag.Div, classes.row);

    const slotsButton = El(DomTag.Button, classes.button, words(textKeys.slots));
    slotsButton.type = InputType.button;
    slotsButton.title = words(textKeys.slotsTip);
    BindMenu(slotsButton, slotMenuItems);

    const slotPill = El(DomTag.Span, classes.pill);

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
            UpdateSandboxScenario({ enemyId, encounterId: emptyText, customActive: true });
            applyCustomScenario(onApply);
        },
    );

    const encounterField = buildSelectField(
        textKeys.encounterLabel,
        textKeys.encounterTip,
        (encounterId) =>
        {
            UpdateSandboxScenario({ encounterId, customActive: true });
            applyCustomScenario(onApply);
        },
    );

    const actField = buildSelectField(
        textKeys.actLabel,
        textKeys.actTip,
        (value) => UpdateSandboxScenario({ act: Number(value) || numbers.defaultAct }),
    );

    const floorField = buildSelectField(
        textKeys.floorLabel,
        textKeys.floorTip,
        (value) => UpdateSandboxScenario({ floor: Number(value) || numbers.defaultFloor }),
    );

    const editedLabel = El(DomTag.Label, classes.check);
    const editedInput = El(DomTag.Input, emptyText);
    editedInput.type = InputType.checkbox;
    editedInput.addEventListener(DomEvent.Change, () =>
    {
        UpdateSandboxScenario({
            includeEditedCard: editedInput.checked,
            customActive: true,
        });
    });
    editedLabel.append(editedInput, El(DomTag.Span, emptyText, words(textKeys.editedCard)));

    const deckChip = El(DomTag.Span, classes.deckChip);
    const deckChipText = El(DomTag.Span, emptyText);
    const deckChipClear = El(DomTag.Button, classes.deckClear, words(textKeys.clearGlyph));
    deckChipClear.type = InputType.button;
    deckChipClear.title = words(textKeys.clearDeckTip);
    deckChipClear.addEventListener(DomEvent.Click, () =>
    {
        UpdateSandboxScenario({ pinnedDeckId: null });
    });
    deckChip.append(deckChipText, deckChipClear);
    deckChip.hidden = true;

    const applyButton = El(DomTag.Button, classes.apply, words(textKeys.apply));
    applyButton.type = InputType.button;
    applyButton.title = words(textKeys.applyTip);
    applyButton.addEventListener(DomEvent.Click, () => applyCustomScenario(onApply));

    const spoilsStrip = El(DomTag.Span, classes.spoilsStrip);
    spoilsStrip.hidden = true;

    const spoilsButton = El(DomTag.Button, classes.button, words(textKeys.rollSpoils));
    spoilsButton.type = InputType.button;
    spoilsButton.title = words(textKeys.rollSpoilsTip);
    spoilsButton.addEventListener(DomEvent.Click, () =>
    {
        const rolled = RollSandboxScenarioSpoils();
        const parts = formatSpoilsParts(rolled.spoils);
        spoilsStrip.hidden = false;
        spoilsStrip.textContent = parts.length > numbers.zero
            ? words(textKeys.spoilsSummary, {
                act: rolled.act,
                floor: rolled.floor,
                pool: rolled.pool,
                parts: parts.join(config.spoilsPartJoin),
            })
            : words(textKeys.spoilsEmpty, {
                act: rolled.act,
                floor: rolled.floor,
                pool: rolled.pool,
            });
    });

    const paint = () =>
    {
        const current = SandboxScenarioState();
        slotPill.textContent = state.abSlots?.activeLabel || words(textKeys.draft);
        populateSelect(classField.select, classChoices(), current.classId);
        populateSelect(enemyField.select, enemyChoices(), current.enemyId);
        const actOptions = rangeChoices(numbers.minAct, numbers.maxAct);
        const floorOptions = rangeChoices(numbers.minFloor, numbers.maxFloor);
        const selectedAct = String(current.act || numbers.defaultAct);
        const selectedFloor = String(current.floor || numbers.defaultFloor);
        populateSelect(
            encounterField.select,
            encounterChoices(),
            current.encounterId || emptyText,
        );
        populateSelect(
            actField.select,
            actOptions,
            selectedAct,
        );
        populateSelect(
            floorField.select,
            floorOptions,
            selectedFloor,
        );
        enemyField.select.disabled = Boolean(current.encounterId);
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
        encounterField.wrapper,
        enemyField.wrapper,
        actField.wrapper,
        floorField.wrapper,
        editedLabel,
        deckChip,
        applyButton,
        spoilsButton,
        spoilsStrip,
    );
    paint();
    return row;
}
