// src/ui/screens/event.js — Unknown-node events (SPEC §5.6, §7.1)
//
// Choices commit through the quest door (engine/quests.js commitEventChoice):
// run effects, then the history row, then the quest completion check. A
// startCombat effect sets run.combatEntered; the orchestrator (main.js)
// launches it after the result text.
//
// A quest chain's step is spoken instead (proposal §7.5): MountEvent hands it
// to the dialogue screen, and only one-off events keep this W1u choice body.
//
// W1u: the event is a choice body on the page. The head names it and says where
// the decision stands; Continue in the foot is shown once a response is taken.

import {
    commitEventChoice,
    choiceAffordable,
    ChoiceUnmetRequirement,
} from '../../engine/quests.js';
import { mountDialogue } from './dialogue.js';
import { scenePainting } from '../components/scenePainting.js';
import { eventChoicesWithHistory } from '../../content/events.js';
import { eventArtAsset } from '../../content/eventArt.js';
import { esc } from '../components/tooltip.js';
import { isEngaged, focusFirst } from '../input.js';
// The fail-closed level rule goes through the framework's adopted door
// (owner ruling; the derivation itself still lives in model/consequence.js).
import { isBindingChoice } from '../../framework/confirmationRule.js';
import { availableEventChoices, questChainForEvent } from '../../model/quests.js';
import { beatArmer } from '../../framework/optionDecision.js';
import { el, modalFooter, prose, options, optionCard, button } from '../kit/index.js';
import { runHudHtml, wireRunHud, RefreshRunHud } from '../components/runHud.js';
import { mountChoiceBody, setChoiceStatus } from '../components/choiceBody.js';
import { eventResponseStatus } from '../models/ChoiceBodyModel.js';
import { t } from '../strings.js';
import { snapshotRunForDiff } from '../../model/runChangeReceipt.js';
import { showRunReceipt } from '../components/whatChangedModal.js';
import { ReceivedItems } from '../../model/receivedItems.js';
import { assetUrl } from '../assetmap.js';

const HUD_PLACE = 'event';
const HUD_HEADER_CLASS = 'map-header room-header';
const PAINTING_SCENE = 'event';
const ART_SOURCES = Object.freeze({
    event: 'event',
    scene: 'scene',
});
const CHOICE_STAGGER_MS = 70;
const FLAG_ON = '1';
const CONTINUE_BUTTON_ID = 'event-continue';
const CHOICES_LIST_ID = 'choices';
const EVENT_CLASSES = Object.freeze({
    screen: 'screen event-screen room-screen',
    door: 'event-door',
    narrative: 'choice-body-narrative event-narrative',
    responses: 'choice-body-responses event-responses',
    choiceList: 'ev-choices',
    choice: 'ev-choice',
    foot: 'choice-foot',
    unmetNote: 'om',
    result: 'as-flavor event-result',
});
const SELECTORS = Object.freeze({
    choices: `#${CHOICES_LIST_ID}`,
    firstChoice: `#${CHOICES_LIST_ID} button`,
    paintingImage: 'img',
    optionBody: '.ob',
    modalFoot: '.modal-foot',
    footButton: '.event-door .modal-foot button',
});
const STATUS_PHASES = Object.freeze({
    resolved: 'resolved',
    limited: 'limited',
});
const UNMET_REASONS = Object.freeze({
    rankableCard: 'rankableCard',
    relicHeld: 'relicHeld',
});
const FOOT_SIZE = 'fill';

function statusLine(responseStatus)
{
    if (responseStatus.phase === STATUS_PHASES.resolved)
    {
        return t('event.status.resolved');
    }
    if (responseStatus.phase === STATUS_PHASES.limited)
    {
        return t('event.status.limited', {
            available: responseStatus.available,
            total: responseStatus.total,
        });
    }
    return t('event.status.choose');
}

function unmetText(unmet)
{
    // Static t() ids, so the text-key check can resolve each one.
    if (unmet === UNMET_REASONS.rankableCard)
    {
        return t('event.noRankableCard');
    }
    if (unmet === UNMET_REASONS.relicHeld)
    {
        return t('event.relicHeld');
    }
    return 'Cannot afford';
}

function remountOptions(eventScreen)
{
    const {
        registries,
        run,
        meta,
        rng,
        eventId,
        onDone,
        hud,
    } = eventScreen;
    return {
        registries,
        run,
        meta,
        rng,
        eventId,
        onDone,
        hud,
    };
}

function remount(eventScreen)
{
    return MountEvent(eventScreen.app, remountOptions(eventScreen));
}

function hudOptions(eventScreen)
{
    return {
        registries: eventScreen.registries,
        run: eventScreen.run,
        meta: eventScreen.meta,
        place: HUD_PLACE,
        headerClass: HUD_HEADER_CLASS,
    };
}

function eventPainting(eventArt)
{
    // The event's own art, large at the top, when it has one; otherwise the scene painting.
    const painting = scenePainting(PAINTING_SCENE);
    if (eventArt)
    {
        painting.querySelector(SELECTORS.paintingImage).src = assetUrl(eventArt);
    }
    painting.dataset.eventArt = eventArt
        ? ART_SOURCES.event
        : ART_SOURCES.scene;
    return painting;
}

function mountDoor(
    screenNode,
    definition,
    continueButton,
)
{
    return mountChoiceBody(screenNode, {
        className: EVENT_CLASSES.door,
        // No "EVENT" eyebrow: the title alone heads the door.
        title: definition.name,
        choices: el(
            'div',
            { class: EVENT_CLASSES.narrative },
            [
                prose(definition.text),
            ],
        ),
        consequences: el(
            'div',
            { class: EVENT_CLASSES.responses },
            options([], { id: CHOICES_LIST_ID, class: EVENT_CLASSES.choiceList }),
        ),
        foot: modalFooter({
            primary: continueButton,
            size: FOOT_SIZE,
            className: EVENT_CLASSES.foot,
        }),
    });
}

function mountScreen(eventScreen, eventArt)
{
    const {
        app,
        hud,
        registries,
        run,
        meta,
    } = eventScreen;
    app.innerHTML = '';
    if (hud)
    {
        app.insertAdjacentHTML('afterbegin', runHudHtml({ ...hudOptions(eventScreen) }));
    }
    const screenNode = el('div', { class: EVENT_CLASSES.screen });
    app.appendChild(screenNode);
    screenNode.appendChild(eventPainting(eventArt));
    eventScreen.door = mountDoor(
        screenNode,
        eventScreen.definition,
        eventScreen.continueButton,
    );
    if (hud)
    {
        wireRunHud(app, {
            ...hud,
            registries,
            run,
            meta,
            remount: () => remount(eventScreen),
        });
    }
}

// The foot (and Continue in it) is taken out of the layout until a response is taken.
function setContinueShown(eventScreen, shown)
{
    const continueButton = eventScreen.continueButton;
    const foot = continueButton.closest(SELECTORS.modalFoot);
    if (foot)
    {
        foot.hidden = !shown;
    }
    continueButton.hidden = !shown;
}

function showResult(eventScreen, text)
{
    // Every armed bar is torn down before the box is emptied: clearing the box
    // does not remove the window-level Escape listener each hold owns.
    const {
        disarmers,
        box,
        continueButton,
    } = eventScreen;
    while (disarmers.length)
    {
        disarmers.pop()();
    }
    box.innerHTML = '';
    box.appendChild(prose(text, { class: EVENT_CLASSES.result }));
    const resolvedStatus = eventResponseStatus(eventScreen.responses, { resolved: true });
    setChoiceStatus(eventScreen.door, statusLine(resolvedStatus));
    continueButton.textContent = eventScreen.run.combatEntered
        ? t('event.continue.combat')
        : t('event.continue');
    continueButton.disabled = false;
    setContinueShown(eventScreen, true);
    if (isEngaged())
    {
        setTimeout(() => focusFirst(SELECTORS.footButton), 0);
    }
}

function refreshHud(eventScreen)
{
    RefreshRunHud(eventScreen.app, {
        ...hudOptions(eventScreen),
        hud: eventScreen.hud,
        remount: () => remount(eventScreen),
    });
}

// Items the choice handed over open the receive modal first; then the
// what-changed receipt opens over the result (an empty diff opens nothing).
function presentReceipt(
    eventScreen,
    choice,
    before,
)
{
    const {
        registries,
        run,
        onItemsReceived,
    } = eventScreen;
    const receipt = (onClose = null) =>
        showRunReceipt({
            run,
            registries,
            before,
            title: eventScreen.definition.name,
            lead: choice.resultText || '',
            onClose,
        });
    const items = onItemsReceived
        ? ReceivedItems(
            registries,
            before,
            run,
        )
        : [];
    if (items.length)
    {
        onItemsReceived(items, {
            receipt,
            release: () =>
            {},
        });
        return;
    }
    receipt();
}

// THE EVENT DOOR (engine/quests.js): effects, then the history row, then the
// quest completion check, shared with the dialogue screen.
function commitChoice(eventScreen, choice)
{
    const {
        registries,
        run,
        rng,
    } = eventScreen;
    const before = snapshotRunForDiff(run);
    commitEventChoice(
        {
            run,
            registries,
            rng,
        },
        { eventId: eventScreen.definition.id, choiceId: choice.id },
    );
    showResult(eventScreen, choice.resultText);
    if (eventScreen.hud)
    {
        refreshHud(eventScreen);
    }
    presentReceipt(
        eventScreen,
        choice,
        before,
    );
}

function buildChoiceCard(
    choice,
    choiceIndex,
    visibleIndex,
)
{
    // No chevron: the hold hint the beat draws is this card's affordance.
    const card = optionCard({
        name: choice.label,
        className: EVENT_CLASSES.choice,
        arrow: false,
    });
    card.dataset.choice = String(choiceIndex);
    card.style.animationDelay = `${visibleIndex * CHOICE_STAGGER_MS}ms`; // staggered entrance
    return card;
}

// Price and binding are content facts of the entry, published whether or not the
// player can take the choice now; only disabling and arming depend on this moment.
function publishChoiceFacts(
    card,
    choice,
    registries,
)
{
    if (choice.requires)
    {
        card.dataset.requires = FLAG_ON;
    }
    const binding = isBindingChoice(choice, registries);
    if (binding)
    {
        card.dataset.binding = FLAG_ON;
    }
    return binding;
}

function disableChoice(card, unmet)
{
    card.disabled = true;
    card.querySelector(SELECTORS.optionBody).appendChild(
        el('span', { class: EVENT_CLASSES.unmetNote, text: unmetText(unmet) }),
    );
}

function armChoice(
    eventScreen,
    card,
    choice,
    binding,
)
{
    // One tap commits (secondbeat.js eventChoice is `tap: true`). The action id
    // stays a literal: tests/confirm-only-destructive.test.mjs reads it here.
    const commit = () => commitChoice(eventScreen, choice);
    eventScreen.disarmers.push(eventScreen.arm(
        card,
        'eventChoice',
        {
            ctx: {
                binding,
            },
            onConfirm: commit,
        },
    ));
}

function recordResponse(
    eventScreen,
    entry,
    binding,
)
{
    const choice = entry.choice;
    const unmet = ChoiceUnmetRequirement(
        choice,
        eventScreen.run,
        eventScreen.registries,
    );
    eventScreen.responses.push({
        index: entry.index,
        affordable: unmet === null,
        priced: !!choice.requires,
        binding,
    });
    return unmet;
}

function addChoice(
    eventScreen,
    entry,
    visibleIndex,
)
{
    const choice = entry.choice;
    const card = buildChoiceCard(
        choice,
        entry.index,
        visibleIndex,
    );
    const binding = publishChoiceFacts(
        card,
        choice,
        eventScreen.registries,
    );
    const unmet = recordResponse(
        eventScreen,
        entry,
        binding,
    );
    if (unmet === null)
    {
        armChoice(
            eventScreen,
            card,
            choice,
            binding,
        );
    }
    else
    {
        disableChoice(card, unmet);
    }
    eventScreen.box.appendChild(card);
}

function createEventScreen(app, eventOptions)
{
    const {
        registries,
        run,
        meta,
        rng,
        eventId,
        onDone,
        hud = null,
    } = eventOptions;
    const definition = registries.events.get(eventId);
    return {
        app,
        registries,
        run,
        meta,
        rng,
        eventId,
        onDone,
        hud,
        onItemsReceived: eventOptions.onItemsReceived,
        definition,
        // THE ONE DOOR: this screen names the action and hands over the commit;
        // `secondbeat.js` rules and `holdconfirm.js` performs.
        arm: beatArmer(meta, registries),
        disarmers: [],
        responses: [],
        box: null,
        door: null,
        continueButton: null,
    };
}

function wireContinue(eventScreen)
{
    const continueButton = eventScreen.continueButton;
    continueButton.addEventListener('click', () =>
    {
        if (!continueButton.disabled)
        {
            eventScreen.onDone();
        }
    });
    setContinueShown(eventScreen, false);
}

export function MountEvent(app, eventOptions)
{
    // `eventOptions`, not `options`: the kit's `options()` helper is imported above.
    const { registries, eventId } = eventOptions;
    // Every quest exchange is spoken: a chain step opens in the dialogue screen.
    if (questChainForEvent(registries.questChains, eventId))
    {
        return mountDialogue(app, eventOptions);
    }
    const eventScreen = createEventScreen(app, eventOptions);
    const eventArt = eventArtAsset(eventScreen.definition);
    eventScreen.continueButton = button({
        label: t('event.continue'),
        weight: 'primary',
        id: CONTINUE_BUTTON_ID,
        disabled: true,
    });
    mountScreen(eventScreen, eventArt);
    eventScreen.box = app.querySelector(SELECTORS.choices);
    const visibleChoices = availableEventChoices(
        eventChoicesWithHistory(eventScreen.definition),
        eventScreen.run,
    );
    visibleChoices.forEach((entry, visibleIndex) =>
        addChoice(
            eventScreen,
            entry,
            visibleIndex,
        )
    );
    setChoiceStatus(eventScreen.door, statusLine(eventResponseStatus(eventScreen.responses)));
    wireContinue(eventScreen);
    // Smart default (keyboard/gamepad): land on the first available choice.
    if (isEngaged())
    {
        setTimeout(() => focusFirst(SELECTORS.firstChoice), 0);
    }
}

/** @deprecated Use MountEvent. */
export const mountEvent = MountEvent;
