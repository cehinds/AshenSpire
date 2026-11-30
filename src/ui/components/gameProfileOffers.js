import { OwnCardRank } from '../../model/cardRank.js';
import { renderCard } from './card.js';
import { renderEquipmentCard } from './equipmentCard.js';
import { renderCollectibleCard } from './collectibleCard.js';
import { RenderRankUpOfferCard } from './rankUpOfferCard.js';
import { MountRewardDoor, ReplaceRewardFoot } from './rewardDoor.js';
import { clearSelection } from './cardSelection.js';
import { openBoundCardInspection } from './cardInspection.js';
import { el as buildElement, button, modalFooter } from '../kit/index.js';
import { t as translate } from '../strings.js';
import { OpenConfirmationModal } from './confirmationModal.js';
import {
    BuildInlineConfirmActions,
    BuildInlineConfirmPanel,
    BuildPickNameList,
    UsesInlineRewardConfirm,
} from './rewardInlineConfirm.js';
import { OfferPicksLeft, IsBonusOption, BonusFreeOffer } from '../../model/gameProfileRewards.js';
import { armouryOpensDeckEditor, noncombatEditing } from '../../model/armouryRules.js';
import { ModalModelFor } from '../models/ModalModel.js';
import { ActivateOnKey, MarkSelected } from '../selection.js';
import { uiConfig } from '../../config/generated/ui.js';

const CARD_KINDS = Object.freeze([
    'combatCards',
    'weaponArts',
]);
const EQUIPMENT_KINDS = Object.freeze([
    'weapons',
    'armor',
]);
const WEAPON_KIND = 'weapons';
const RANK_UP_KIND = 'rankUps';
const RELIC_KIND = 'relics';
const POTION_KIND = 'potions';

const DECK_DESTINATION = 'deck';
const LIBRARY_DESTINATION = 'library';
const REWARD_SURFACE = 'reward';
const GLANCE_LEVEL = 'glance';

const REWARD_OFFERS = uiConfig.components.rewardOffers.components;
const REWARD_IDS = REWARD_OFFERS.ids;
const REWARD_CLASSES = REWARD_OFFERS.classes;
const REWARD_PROPERTIES = REWARD_OFFERS.properties;
const REWARD_BUTTONS = REWARD_OFFERS.buttonOptions;
const REWARD_TEXT = REWARD_OFFERS.textKeys;

const READ_ONLY_FACE_OPTIONS = Object.freeze({
    interactive: false,
    inspection: true,
    actionOwnsTouch: true,
    level: GLANCE_LEVEL,
});
const PICKED_FACE_OPTIONS = Object.freeze({
    inspection: false,
    infoBadge: false,
});
const READ_ONLY_REWARD_FACE_OPTIONS = Object.freeze({
    ...READ_ONLY_FACE_OPTIONS,
    surface: REWARD_SURFACE,
});

const doorPresentationByRun = new WeakMap();

function isCardKind(kind)
{
    return CARD_KINDS.includes(kind);
}

function isEquipmentKind(kind)
{
    return EQUIPMENT_KINDS.includes(kind);
}

function applyRadioRole(
    face,
    label,
    isDisabled,
    onPick,
)
{
    face.setAttribute('role', 'radio');
    face.setAttribute('aria-checked', 'false');
    face.setAttribute('aria-label', label);
    if (isDisabled)
    {
        face.setAttribute('aria-disabled', 'true');
        return;
    }
    face.tabIndex = 0;
    ActivateOnKey(
        face,
        () => onPick(),
        {
            canActivate: (event) => event.target === face,
        },
    );
}

function findOptionDefinition(
    registries,
    activeRun,
    option,
)
{
    if (isCardKind(option.kind))
    {
        return registries.cards.get(option.id);
    }
    switch (option.kind)
    {
        case RANK_UP_KIND:
            return { name: translate('rankUp.name') };
        case RELIC_KIND:
            return registries.relics.get(option.id);
        case POTION_KIND:
            return registries.flasks.get(option.id);
        case WEAPON_KIND:
            return registries.equipment.armaments.find((armament) => armament.id === option.id);
        default:
            return registries.equipment.armour.find((armour) =>
            {
                return armour.id === option.id
                    && armour.classId === activeRun.class;
            });
    }
}

function buildCardOptionFace(
    registries,
    activeRun,
    option,
    optionIndex,
    inspectionOptions = {},
)
{
    const rankFields = OwnCardRank(option) > 0
        ? {
            rank: option.rank,
        }
        : {};
    return renderCard(
        registries,
        {
            cardId: option.id,
            instanceId: `offer:${optionIndex}`,
            upgraded: false,
            ...rankFields,
        },
        {
            rules: activeRun,
            surface: REWARD_SURFACE,
            level: GLANCE_LEVEL,
            actionOwnsTouch: true,
            infoBadge: true,
            only: [],
            ...inspectionOptions,
        },
    );
}

function buildCollectibleOptionFace(
    registries,
    option,
    definition,
)
{
    const collectibleLabel = option.kind === POTION_KIND
        ? 'Potion'
        : 'Relic';
    return renderCollectibleCard(
        registries,
        definition,
        collectibleLabel,
        READ_ONLY_FACE_OPTIONS,
    ).card;
}

function buildOptionFace(
    registries,
    activeRun,
    option,
    optionIndex,
    definition,
    inspectionOptions = {},
)
{
    if (isCardKind(option.kind))
    {
        return buildCardOptionFace(
            registries,
            activeRun,
            option,
            optionIndex,
            inspectionOptions,
        );
    }
    if (option.kind === RANK_UP_KIND)
    {
        return RenderRankUpOfferCard(registries, READ_ONLY_REWARD_FACE_OPTIONS).card;
    }
    if (isEquipmentKind(option.kind))
    {
        return renderEquipmentCard(
            registries,
            definition,
            {
                ...READ_ONLY_REWARD_FACE_OPTIONS,
                ...inspectionOptions,
            },
        ).card;
    }
    return buildCollectibleOptionFace(
        registries,
        option,
        definition,
    );
}

function findOrCreateDoorPresentation(activeRun, offerId)
{
    let presentation = doorPresentationByRun.get(activeRun);
    if (
        !presentation
        || presentation.offerId !== offerId
    )
    {
        presentation = {
            offerId,
            owner: {},
        };
        doorPresentationByRun.set(activeRun, presentation);
    }
    return presentation;
}

function buildChoiceStrip(ariaKey, choiceCount)
{
    const choiceStrip = buildElement('div', {
        class: REWARD_CLASSES.choiceStrip,
        role: 'radiogroup',
        'aria-label': translate(ariaKey),
    });
    choiceStrip.style.setProperty(
        REWARD_PROPERTIES.choiceCount,
        String(choiceCount),
    );
    return choiceStrip;
}

function buildRewardNote(offer, defaultNoteKey)
{
    const hasBonus = offer.options.some((option) => option.bonus);
    const noteKey = hasBonus
        ? REWARD_TEXT.noteBonus
        : defaultNoteKey;
    return buildElement('p', {
        class: REWARD_CLASSES.note,
        text: translate(noteKey, {
            count: offer.takeCount,
        }),
    });
}

function buildStatusLine()
{
    return buildElement('p', {
        class: REWARD_CLASSES.status,
        role: 'alert',
    });
}

function buildConfirmButton()
{
    return button({
        label: translate(REWARD_TEXT.confirm),
        weight: REWARD_BUTTONS.primaryWeight,
        id: REWARD_IDS.confirm,
        className: REWARD_CLASSES.confirm,
        disabled: true,
    });
}

function buildInspectButton()
{
    return button({
        label: translate(REWARD_TEXT.inspect),
        id: REWARD_IDS.inspect,
        disabled: true,
    });
}

function buildSecondaryButtons()
{
    const editDeckButton = button({
        label: translate(REWARD_TEXT.editDeck),
        id: REWARD_IDS.editDeck,
        className: REWARD_CLASSES.editDeck,
    });
    const equipButton = button({
        label: translate(REWARD_TEXT.equipNow),
        id: REWARD_IDS.equipNow,
        className: REWARD_CLASSES.equipNow,
    });
    equipButton.hidden = true;
    const keepButton = button({
        label: translate(REWARD_TEXT.sendToLibrary),
        id: REWARD_IDS.keep,
        className: REWARD_CLASSES.keep,
    });
    editDeckButton.hidden = true;
    keepButton.hidden = true;
    const skipButton = button({
        label: translate(REWARD_TEXT.skip),
        id: REWARD_IDS.skip,
        className: REWARD_CLASSES.skip,
    });
    return {
        editDeckButton,
        equipButton,
        keepButton,
        skipButton,
    };
}

function buildChoiceColumn(optionIndex, isSpent)
{
    const ownedClass = isSpent
        ? ' is-owned'
        : '';
    return buildElement('div', {
        class: `reward-choice-option${ownedClass}`,
        dataset: {
            pickId: String(optionIndex),
        },
    });
}

function readChoiceLabel(option, definition)
{
    return option.bonus
        ? translate('rankUp.bonusLabel', {
            name: definition.name,
        })
        : definition.name;
}

function buildChoiceControl(
    choiceLabel,
    isSpent,
    optionIndex,
)
{
    return button({
        label: choiceLabel,
        disabled: isSpent,
        className: REWARD_CLASSES.choiceButton,
        attrs: {
            type: 'button',
            role: 'radio',
            'aria-checked': 'false',
            dataset: {
                pickId: String(optionIndex),
            },
        },
    });
}

export function RewardDoorCopy(
    offer,
    activeRun,
    settings,
)
{
    const offersCard = offer.options.some((option) => isCardKind(option.kind));
    const noteKey = !offersCard
        ? 'reward.configured.noteItems'
        : !noncombatEditing(activeRun)
        ? 'reward.configured.note'
        : armouryOpensDeckEditor(activeRun, settings)
        ? 'reward.configured.noteArmoury'
        : 'reward.configured.noteNoEditor';
    return {
        aria: offersCard
            ? 'reward.card.aria'
            : 'reward.choice.aria',
        note: noteKey,
    };
}

export function MountGameProfileOffers(appRoot, {
    registries,
    run: activeRun,
    offer,
    title,
    onTake,
    onContinue,
    settings,
    onAddToDeck = null,
    addRefusal = null,
    onEditDeck = null,
    canEditDeck = false,
    deckMax = null,
    onEditEquipment = null,
    canEditEquipment = false,
    spoils = null,
    initialStatus = '',
})
{
    if (isCardPickDoor(offer))
    {
        return mountCardPickDoor(appRoot, {
            registries,
            run: activeRun,
            offer,
            title,
            onTake,
            onContinue,
            settings,
            onAddToDeck,
            addRefusal,
            onEditDeck,
            canEditDeck,
            deckMax,
            onEditEquipment,
            canEditEquipment,
            spoils,
            initialStatus,
        });
    }
    clearSelection();
    const presentation = findOrCreateDoorPresentation(activeRun, offer.id);
    const doorCopy = RewardDoorCopy(
        offer,
        activeRun,
        settings,
    );
    const choiceStrip = buildChoiceStrip(doorCopy.aria, offer.options.length);
    const rewardNote = buildRewardNote(offer, doorCopy.note);
    const statusLine = buildStatusLine();
    const confirmButton = buildConfirmButton();
    const inspectButton = buildInspectButton();
    inspectButton.addEventListener('click', inspectSelectedChoice);
    const {
        editDeckButton,
        equipButton,
        keepButton,
        skipButton,
    } = buildSecondaryButtons();

    let selectedIndex = null;
    let isClaimPending = false;
    let isReviewing = false;
    let isCompleted = false;
    let isAddToDeckMode = false;
    const choices = [];
    const isFaceRadio = !ModalModelFor('reward').showNameButton;

    appendChoices();
    skipButton.addEventListener('click', handleSkipClick);
    confirmButton.addEventListener('click', handleConfirmClick);
    keepButton.addEventListener('click', () => commitPick(takeOptionIfUntaken));
    equipButton.addEventListener('click', () =>
    {
        return commitPick(takeOptionIfUntaken, openEquipmentEditor);
    });
    editDeckButton.addEventListener('click', () =>
    {
        return commitPick(takeOptionIfUntaken, openDeckEditor);
    });
    renderDoor();

    function inspectSelectedChoice()
    {
        if (
            !isClaimPending
            && !isCompleted
            && selectedIndex !== null
        )
        {
            openBoundCardInspection(choices[selectedIndex].face, inspectButton);
        }
    }

    function isOptionSpent(optionIndex)
    {
        if (
            offer.taken.includes(optionIndex)
            || offer.claimed !== null
        )
        {
            return true;
        }
        if (IsBonusOption(offer.options[optionIndex]))
        {
            return false;
        }
        const offerWithoutBonus = BonusFreeOffer(offer);
        return OfferPicksLeft(offerWithoutBonus) < 1;
    }

    function readSelectedKind()
    {
        return offer.options[selectedIndex]?.kind;
    }

    function isCardPicked()
    {
        return selectedIndex !== null
            && isCardKind(readSelectedKind());
    }

    function setFooterButtonsDisabled(isDisabled)
    {
        confirmButton.disabled = isDisabled;
        skipButton.disabled = isDisabled;
        editDeckButton.disabled = isDisabled;
        equipButton.disabled = isDisabled;
        keepButton.disabled = isDisabled;
    }

    function lockForClaim()
    {
        inspectButton.disabled = true;
        choiceStrip.inert = true;
        isClaimPending = true;
        setFooterButtonsDisabled(true);
    }

    function recoverFromClaimFailure(error)
    {
        isClaimPending = false;
        inspectButton.disabled = isCompleted;
        choiceStrip.inert = isCompleted;
        statusLine.textContent = error.message;
        setFooterButtonsDisabled(false);
    }

    function showChoiceColumns(onlyIndex = null)
    {
        for (const column of choiceStrip.children)
        {
            column.hidden = onlyIndex !== null
                && Number(column.dataset.pickId) !== onlyIndex;
        }
    }

    function markChosenChoice()
    {
        for (const [choiceIndex, { face, control }] of choices.entries())
        {
            const isChosen = choiceIndex === selectedIndex;
            MarkSelected(
                face,
                isChosen,
                {
                    className: [
                        REWARD_CLASSES.selected,
                        REWARD_CLASSES.chosen,
                    ],
                    ariaAttribute: isFaceRadio && face.getAttribute('role') === 'radio'
                        ? 'aria-checked'
                        : null,
                },
            );
            MarkSelected(
                control,
                isChosen,
                {
                    className: REWARD_CLASSES.chosen,
                    ariaAttribute: 'aria-checked',
                },
            );
        }
    }

    function selectOption(optionIndex)
    {
        if (
            isClaimPending
            || isReviewing
            || isCompleted
            || isOptionSpent(optionIndex)
        )
        {
            return;
        }

        selectedIndex = optionIndex;
        markChosenChoice();
        confirmButton.disabled = false;
        inspectButton.disabled = false;
        const inspectLabel = translate(REWARD_TEXT.inspectNamed, {
            name: choices[optionIndex].control.textContent,
        });
        inspectButton.setAttribute('aria-label', inspectLabel);
        statusLine.textContent = '';
        updateCardActions();
    }

    function updateCardActions()
    {
        const isCardMode = !!(
            onAddToDeck
            && isCardPicked()
        );
        const hasModeChanged = isCardMode !== isAddToDeckMode;
        isAddToDeckMode = isCardMode;
        inspectButton.hidden = isCardMode;
        editDeckButton.hidden = !(
            isCardMode
            && onEditDeck
            && canEditDeck
        );
        keepButton.hidden = !isCardMode || offer?.source === 'combat';
        const confirmLabelKey = isCardMode
            ? 'reward.configured.addToDeck'
            : REWARD_TEXT.confirm;
        confirmButton.textContent = translate(confirmLabelKey);
        const canBeRefused = isCardMode
            && addRefusal;
        const refusalCode = canBeRefused
            ? addRefusal(selectedIndex)
            : '';
        confirmButton.disabled = !!refusalCode;
        if (refusalCode)
        {
            statusLine.textContent = describeRefusal(refusalCode);
        }
        if (hasModeChanged)
        {
            renderFoot();
        }
    }

    function handleFaceClick(face, optionIndex)
    {
        if (isClaimPending || isCompleted || isReviewing || isOptionSpent(optionIndex))
        {
            return;
        }
        // Owner 2026-11-20: a tap selects; the selected card's (i), a press-and-hold, right-click
        // or I opens its modal.
        selectOption(optionIndex);
    }

    function buildChoiceFace(
        option,
        optionIndex,
        definition,
    )
    {
        const isAcquisition = !!onAddToDeck
            && (isCardKind(option.kind) || isEquipmentKind(option.kind));
        const inspectionOptions = isAcquisition
            ? {
                infoBadge: true,
                inspectionActions: () =>
                {
                    const canTake = !isClaimPending && !isCompleted && !isReviewing
                        && !isOptionSpent(optionIndex);
                    // Owner 2026-11-19: won armour or a won weapon is offered to Equip beside Keep,
                    // as a purchase is.
                    if (!isCardKind(option.kind) && canEquipOffered())
                    {
                        return [
                            {
                                id: 'equip',
                                verb: translate('armoury.picker.act.equip'),
                                enabled: canTake,
                                reason: '',
                            },
                            {
                                id: 'take',
                                verb: translate('shop.buyChoice.keepInventory'),
                                enabled: canTake,
                                reason: '',
                            },
                        ];
                    }
                    if (!isCardKind(option.kind))
                    {
                        return [{
                            id: 'take',
                            verb: translate(REWARD_TEXT.confirm),
                            enabled: canTake,
                            reason: '',
                        }];
                    }
                    const refusal = addRefusal?.(optionIndex);
                    const actions = [
                        {
                            id: 'addToDeck',
                            verb: translate(REWARD_TEXT.addToDeck),
                            enabled: canTake && !refusal,
                            reason: refusal
                                ? describeRefusal(refusal)
                                : '',
                        },
                    ];
                    if (offer?.source !== 'combat')
                    {
                        actions.push({
                            id: 'addToLibrary',
                            verb: translate(REWARD_TEXT.sendToLibrary),
                            enabled: canTake,
                            reason: '',
                        });
                    }
                    return actions;
                },
                commands: {
                    addToDeck: () =>
                    {
                        selectOption(optionIndex);
                        return commitPick(index => onAddToDeck(index));
                    },
                    addToLibrary: () =>
                    {
                        selectOption(optionIndex);
                        return commitPick(takeOptionIfUntaken);
                    },
                    take: () =>
                    {
                        selectOption(optionIndex);
                        return commitPick(takeOptionIfUntaken);
                    },
                    equip: () =>
                    {
                        selectOption(optionIndex);
                        return commitPick(takeOptionIfUntaken, openEquipmentEditor);
                    },
                },
            }
            : {};
        const face = buildOptionFace(
            registries,
            activeRun,
            option,
            optionIndex,
            definition,
            inspectionOptions,
        );
        face.classList.add(REWARD_CLASSES.choiceFace);
        face.dataset.pickId = String(optionIndex);
        return face;
    }

    function appendChoice(option, optionIndex)
    {
        const definition = findOptionDefinition(
            registries,
            activeRun,
            option,
        );
        const isSpent = isOptionSpent(optionIndex);
        const column = buildChoiceColumn(optionIndex, isSpent);
        const face = buildChoiceFace(
            option,
            optionIndex,
            definition,
        );
        if (!isSpent)
        {
            face.addEventListener('click', () =>
            {
                handleFaceClick(face, optionIndex);
            });
        }
        const choiceLabel = readChoiceLabel(option, definition);
        if (isFaceRadio)
        {
            applyRadioRole(
                face,
                choiceLabel,
                isSpent,
                () => handleFaceClick(face, optionIndex),
            );
        }
        const control = buildChoiceControl(
            choiceLabel,
            isSpent,
            optionIndex,
        );
        control.addEventListener('click', () => selectOption(optionIndex));
        column.append(face, control);
        choiceStrip.append(column);
        choices.push({
            face,
            control,
        });
    }

    function appendChoices()
    {
        for (const [optionIndex, option] of offer.options.entries())
        {
            appendChoice(option, optionIndex);
        }
    }

    function resetReviewState()
    {
        isReviewing = false;
        isAddToDeckMode = false;
        for (const [optionIndex, { control }] of choices.entries())
        {
            control.disabled = isOptionSpent(optionIndex);
        }
        equipButton.hidden = true;
        statusLine.textContent = '';
        confirmButton.disabled = selectedIndex === null;
        renderDoor();
    }

    function returnFromReview()
    {
        resetReviewState();
        showChoiceColumns();
        confirmButton.textContent = translate(REWARD_TEXT.confirm);
        skipButton.textContent = translate(REWARD_TEXT.skip);
    }

    function leaveOffer()
    {
        try
        {
            onContinue();
            isCompleted = true;
        }
        catch (error)
        {
            statusLine.textContent = error.message;
        }
    }

    function confirmLeavingWithoutReward()
    {
        OpenConfirmationModal({
            title: translate('reward.leave.question'),
            message: translate('reward.leave.message'),
            confirmLabel: translate('reward.leave.confirm'),
            cancelLabel: translate('reward.leave.take'),
            returnFocusElement: skipButton,
            onConfirm: leaveOffer,
        });
    }

    function handleSkipClick()
    {
        if (
            isClaimPending
            || isCompleted
        )
        {
            return;
        }
        if (isReviewing)
        {
            returnFromReview();
            return;
        }

        const isLeavingWithChoiceOpen = offer.claimed === null
            && !offer.taken.length
            && offer.options.length;
        if (isLeavingWithChoiceOpen)
        {
            confirmLeavingWithoutReward();
            return;
        }
        leaveOffer();
    }

    function remountWithLatestOffer()
    {
        MountGameProfileOffers(appRoot, {
            registries,
            run: activeRun,
            offer,
            title,
            onTake,
            onContinue,
            settings,
            onAddToDeck,
            addRefusal,
            onEditDeck,
            canEditDeck,
            deckMax,
            onEditEquipment,
            canEditEquipment,
            spoils,
        });
    }

    function continueAfterClaim()
    {
        try
        {
            if (
                offer.claimed !== null
                || OfferPicksLeft(offer) < 1
            )
            {
                onContinue();
                isCompleted = true;
            }
            else
            {
                remountWithLatestOffer();
            }
        }
        catch (error)
        {
            recoverFromClaimFailure(error);
        }
    }

    async function commitPick(claimOption, afterClaim = continueAfterClaim)
    {
        if (
            isClaimPending
            || isCompleted
            || selectedIndex === null
        )
        {
            return;
        }
        lockForClaim();
        try
        {
            const updatedOffer = await claimOption(selectedIndex);
            if (updatedOffer?.id === offer.id)
            {
                offer = updatedOffer;
            }
            afterClaim();
        }
        catch (error)
        {
            recoverFromClaimFailure(error);
        }
        finally
        {
            if (
                !isCompleted
                && afterClaim === continueAfterClaim
            )
            {
                isClaimPending = false;
            }
        }
    }

    function takeOptionIfUntaken(optionIndex)
    {
        return offer.taken.includes(optionIndex)
            ? undefined
            : onTake(optionIndex);
    }

    function describeRefusal(refusalCode)
    {
        return refusalCode === 'full'
            ? translate(REWARD_TEXT.deckFull, {
                max: deckMax ?? '',
            })
            : translate(REWARD_TEXT.deckLimit);
    }

    function startReview()
    {
        isReviewing = true;
        for (const { control } of choices)
        {
            control.disabled = true;
        }
        showChoiceColumns(selectedIndex);
        skipButton.textContent = translate(REWARD_TEXT.back);
        confirmButton.textContent = translate(REWARD_TEXT.continue);
        const canEquipSelection = onEditEquipment
            && canEditEquipment
            && isEquipmentKind(readSelectedKind());
        equipButton.hidden = !canEquipSelection;
        renderDoor();
    }

    function handleConfirmClick()
    {
        if (
            isClaimPending
            || isCompleted
            || selectedIndex === null
            || confirmButton.disabled
        )
        {
            return;
        }

        if (isAddToDeckMode)
        {
            return commitPick((optionIndex) => onAddToDeck(optionIndex));
        }

        const hasNothingToReview = !isReviewing
            && !isCardPicked()
            && !isEquipmentKind(readSelectedKind());
        if (hasNothingToReview)
        {
            return commitPick(takeOptionIfUntaken);
        }

        if (!isReviewing)
        {
            startReview();
            return;
        }
        return commitPick(takeOptionIfUntaken);
    }

    function canEquipOffered()
    {
        return !!onEditEquipment && canEditEquipment;
    }

    function openEquipmentEditor()
    {
        return onEditEquipment(selectedIndex, continueAfterClaim);
    }

    function openDeckEditor()
    {
        return onEditDeck(selectedIndex, continueAfterClaim);
    }

    function buildFooter()
    {
        return modalFooter({
            secondary: [
                skipButton,
                inspectButton,
                equipButton,
                editDeckButton,
                keepButton,
            ],
            primary: confirmButton,
            className: REWARD_CLASSES.foot,
            size: 'medium',
        });
    }

    function renderDoor()
    {
        MountRewardDoor(appRoot, {
            owner: presentation.owner,
            title,
            body: [
                spoils,
                rewardNote,
                choiceStrip,
                statusLine,
            ],
            foot: buildFooter(),
        });
    }

    function renderFoot()
    {
        const footer = buildFooter();
        const wasReplaced = ReplaceRewardFoot(
            appRoot,
            presentation.owner,
            footer,
        );
        if (!wasReplaced)
        {
            renderDoor();
        }
    }
}

// Owner 2026-11-18: a door of cards (and, from a won fight, a "Rank up a card" service) is a
// multi-pick door.
// - The rank-up is never a tile in the strip; it is its own step (the rank-up card picker) after
// the cards are resolved.
// An older saved offer that still lists it among the cards is filtered from the strip and routed to
// that step.
// - Up to N cards can be chosen (N = the card picks the offer still allows). The name control or
// inspector action
// toggles that choice in place (the strip is never redrawn); the prompt line counts the picks left.
// - Continue is always live, neutral until all N are chosen, then primary. It opens a confirmation
// listing the cards.
// Its answers are the destination for every chosen card (owner 2026-11-20): Add to deck and Send to
// library side by
// side, or Send to library alone when the deck cannot take them all right now (or the door has no
// deck route).
// A card's own inspection modal answers the same two (plus Edit deck on a one-pick door) and claims
// it in one click.
function isCardPickDoor(offer)
{
    return offer.options.length > 0
        && offer.options.every((option) =>
        {
            return isCardKind(option.kind)
                || option.kind === RANK_UP_KIND;
        });
}

function buildPickPrompt(picksLeft)
{
    return translate(
        picksLeft === 1
            ? 'reward.picks.prompt.one'
            : 'reward.picks.prompt.many',
        {
            count: picksLeft,
        },
    );
}

function buildPickConfirmNote(text)
{
    return buildElement('p', {
        class: REWARD_CLASSES.pickConfirmNote,
        text,
    });
}

function buildUnusedPicksNote(unused)
{
    const unusedKey = unused === 1
        ? REWARD_TEXT.unusedOne
        : REWARD_TEXT.unusedMany;
    return buildPickConfirmNote(translate(unusedKey, {
        count: unused,
    }));
}

function buildPickConfirmCards(faces)
{
    const cardRow = buildElement(
        'div',
        {
            class: REWARD_CLASSES.pickConfirmCards,
        },
        faces,
    );
    cardRow.style.setProperty(REWARD_PROPERTIES.pickCount, String(faces.length));
    return cardRow;
}

// The modal shows the chosen cards as their own faces; the inline panel lists their names.
function buildPickConfirmContent({
    chosenNode,
    unused,
    canDeck,
})
{
    const content = buildElement('div', {
        class: REWARD_CLASSES.pickConfirm,
    });
    if (!chosenNode)
    {
        content.append(buildPickConfirmNote(translate(REWARD_TEXT.picksNone)));
    }
    else
    {
        content.append(chosenNode);
    }
    if (unused > 0)
    {
        content.append(buildUnusedPicksNote(unused));
    }
    if (
        chosenNode
        && !canDeck
    )
    {
        content.append(buildPickConfirmNote(translate(REWARD_TEXT.destinationDeckFull)));
    }
    return content;
}

function mountCardPickDoor(appRoot, doorArgs)
{
    const {
        registries,
        run: activeRun,
        title,
        onTake,
        onContinue,
        onAddToDeck,
        addRefusal,
        onEditDeck,
        canEditDeck,
        deckMax,
        spoils,
        initialStatus,
    } = doorArgs;
    let { offer } = doorArgs;
    clearSelection();
    const presentation = findOrCreateDoorPresentation(activeRun, offer.id);
    const cardIndexes = offer.options.flatMap((option, optionIndex) =>
    {
        return isCardKind(option.kind)
            ? [optionIndex]
            : [];
    });
    const takenCards =
        offer.taken.filter((takenIndex) => isCardKind(offer.options[takenIndex]?.kind)).length;
    const picksAllowed = offer.claimed !== null
        ? 0
        : Math.max(0, Math.min(offer.takeCount, cardIndexes.length) - takenCards);
    const choiceStrip = buildChoiceStrip(REWARD_TEXT.picksAria, cardIndexes.length);
    choiceStrip.setAttribute('role', 'group');
    const promptLine = buildElement('p', {
        class: REWARD_CLASSES.pickPrompt,
        'aria-live': 'polite',
    });
    const statusLine = buildStatusLine();
    statusLine.textContent = initialStatus || '';
    const inlineConfirm = UsesInlineRewardConfirm()
        ? BuildInlineConfirmPanel()
        : null;
    const continueButton = button({
        label: translate(REWARD_TEXT.continue),
        id: REWARD_IDS.confirm,
        className: REWARD_CLASSES.confirm,
    });
    const skipButton = button({
        label: translate(REWARD_TEXT.skip),
        id: REWARD_IDS.skip,
        className: REWARD_CLASSES.skip,
    });
    const isFaceRadio = !ModalModelFor('reward').showNameButton;
    const choices = new Map();
    const selected = new Set();
    let isBusy = false;
    let isCompleted = false;
    let isRankUpDeclined = false;
    let areCardsClaimed = false;

    for (const optionIndex of cardIndexes)
    {
        appendCard(optionIndex);
    }
    skipButton.addEventListener('click', handleSkip);
    continueButton.addEventListener('click', handleContinue);
    MountRewardDoor(appRoot, {
        owner: presentation.owner,
        title,
        body: [
            spoils,
            promptLine,
            choiceStrip,
            inlineConfirm,
            statusLine,
        ].filter(Boolean),
        foot: modalFooter({
            secondary: [skipButton],
            primary: continueButton,
            className: REWARD_CLASSES.foot,
            size: 'medium',
        }),
    });
    // After the mount: the footer marks its primary slot as primary, and Continue is neutral until
    // every pick is made.
    refresh();
    if (picksAllowed < 1)
    {
        // Nothing left to pick (a reload after the cards, or an offer of only the rank-up): go on
        // to the next step.
        queueMicrotask(afterCards);
    }

    function isSpent(optionIndex)
    {
        return offer.taken.includes(optionIndex)
            || offer.claimed !== null
            || picksAllowed < 1;
    }

    function appendCard(optionIndex)
    {
        const option = offer.options[optionIndex];
        const definition = findOptionDefinition(
            registries,
            activeRun,
            option,
        );
        const spent = isSpent(optionIndex);
        const column = buildChoiceColumn(optionIndex, spent);
        const face = buildOptionFace(
            registries,
            activeRun,
            option,
            optionIndex,
            definition,
            {
                infoBadge: true,
                // Owner 2026-11-20: the card's own modal answers where it goes, Add to deck or Send
                // to library side by side;
                // one click claims it (no selection step, no second page).
                inspectionActions: () =>
                {
                    const canTake = !isBusy && !isCompleted && !isSpent(optionIndex);
                    const deckReason = deckRefusalReason(optionIndex);
                    const actions = [
                        {
                            id: 'addToDeck',
                            verb: translate(REWARD_TEXT.addToDeck),
                            enabled: canTake && !deckReason,
                            reason: deckReason,
                        },
                    ];
                    if (offer?.source !== 'combat')
                    {
                        actions.push({
                            id: 'addToLibrary',
                            verb: translate(REWARD_TEXT.sendToLibrary),
                            enabled: canTake,
                            reason: '',
                        });
                    }
                    if (onEditDeck && canEditDeck && picksAllowed === 1)
                    {
                        actions.push({
                            id: 'editDeck',
                            verb: translate(REWARD_TEXT.editDeck),
                            enabled: canTake,
                            reason: '',
                        });
                    }
                    return actions;
                },
                commands: {
                    addToDeck: () => claimFromInspection(optionIndex, 'deck'),
                    addToLibrary: () => claimFromInspection(optionIndex, 'library'),
                    editDeck: () => claimFromInspection(optionIndex, 'edit'),
                },
            },
        );
        face.classList.add(REWARD_CLASSES.choiceFace);
        face.dataset.pickId = String(optionIndex);
        const label = readChoiceLabel(option, definition);
        const control = buildChoiceControl(
            label,
            spent,
            optionIndex,
        );
        control.setAttribute('role', 'checkbox');
        // Owner 2026-11-20: a tap on the face selects it (as the name control does); its (i), a
        // press-and-hold,
        // right-click or I opens the card's modal, whose Add to deck / Send to library claim it in
        // one click.
        if (isFaceRadio)
        {
            applyRadioRole(
                face,
                label,
                spent,
                () => toggle(optionIndex),
            );
            face.setAttribute('role', 'checkbox');
        }
        if (!spent)
        {
            face.addEventListener('click', (event) =>
            {
                if (event.target.closest?.('.card-info-button'))
                {
                    return;
                }
                toggle(optionIndex);
            });
            control.addEventListener('click', () => toggle(optionIndex));
        }
        column.append(face, control);
        choiceStrip.append(column);
        choices.set(optionIndex, {
            face,
            control,
        });
    }

    function toggle(optionIndex)
    {
        if (
            isBusy
            || isCompleted
            || isSpent(optionIndex)
        )
        {
            return;
        }
        statusLine.textContent = '';
        hideInlineConfirm();
        if (selected.has(optionIndex))
        {
            selected.delete(optionIndex);
        }
        else if (selected.size < picksAllowed)
        {
            selected.add(optionIndex);
        }
        else if (picksAllowed === 1)
        {
            // A single pick moves with the tap, like a radio.
            selected.clear();
            selected.add(optionIndex);
        }
        else
        {
            statusLine.textContent = translate(REWARD_TEXT.picksFull, {
                count: picksAllowed,
            });
        }
        refresh();
    }

    function refresh()
    {
        for (const [optionIndex, { face, control }] of choices)
        {
            const isChosen = selected.has(optionIndex);
            MarkSelected(
                face,
                isChosen,
                {
                    className: [
                        REWARD_CLASSES.selected,
                        REWARD_CLASSES.chosen,
                    ],
                    ariaAttribute: isFaceRadio
                        ? 'aria-checked'
                        : null,
                },
            );
            // The inspection light's attributes (cardInspection select()) go with the choice.
            if (isFaceRadio && !isChosen)
            {
                face.removeAttribute('aria-pressed');
                face.removeAttribute('aria-current');
            }
            MarkSelected(
                control,
                isChosen,
                {
                    className: REWARD_CLASSES.chosen,
                    ariaAttribute: 'aria-checked',
                },
            );
        }
        promptLine.textContent = buildPickPrompt(picksAllowed - selected.size);
        // Neutral until every pick is made, then the door's one green (primary) action.
        const isComplete = selected.size >= picksAllowed;
        continueButton.classList.toggle(REWARD_CLASSES.primary, isComplete);
        continueButton.dataset.controlRole = isComplete
            ? 'primary'
            : 'utility';
    }

    function setBusy(isNowBusy)
    {
        isBusy = isNowBusy;
        continueButton.disabled = isNowBusy;
        skipButton.disabled = isNowBusy;
        choiceStrip.inert = isNowBusy;
    }

    function deckRoom()
    {
        return Number.isFinite(deckMax) && Array.isArray(activeRun.deck)
            ? deckMax - activeRun.deck.length
            : Infinity;
    }

    function canAllJoinDeck(picks)
    {
        return !!onAddToDeck
            && picks.length <= deckRoom()
            && picks.every((optionIndex) => !(addRefusal && addRefusal(optionIndex)));
    }

    function deckRefusalReason(optionIndex)
    {
        if (!onAddToDeck)
        {
            return translate(REWARD_TEXT.deckLimit);
        }
        const refusal = addRefusal?.(optionIndex);
        if (refusal === 'full' || deckRoom() < 1)
        {
            return translate(REWARD_TEXT.deckFull, { max: deckMax ?? '' });
        }
        return refusal
            ? translate(REWARD_TEXT.deckLimit)
            : '';
    }

    // One card claimed straight from its inspection modal. When picks are still owed, the door is
    // drawn again from
    // the saved offer (the claimed card spent, any other choice cleared); the last pick goes on to
    // the next step.
    async function claimFromInspection(optionIndex, destination)
    {
        if (isBusy || isCompleted || isSpent(optionIndex))
        {
            return;
        }
        selected.clear();
        selected.add(optionIndex);
        refresh();
        if (picksAllowed > 1)
        {
            setBusy(true);
            try
            {
                adoptOffer(await claimOne(optionIndex, destination === 'deck'));
            }
            catch (error)
            {
                MountGameProfileOffers(appRoot, {
                    ...doorArgs,
                    offer: activeRun.gameProfileRewardOffers?.[offer.id] || offer,
                    initialStatus: error.message,
                });
                return;
            }
            setBusy(false);
            isCompleted = true;
            MountGameProfileOffers(appRoot, {
                ...doorArgs,
                offer: activeRun.gameProfileRewardOffers?.[offer.id] || offer,
            });
            return;
        }
        await claimChosen([optionIndex], destination);
    }

    function handleContinue()
    {
        if (
            isBusy
            || isCompleted
        )
        {
            return;
        }
        if (
            picksAllowed < 1
            || areCardsClaimed
        )
        {
            // Nothing left to claim (or the claim is done and only the exit is being retried).
            afterCards();
            return;
        }
        const picks = [...selected].sort((first, second) => first - second);
        const canDeck = canAllJoinDeck(picks);
        if (inlineConfirm)
        {
            showInlineConfirm(picks, canDeck);
            return;
        }
        openPickConfirmation(picks, canDeck);
    }

    function hideInlineConfirm()
    {
        if (!inlineConfirm)
        {
            return;
        }
        inlineConfirm.hidden = true;
        inlineConfirm.replaceChildren();
    }

    function pickedName(optionIndex)
    {
        const option = offer.options[optionIndex];
        const definition = findOptionDefinition(
            registries,
            activeRun,
            option,
        );
        return definition?.name || option.id;
    }

    // The rewardConfirmStyle "inline" design choice: the same answers, inside the reward panel.
    function showInlineConfirm(picks, canDeck)
    {
        const chosenNode = picks.length
            ? BuildPickNameList(picks.map(pickedName))
            : null;
        const content = buildPickConfirmContent({
            chosenNode,
            unused: picksAllowed - picks.length,
            canDeck,
        });
        const actions = BuildInlineConfirmActions(
            buildPickAnswers(picks, canDeck),
            hideInlineConfirm,
        );
        inlineConfirm.replaceChildren(content, actions);
        inlineConfirm.hidden = false;
        if (!picks.length)
        {
            return;
        }
        inlineConfirm.prepend(buildPickConfirmNote(translate(REWARD_TEXT.picksMessage)));
    }

    // Add to deck and Send to library are the modal's own one-click answers, not a radio group.
    function buildPickAnswers(picks, canDeck)
    {
        const libraryLabel = translate(REWARD_TEXT.sendToLibrary);
        const claimToLibrary = () => claimChosen(picks, LIBRARY_DESTINATION);
        if (!picks.length)
        {
            return {
                confirmLabel: translate(REWARD_TEXT.confirm),
                onConfirm: claimToLibrary,
            };
        }
        if (!canDeck)
        {
            return {
                confirmLabel: libraryLabel,
                onConfirm: claimToLibrary,
            };
        }
        return {
            confirmLabel: translate(REWARD_TEXT.addToDeck),
            onConfirm: () => claimChosen(picks, DECK_DESTINATION),
            alternate: {
                label: libraryLabel,
                onSelect: claimToLibrary,
            },
        };
    }

    function buildPickedFace(optionIndex)
    {
        const option = offer.options[optionIndex];
        const definition = findOptionDefinition(
            registries,
            activeRun,
            option,
        );
        const face = buildOptionFace(
            registries,
            activeRun,
            option,
            optionIndex,
            definition,
            PICKED_FACE_OPTIONS,
        );
        face.classList.add(REWARD_CLASSES.pickConfirmFace);
        return face;
    }

    function openPickConfirmation(picks, canDeck)
    {
        const message = picks.length
            ? translate(REWARD_TEXT.picksMessage)
            : '';
        OpenConfirmationModal({
            title: translate(REWARD_TEXT.picksTitle),
            message,
            contentNode: buildPickConfirmContent({
                chosenNode: picks.length
                    ? buildPickConfirmCards(picks.map(buildPickedFace))
                    : null,
                unused: picksAllowed - picks.length,
                canDeck,
            }),
            ...buildPickAnswers(picks, canDeck),
            cancelLabel: translate(REWARD_TEXT.back),
            returnFocusElement: continueButton,
        });
    }

    function adoptOffer(result)
    {
        if (
            result?.id === offer.id
            && Array.isArray(result.taken)
        )
        {
            offer = result;
        }
    }

    async function claimOne(optionIndex, toDeck)
    {
        if (!toDeck)
        {
            return onTake(optionIndex);
        }
        try
        {
            return await onAddToDeck(optionIndex);
        }
        catch
        {
            // The deck refused this one after all: it stays in the library instead of stalling the
            // claim.
            return onTake(optionIndex);
        }
    }

    async function claimChosen(picks, destination)
    {
        setBusy(true);
        const toDeck = destination === 'deck';
        try
        {
            for (const optionIndex of picks)
            {
                if (!offer.taken.includes(optionIndex))
                {
                    adoptOffer(await claimOne(optionIndex, toDeck));
                }
            }
        }
        catch (error)
        {
            // Cards already claimed stay claimed: draw the door again from the saved offer, with
            // the reason.
            MountGameProfileOffers(appRoot, {
                ...doorArgs,
                offer: activeRun.gameProfileRewardOffers?.[offer.id] || offer,
                initialStatus: error.message,
            });
            return;
        }
        areCardsClaimed = true;
        setBusy(false);
        if (destination === 'edit')
        {
            // The deck editor opens with the card ready; leaving it carries on to the next step.
            onEditDeck(picks[0], afterCards);
            return;
        }
        afterCards();
    }

    function handleSkip()
    {
        if (
            isBusy
            || isCompleted
        )
        {
            return;
        }
        // Skip leaves the cards at once; the danger colour is the warning, not a second modal.
        selected.clear();
        refresh();
        afterCards();
    }

    // The step after the cards: the rank-up card picker when a rank-up is still owed, else the
    // door's own exit.
    function afterCards()
    {
        if (
            isBusy
            || isCompleted
        )
        {
            return;
        }
        const rankUpIndex = isRankUpDeclined
            ? -1
            : offer.options.findIndex((option, optionIndex) =>
            {
                return option.kind === RANK_UP_KIND
                    && !offer.taken.includes(optionIndex);
            });
        if (rankUpIndex < 0)
        {
            finish();
            return;
        }
        setBusy(true);
        Promise.resolve()
            .then(() => onTake(rankUpIndex))
            .then((result) =>
            {
                adoptOffer(result);
                setBusy(false);
                finish();
            }, (error) =>
            {
                setBusy(false);
                if (error?.message)
                {
                    // A failed claim (the save was rolled back) leaves the rank-up open, so
                    // Continue can retry it.
                    statusLine.textContent = error.message;
                    return;
                }
                // The picker was closed without a card: the rank-up is declined and the chain goes
                // on.
                isRankUpDeclined = true;
                finish();
            });
    }

    function finish()
    {
        try
        {
            onContinue();
            isCompleted = true;
            choiceStrip.inert = true;
        }
        catch (error)
        {
            statusLine.textContent = error.message;
        }
    }
}
