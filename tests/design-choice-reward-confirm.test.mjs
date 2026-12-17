// Reward confirmation design choice: "modal" confirms a pick in a window, "inline" in the panel.
// Styles, the card, selectors and expected answers come from tests/fixtures/design-choices.json.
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
import { uiConfig } from '../src/config/generated/ui.js';
import { uiStrings } from '../src/content/generated/uiStrings.js';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/design-choices.json', import.meta.url),
    'utf8',
)).rewardConfirm;
const SELECTORS = FIXTURE.selectors;
const PROFILE = Profile.resolveGameProfile(FIXTURE.profile);
const REGISTRIES = Profile.bindGameProfileRegistries(
    createRegistries(Profile.applyGameProfileToContent(contentBundle, PROFILE)),
    PROFILE,
);

function restoreGlobals(savedGlobals)
{
    for (const [globalName, value] of Object.entries(savedGlobals))
    {
        if (value === undefined)
        {
            delete globalThis[globalName];
            continue;
        }
        globalThis[globalName] = value;
    }
}

function withDom(body)
{
    const { globals } = withKitDom((dom, kitGlobals) => ({
        globals: kitGlobals,
    }));
    const savedGlobals = Object.fromEntries(
        Object.keys(globals).map((globalName) => [
            globalName,
            globalThis[globalName],
        ]),
    );
    Object.assign(globalThis, globals);
    document.documentElement = document.body;
    document.getSelection = () => null;
    try
    {
        body();
    }
    finally
    {
        restoreGlobals(savedGlobals);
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

function oneCardOffer()
{
    return {
        id: FIXTURE.offer.id,
        options: [
            {
                kind: FIXTURE.offer.kind,
                id: FIXTURE.cardId,
            },
        ],
        taken: [],
        claimed: null,
        takeCount: FIXTURE.offer.takeCount,
    };
}

// Mounts a one-card door, picks the card and presses Continue.
function continueWithPick(claims = [])
{
    const app = document.createElement(FIXTURE.appTag);
    document.body.append(app);
    const claim = (optionIndex) => claims.push(optionIndex);
    MountGameProfileOffers(app, {
        registries: REGISTRIES,
        run: {
            ...structuredClone(FIXTURE.run),
            class: FIXTURE.classId,
        },
        offer: oneCardOffer(),
        title: FIXTURE.offer.id,
        onTake: claim,
        onAddToDeck: claim,
        addRefusal: () => '',
        onEditDeck: () =>
        {},
        onContinue: () =>
        {},
        canEditDeck: true,
    });
    app.querySelector(SELECTORS.pick).click();
    app.querySelector(SELECTORS.continue).click();
    return app;
}

function showsMessage(answers)
{
    const message = translate(FIXTURE.messageKey);
    const notes = [...answers.querySelectorAll(SELECTORS.message)];
    return notes.some((note) => note.textContent === message);
}

function isPanelShown(panel)
{
    return !!panel && !panel.hidden;
}

// One runner for each style case: which surface shows, and the answers it must carry.
function checkStyleCase(styleTest, styleCase)
{
    const messages = styleTest.messages;
    const app = continueWithPick();
    const panel = app.querySelector(SELECTORS.inline);
    const modal = document.querySelector(SELECTORS.modal);
    const label = styleCase.style;
    assert.equal(
        isPanelShown(panel),
        styleCase.inlineShown,
        `${label}: ${messages.inline}`,
    );
    assert.equal(
        !!modal,
        styleCase.modalShown,
        `${label}: ${messages.modal}`,
    );
    const answers = styleCase.inlineShown
        ? panel
        : modal;
    for (const answer of styleTest.answers)
    {
        assert.ok(answers.querySelector(answer.selector), `${label}: ${answer.label}`);
    }
    assert.ok(showsMessage(answers), `${label}: ${messages.picksMessage}`);
    document.querySelector(SELECTORS.cancel)?.click();
    app.remove();
}

test(FIXTURE.styleTest.name, () =>
{
    for (const styleCase of FIXTURE.styleTest.cases)
    {
        withStyle(styleCase.style, () => checkStyleCase(FIXTURE.styleTest, styleCase));
    }
});

test(FIXTURE.backTest.name, () =>
{
    withStyle(FIXTURE.backTest.style, () =>
    {
        const claims = [];
        const app = continueWithPick(claims);
        const panel = app.querySelector(SELECTORS.inline);
        const backButton = [...panel.querySelectorAll(SELECTORS.button)]
            .find((answer) => answer.dataset.controlRole === FIXTURE.backRole);
        backButton.click();
        assert.equal(panel.hidden, true);
        assert.deepEqual(claims, []);
        app.remove();
    });
});

test(FIXTURE.textKeyTest.name, () =>
{
    const rowIds = new Set(uiStrings.map((row) => row.id));
    for (const componentName of FIXTURE.textKeyTest.components)
    {
        const textKeys = uiConfig.components[componentName].components.textKeys;
        for (const [keyName, textKey] of Object.entries(textKeys))
        {
            assert.ok(rowIds.has(textKey), `${componentName}.${keyName}: ${textKey}`);
        }
    }
});
