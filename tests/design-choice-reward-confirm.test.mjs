// Reward confirmation design choice: "modal" confirms a pick in a window, "inline" in the panel.
// The styles, card and selectors come from tests/fixtures/design-choices.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contentBundle } from '../src/content/index.js';
import { balance } from '../src/content/balance.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import { MountGameProfileOffers } from '../src/ui/components/gameProfileOffers.js';
import { t as translate } from '../src/ui/strings.js';
import { withKitDom } from './helpers/dom.mjs';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/design-choices.json', import.meta.url),
    'utf8',
)).rewardConfirm;
const PROFILE = Profile.resolveGameProfile(FIXTURE.profile);
const REGISTRIES = Profile.bindGameProfileRegistries(
    createRegistries(Profile.applyGameProfileToContent(contentBundle, PROFILE)),
    PROFILE,
);
const PICK_SELECTOR = '.reward-pick';
const CONTINUE_SELECTOR = '#reward-card-confirm';
const CONFIRM_SELECTOR = '.confirmation-confirm';
const ALTERNATE_SELECTOR = '.confirmation-alternate';
const CANCEL_SELECTOR = '.confirmation-cancel';
const MESSAGE_SELECTOR = 'p';
const OFFER_ID = 'design-choice';

function withDom(body)
{
    const { globals } = withKitDom((dom, kitGlobals) => ({ globals: kitGlobals }));
    const before = Object.fromEntries(Object.keys(globals).map((key) => [key, globalThis[key]]));
    Object.assign(globalThis, globals);
    document.documentElement = document.body;
    document.getSelection = () => null;
    try
    {
        body();
    }
    finally
    {
        for (const [key, value] of Object.entries(before))
        {
            if (value === undefined)
            {
                delete globalThis[key];
                continue;
            }
            globalThis[key] = value;
        }
    }
}

function withStyle(style, body)
{
    const before = balance.designChoices[FIXTURE.setting];
    balance.designChoices[FIXTURE.setting] = style;
    try
    {
        withDom(body);
    }
    finally
    {
        balance.designChoices[FIXTURE.setting] = before;
    }
}

// Mounts a one-card door, picks the card and presses Continue.
function continueWithPick(claims = [])
{
    const app = document.createElement('main');
    document.body.append(app);
    const offer = {
        id: OFFER_ID,
        options: [
            {
                kind: 'combatCards',
                id: FIXTURE.cardId,
            },
        ],
        taken: [],
        claimed: null,
        takeCount: 1,
    };
    MountGameProfileOffers(app, {
        registries: REGISTRIES,
        run: {
            class: FIXTURE.classId,
            deck: [],
            cinders: 0,
        },
        offer,
        title: OFFER_ID,
        onTake: (optionIndex) => claims.push(optionIndex),
        onAddToDeck: (optionIndex) => claims.push(optionIndex),
        addRefusal: () => '',
        onEditDeck: () => {},
        onContinue: () => {},
        canEditDeck: true,
    });
    app.querySelector(PICK_SELECTOR).click();
    app.querySelector(CONTINUE_SELECTOR).click();
    return app;
}

function showsMessage(answers)
{
    const message = translate(FIXTURE.messageKey);
    const notes = [...answers.querySelectorAll(MESSAGE_SELECTOR)];
    return notes.some((note) => note.textContent === message);
}

function shownInline(app)
{
    const panel = app.querySelector(FIXTURE.inlineSelector);
    return !!panel && !panel.hidden;
}

test('each confirmation style shows its own confirmation and not the other', () =>
{
    for (const style of FIXTURE.styles)
    {
        withStyle(style, () =>
        {
            const app = continueWithPick();
            const modal = document.querySelector(FIXTURE.modalSelector);
            const isInline = style === FIXTURE.inlineStyle;
            assert.equal(shownInline(app), isInline, `${style}: inline panel`);
            assert.equal(!!modal, !isInline, `${style}: modal`);
            const answers = isInline
                ? app.querySelector(FIXTURE.inlineSelector)
                : modal;
            assert.ok(answers.querySelector(CONFIRM_SELECTOR), `${style}: Add to deck`);
            assert.ok(answers.querySelector(ALTERNATE_SELECTOR), `${style}: Send to library`);
            assert.ok(showsMessage(answers), `${style}: picks message`);
            document.querySelector(CANCEL_SELECTOR)?.click();
            app.remove();
        });
    }
});

test('inline Back hides the panel and leaves nothing claimed', () =>
{
    withStyle(FIXTURE.inlineStyle, () =>
    {
        const claims = [];
        const app = continueWithPick(claims);
        const panel = app.querySelector(FIXTURE.inlineSelector);
        const backButton = [...panel.querySelectorAll('button')]
            .find((answer) => answer.dataset.controlRole === 'exit');
        backButton.click();
        assert.equal(panel.hidden, true);
        assert.deepEqual(claims, []);
        app.remove();
    });
});
