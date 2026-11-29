// src/ui/screens/event.js — Unknown-node events (SPEC §5.6, §7.1)
//
// Choices commit through the quest door (engine/quests.js commitEventChoice):
// run effects, then the history row, then the quest completion check. A
// startCombat effect sets run.combatEntered; the orchestrator (main.js)
// launches it after the result text.
//
// A quest chain's step is spoken instead (proposal §7.5): mountEvent hands it
// to the dialogue screen, and only one-off events keep this W1u choice body.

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

export function mountEvent(app, opts)
{
    // `opts`, not `options`: the kit's `options()` list helper is imported above,
    // and a parameter named `options` shadowed it — the mount threw
    // "options is not a function" at the responses slot below.
    const {
        registries,
        run,
        meta,
        rng,
        eventId,
        onDone,
        hud = null,
    } = opts;
    // Every quest exchange is spoken: a chain step opens in the dialogue screen
    // with its speaker, and its responses commit through the same door below.
    if (questChainForEvent(registries.questChains, eventId))
    {
        return mountDialogue(app, opts);
    }
    const def = registries.events.get(eventId);
    const eventArt = eventArtAsset(def);
    // THE ONE DOOR. This screen no longer knows what a hold is, what the dial
    // says, or which choices deserve one — it names the action and hands over the
    // commit. `secondbeat.js` rules; `holdconfirm.js` performs. That is the whole
    // point of tonight: `armHold` used to have exactly one caller and it was this
    // line, which is how "same with ending turn" was lost.
    const arm = beatArmer(meta, registries);
    const disarmers = [];

    // `min(420px, 100%)`, NOT `420px` — Sten, 2026-08-14, on Marina's axisfit
    // ruling (event rows 15-18px, DEFECT, dated 2026-08-16). The bare 420 was a
    // desk width the narrow container never granted: `.screen`'s content box is
    // 385 local px at 390x844, so the centred column stuck 18px past the
    // scrollport's end edge (15 at 360x640, 17 at 412x915 — measured at 929b6ea
    // by tools/axisfit.mjs; these were the only red rows on this screen). The px
    // half is LAWFUL — a choice column's width is box geometry and answers to no
    // text setting (Law 4 clause 3) — the defect was the missing bound, so the
    // bound is what the fix adds (Law 2: named container, proven inside it).
    // The bars inside stretch to the column; their `min-height: var(--tap-floor)`
    // (button.ev-choice, ui.css) is untouched, so nothing shrinks under 44.
    //
    // W1u — THE EVENT IS A CHOICE BODY ON THE PAGE. The head names it and says
    // where the decision stands ({Status}); the body is the authored narrative
    // beside the responses (side by side wide, stacked narrow); the foot holds
    // Continue, which is allowed once a response is taken. It stands on the page
    // rather than over one, and it has no close control: a decision has no way
    // out but a response.
    const status = (s) => (s.phase === 'resolved'
        ? t('event.status.resolved')
        : s.phase === 'limited'
        ? t('event.status.limited', { available: s.available, total: s.total })
        : t('event.status.choose'));
    const cont = button({
        label: t('event.continue'),
        weight: 'primary',
        id: 'event-continue',
        disabled: true,
    });
    app.innerHTML = '';
    if (hud)
    {
        app.insertAdjacentHTML(
            'afterbegin',
            runHudHtml({
                registries,
                run,
                meta,
                place: 'event',
                headerClass: 'map-header room-header',
            }),
        );
    }
    const screen = el('div', { class: 'screen event-screen room-screen' });
    app.appendChild(screen);
    // The image is the event's own art when it has one, large at the top (owner, 2026-11-17: at least half the
    // height); otherwise the event scene painting. The body no longer repeats it in a small art well.
    const painting = scenePainting('event');
    if (eventArt)
    {
        painting.querySelector('img').src = assetUrl(eventArt);
    }
    painting.dataset.eventArt = eventArt
        ? 'event'
        : 'scene';
    screen.appendChild(painting);
    const door = mountChoiceBody(screen, {
        className: 'event-door',
        // No "EVENT" eyebrow (owner, 2026-11-17): the title alone heads the door.
        title: def.name,
        choices: el(
            'div',
            { class: 'choice-body-narrative event-narrative' },
            [
                prose(def.text),
            ],
        ),
        consequences: el(
            'div',
            { class: 'choice-body-responses event-responses' },
            options([], { id: 'choices', class: 'ev-choices' }),
        ),
        foot: modalFooter({
            primary: cont,
            size: 'fill',
            className: 'choice-foot',
        }),
    });
    if (hud)
    {
        wireRunHud(app, {
            ...hud,
            registries,
            run,
            meta,
            remount: () => mountEvent(app, {
                registries,
                run,
                meta,
                rng,
                eventId,
                onDone,
                hud,
            }),
        });
    }

    const box = app.querySelector('#choices');
    const visibleChoices = availableEventChoices(eventChoicesWithHistory(def), run);
    // What each response is (priced, binding) and whether it can be taken now —
    // the facts the head's {Status} projects. Collected while the bars are built,
    // from the same predicates that build them.
    const responses = [];
    visibleChoices.forEach(({ choice, index: i }, visibleIndex) =>
    {
        // Each choice is the kit's OptionCard: its label is the title; a price
        // or a binding consequence rides as data the instruments read.
        // No chevron: the hold hint the beat draws IS this card's affordance.
        const btn = optionCard({
            name: choice.label,
            className: 'ev-choice',
            arrow: false,
        });
        // `style.fontSize = '13px'` was here, and it was Law 4 clause 1 backwards:
        // a px label does NOT answer the Text size control, while `.subtle`'s
        // `padding: 0.6rem` meant the BOX did. Text that will not grow inside a box
        // that will. The size now lives in the stylesheet in rem, where the one
        // question it answers is "how big is a letter".
        btn.dataset.choice = String(i);
        btn.style.animationDelay = `${visibleIndex * 70}ms`; // staggered entrance
        // A PRICE IS A CONTENT FACT AND THE SCREEN PUBLISHES IT, whether or not the
        // player can pay today. Vira's finding, and it is my own sentence back at
        // me — latent is not fixed.
        //
        // The lockout property is "a player who cannot perform a hold can still
        // leave every event screen", and that has to hold at EVERY purse. My
        // instrument was reading `disabled`, which is a fact about ONE MOUNTED
        // STATE: `meets()` below disables only an UNAFFORDABLE requirement, and
        // `balance.startingCinders` is 0, so the sweep mounts poor and the two
        // predicates happen to agree. They agreed via a number in balance.js that
        // nothing tied to them. Raise the purse and they diverge on three choices
        // (weepingPilgrim, sleepingSmith, merchantsGhost) — no verdict moved, which
        // is luck, not a guarantee.
        //
        // So the fact goes on the element, like `data-binding` beside it: a door
        // behind a price is not a door you can count on, at any purse, and the
        // instrument reads that off the screen instead of re-deriving it.
        // ---- BOTH CONTENT FACTS ARE WRITTEN HERE, ABOVE THE BRANCH, and the second
        // one is Vira handing me my own sentence back a second time: LATENT IS NOT
        // FIXED. I hoisted `data-requires` out of the affordability branch and
        // walked straight past its neighbour three lines below, in the same
        // function. `data-binding` was set only inside the AFFORDABLE branch, so an
        // unaffordable binding choice published NO `data-binding` — the screen
        // saying "not binding" about a choice that is.
        //
        // It changes nothing today: she checked rather than assumed, and the
        // priced-and-binding overlap is EMPTY across all 54 shipped choices; the
        // free-door test was safe regardless, because such a bar carries
        // `data-requires`. It is still the same defect, and the reason it is worth
        // the hoist is her breadcrumb, which I am keeping verbatim:
        //
        //   WHEN A FACT MOVES FROM A MODULE ONTO A SCREEN, ASK AT WHAT MOMENT IT IS
        //   WRITTEN. A `data-` attribute set inside a conditional branch is a STATE
        //   FACT WEARING A CONTENT FACT'S CLOTHES.
        //
        // So: whether this choice is priced, and whether it binds, are properties of
        // the ENTRY and are published unconditionally. What stays inside the branch
        // is only what is genuinely about this moment — the disabling, and the
        // arming of a gesture on a button nobody can press.
        if (choice.requires)
        {
            btn.dataset.requires = '1';
        }
        // WHICH BARS BIND IS DERIVED, never listed. `isBindingChoice` reads this
        // choice's own ops and the cards they name; author a twenty-first event with
        // a curse in it and the hold is already there.
        const binding = isBindingChoice(choice, registries);
        if (binding)
        {
            btn.dataset.binding = '1';
        }
        const unmet = ChoiceUnmetRequirement(
            choice,
            run,
            registries,
        );
        const affordable = unmet === null;
        responses.push({
            index: i,
            affordable,
            priced: !!choice.requires,
            binding,
        });

        if (!affordable)
        {
            btn.disabled = true;
            btn.querySelector('.ob').appendChild(
                el('span', {
                    class: 'om',
                    text: unmet === 'rankableCard'
                        ? t('event.noRankableCard')
                        : unmet === 'relicHeld'
                        ? t('event.relicHeld')
                        : 'Cannot afford',
                }),
            );
        }
        else
        {
            // THE EVENT DOOR (engine/quests.js): effects, then the history row, then
            // the quest completion check — one writer for all three, shared with the
            // dialogue screen.
            const commit = () =>
            {
                const before = snapshotRunForDiff(run);
                commitEventChoice(
                    {
                        run,
                        registries,
                        rng,
                    },
                    { eventId: def.id, choiceId: choice.id },
                );
                showResult(choice.resultText);
                // The header shows the cinders and HP the choice just paid or took, on this same screen.
                if (hud)
                {
                    RefreshRunHud(app, {
                        registries,
                        run,
                        meta,
                        place: 'event',
                        headerClass: 'map-header room-header',
                        hud,
                        remount: () =>
                            mountEvent(app, {
                                registries,
                                run,
                                meta,
                                rng,
                                eventId,
                                onDone,
                                hud,
                            }),
                    });
                }
                // A card, armament or relic the choice handed over opens the shop's receive modal first (playtest 2026-11-17
                // item 41); then the what-changed receipt over the result (a pure flavour choice, an empty diff, opens nothing).
                // `receipt(onClose)` reports whether it opened; `release` is this screen's own cleanup before the host leaves it.
                const receipt = (onClose = null) =>
                    showRunReceipt({
                        run,
                        registries,
                        before,
                        title: def.name,
                        lead: choice.resultText || '',
                        onClose,
                    });
                const items = opts.onItemsReceived
                    ? ReceivedItems(
                        registries,
                        before,
                        run,
                    )
                    : [];
                if (items.length)
                {
                    opts.onItemsReceived(items, {
                        receipt,
                        release: () =>
                        {},
                    });
                }
                else
                {
                    receipt();
                }
            };
            // A choice commits on one tap (the eventChoice row in model/secondbeat.js
            // says `tap: true`; owner, 2026-11-14). Whether a choice binds is still a
            // characteristic derived from its ops (model/consequence.js) and rides in
            // the ctx so the audit record keeps it; it no longer picks a hold.
            disarmers.push(arm(
                btn,
                'eventChoice',
                {
                    ctx: {
                        binding,
                    },
                    onConfirm: commit,
                },
            ));
        }
        box.appendChild(btn);
    });
    setChoiceStatus(door, status(eventResponseStatus(responses)));
    // Continue appears only once a response is taken (owner, 2026-11-17: no always-visible disabled Continue and no
    // "Choose a response first." hint); until then the foot is empty and the responses are the only way on.
    cont.addEventListener('click', () =>
    {
        if (!cont.disabled)
        {
            onDone();
        }
    });
    setContinueShown(false);

    // Smart default (keyboard/gamepad): land on the first available choice.
    if (isEngaged())
    {
        setTimeout(() => focusFirst('#choices button'), 0);
    }

    // The foot (and Continue in it) is taken out of the layout until a response is taken.
    function setContinueShown(shown)
    {
        const foot = cont.closest('.modal-foot');
        if (foot)
        {
            foot.hidden = !shown;
        }
        cont.hidden = !shown;
    }

    function showResult(text)
    {
        // Every armed bar is torn down before the box is emptied. `box.innerHTML =
        // ''` drops the buttons but NOT the window-level Escape listener each hold
        // owns, and a listener outliving its button is exactly the leak #22 was
        // about — one screen's worth is nothing, thirteen floors of it is not.
        while (disarmers.length)
        {
            disarmers.pop()();
        }
        box.innerHTML = '';
        // The result reads as the decision's own sentence, in the responses slot;
        // the way on is the foot's primary, now allowed.
        box.appendChild(prose(text, { class: 'as-flavor event-result' }));
        setChoiceStatus(door, status(eventResponseStatus(responses, { resolved: true })));
        cont.textContent = run.combatEntered
            ? t('event.continue.combat')
            : t('event.continue');
        cont.disabled = false;
        setContinueShown(true);
        if (isEngaged())
        {
            setTimeout(() => focusFirst('.event-door .modal-foot button'), 0);
        }
    }
}
