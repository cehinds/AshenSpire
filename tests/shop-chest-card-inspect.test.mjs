import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { FillTemplate, LoadTestFixture } from './helpers/testFixture.mjs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { gameProfileShopStock } from '../src/model/gameProfileRewards.js';
import { mountConfiguredShop } from '../src/ui/screens/shop.js';
import { MountGameProfileOffers } from '../src/ui/components/gameProfileOffers.js';
import { clearSelection } from '../src/ui/components/cardSelection.js';
import { renderCard } from '../src/ui/components/card.js';
import { CONFIRMATION_INPUT_SHIELD_MS } from '../src/ui/components/confirmationModal.js';

// Merchant thumbnails and reward choices open the shared contextual inspector.
const FIXTURE = LoadTestFixture('shop-chest-card-inspect.json');
const SELECTORS = FIXTURE.selectors;
const EVENTS = FIXTURE.events;
const SHOP = FIXTURE.shop;
const CHEST = FIXTURE.chest;
const profile = resolveGameProfile(FIXTURE.profile);
const registries = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);

function shelfSelector(kind)
{
    return FillTemplate(SELECTORS.shelf, { kind });
}

function actSelector(act)
{
    return FillTemplate(SELECTORS.act, { act });
}

function restoreGlobals(saved)
{
    clearSelection();
    for (const [key, value] of Object.entries(saved))
    {
        if (value === undefined)
        {
            delete globalThis[key];
            continue;
        }
        globalThis[key] = value;
    }
}

function withGlobalDom(body)
{
    const { dom, globals } = withKitDom((kitDom, kitGlobals) => ({
        dom: kitDom,
        globals: kitGlobals,
    }));
    const saved = Object.fromEntries(Object.keys(globals).map((key) => [key, globalThis[key]]));
    Object.assign(globalThis, globals);
    dom.document.documentElement = dom.document.body;
    dom.document.getSelection = () => null;
    let pending = null;
    try
    {
        const result = body(dom);
        if (result?.then)
        {
            pending = result;
            return result.finally(() => restoreGlobals(saved));
        }
        return result;
    }
    finally
    {
        if (!pending)
        {
            restoreGlobals(saved);
        }
    }
}

const modal = () => document.querySelector(SELECTORS.inspectionModal);
const closeInspection = () => modal().querySelector(SELECTORS.inspectionBack).click();
const confirmReview = () => document.querySelector(SELECTORS.confirm).click();

function keyDown(node)
{
    node.dispatchEvent(new Event(EVENTS.keyDown, {
        key: FIXTURE.activationKey,
        bubbles: true,
        cancelable: true,
    }));
}

function tap(face)
{
    face.dispatchEvent(new Event(EVENTS.pointerDown, {
        pointerType: FIXTURE.touchPointer,
        bubbles: true,
    }));
    face.click();
}

// A reward face tap selects; the selected card's (i) opens its modal.
function inspect(face)
{
    tap(face);
    face.querySelector(SELECTORS.infoButton).click();
}

function mountApp()
{
    const app = document.createElement('main');
    app.id = FIXTURE.appId;
    document.body.append(app);
    return app;
}

function shopStock(cinders)
{
    const run = createRunState({
        seed: SHOP.seed,
        classId: SHOP.classId,
        registries,
    });
    const rng = createRng(SHOP.seed);
    run.cinders = cinders;
    const offer = gameProfileShopStock(
        registries,
        run,
        rng,
        { shopId: SHOP.shopId },
    );
    return { run, offer };
}

function mountShop(kind = SHOP.cardKind, cinders = SHOP.richPurse)
{
    const { run, offer } = shopStock(cinders);
    const app = mountApp();
    const taken = [];
    const sold = [];
    mountConfiguredShop(app, {
        registries,
        run,
        offer,
        meta: {
            settings: {},
        },
        onTake: (...args) => taken.push(args),
        onSell: (...args) => sold.push(args),
        onLeave()
        {
        },
    });
    const shelf = app.querySelector(shelfSelector(kind));
    return {
        app,
        shelf,
        rows: [...shelf.querySelectorAll(SELECTORS.offer)],
        offer,
        taken,
        sold,
    };
}

function cardOptions(offer)
{
    return offer.options.filter((option) => option.kind === SHOP.cardKind);
}

function armBrowserClicks()
{
    // The inspector presses the row's armed Buy with element.click(), which a browser sends
    // with detail 0.
    for (const control of document.querySelectorAll(SELECTORS.rowBuy))
    {
        control.click = function browserClick()
        {
            this.dispatchEvent(new Event(EVENTS.click, {
                bubbles: true,
                detail: 0,
            }));
        };
    }
}

function assertThumbnailMatchesFace(row, cardId)
{
    assert.equal(row.querySelector(SELECTORS.infoButton), null);
    const face = renderCard(
        registries,
        {
            cardId,
            instanceId: FIXTURE.referenceInstanceId,
            upgraded: false,
        },
        { inspection: false },
    );
    const artSource = (node) =>
        node.querySelector(SELECTORS.art)?.getAttribute(FIXTURE.artSourceAttribute);
    assert.equal(artSource(row), artSource(face));
    const layerCount = (node) => node.querySelectorAll(SELECTORS.artLayer).length;
    assert.equal(
        layerCount(row),
        layerCount(face),
        'all object/effect layers survive',
    );
    assert.equal(
        row.querySelector(SELECTORS.thumbnailCard),
        null,
        'no miniature card text',
    );
}

function assertRowInspection(row, cardId)
{
    const thumb = row.querySelector(SELECTORS.thumbnail);
    row.querySelector(SELECTORS.offerDetails).click();
    const dialog = modal();
    assert.ok(dialog, 'row text opens the shared inspector');
    const shownId = dialog.querySelector(SELECTORS.inspectedCard)?.dataset.cardId;
    assert.equal(
        shownId,
        cardId,
        "it shows that row's card",
    );
    assert.ok(dialog.querySelector(actSelector(FIXTURE.acts.buy)), 'Buy is offered');
    dialog.querySelector(SELECTORS.inspectionBack).click();
    assert.equal(modal(), null);
    assert.equal(
        document.activeElement,
        thumb,
        'closing returns focus to the thumbnail',
    );
    thumb.click();
    assert.ok(modal(), 'thumbnail reopens the same reading');
    modal().querySelector(SELECTORS.modalClose).click();
    assert.ok(thumb.querySelector(SELECTORS.art), 'thumbnail keeps its artwork');
}

test('shop card thumbnails preserve complete artwork without a separate info button', () =>
    withGlobalDom(() =>
    {
        const { rows, offer } = mountShop(SHOP.cardKind);
        const cards = cardOptions(offer);
        assert.ok(rows.length > 0, 'the stock has card offers');
        rows.forEach((row, index) => assertThumbnailMatchesFace(row, cards[index].id));
    }));

test('non-card shop offers get no (i)', () =>
    withGlobalDom(() =>
    {
        const { app } = mountShop(SHOP.cardKind);
        for (const kind of FIXTURE.nonCardKinds)
        {
            const shelf = app.querySelector(shelfSelector(kind));
            if (!shelf)
            {
                continue;
            }
            assert.equal(
                shelf.querySelectorAll(SELECTORS.infoButton).length,
                0,
                kind,
            );
        }
    }));

test('row text and thumbnail repeatedly open the card inspector without buying', () =>
    withGlobalDom(() =>
    {
        const {
            rows,
            offer,
            taken,
        } = mountShop(SHOP.cardKind);
        const cardIds = cardOptions(offer).map((option) => option.id);
        rows.forEach((row, index) => assertRowInspection(row, cardIds[index]));
        assert.deepEqual(
            taken,
            [],
            'inspecting never buys',
        );
        // No buy review is opened either: nothing but the inspector appeared.
        assert.equal(document.querySelector(SELECTORS.buyReview), null);
    }));

test('armament and collectible rows inspect with Back and Buy', () =>
    withGlobalDom(() =>
    {
        const { app, taken } = mountShop();
        for (const kind of FIXTURE.inspectableKinds)
        {
            for (const row of app.querySelectorAll(`${shelfSelector(kind)} ${SELECTORS.offer}`))
            {
                row.querySelector(SELECTORS.offerDetails).click();
                assert.ok(modal(), kind);
                assert.ok(
                    modal().querySelector(actSelector(FIXTURE.acts.buy)),
                    `${kind} offers Buy`,
                );
                closeInspection();
            }
        }
        assert.deepEqual(taken, []);
    }));

test('inspector Buy forwards one guarded row purchase through the buy review, and row Buy never inspects', () =>
    withGlobalDom(async () =>
    {
        const { rows, taken } = mountShop();
        armBrowserClicks();
        rows[0].querySelector(SELECTORS.thumbnail).click();
        modal().querySelector(actSelector(FIXTURE.acts.buy)).click();
        assert.equal(modal(), null);
        assert.equal(
            taken.length,
            0,
            'Buy asks before it spends',
        );
        confirmReview();
        assert.equal(taken.length, 1);
        rows[1].querySelector(SELECTORS.rowBuy).click();
        assert.equal(taken.length, 1);
        confirmReview();
        assert.equal(taken.length, 2);
        assert.equal(modal(), null);
        // The review's focus timer and input shield run before the kit DOM's globals go away.
        const settleMs = CONFIRMATION_INPUT_SHIELD_MS + FIXTURE.shieldSlackMs;
        await new Promise((resolve) => setTimeout(resolve, settleMs));
    }));

test('unaffordable and newly disabled merchant actions cannot buy from inspection', () =>
    withGlobalDom(() =>
    {
        const { rows, taken } = mountShop(SHOP.cardKind, SHOP.emptyPurse);
        rows[0].querySelector(SELECTORS.thumbnail).click();
        const buy = modal().querySelector(actSelector(FIXTURE.acts.buy));
        assert.equal(buy.disabled, true);
        const reason = modal().querySelector(SELECTORS.actionReason)?.textContent;
        assert.ok(reason, 'disabled Buy explains why');
        buy.click();
        assert.deepEqual(taken, []);
        closeInspection();
    }));

test('merchant inspection rereads the live row disabled state before committing', () =>
    withGlobalDom(() =>
    {
        const { rows, taken } = mountShop();
        rows[0].querySelector(SELECTORS.thumbnail).click();
        rows[0].querySelector(SELECTORS.rowBuy).disabled = true;
        const buy = modal().querySelector(actSelector(FIXTURE.acts.buy));
        buy.click();
        assert.equal(buy.disabled, true);
        assert.deepEqual(taken, []);
        closeInspection();
    }));

test('merchant keyboard activation opens inspection', () =>
    withGlobalDom(() =>
    {
        const { rows, taken } = mountShop();
        keyDown(rows[0]);
        assert.ok(modal());
        closeInspection();
        keyDown(rows[0].querySelector(SELECTORS.rowBuy));
        assert.equal(modal(), null);
        assert.deepEqual(taken, []);
    }));

// Chest and treasure card picks inspect before taking a card.
function mountChest()
{
    const app = mountApp();
    const run = structuredClone(CHEST.run);
    const ids = CHEST.cardIds;
    const claims = [];
    const offer = {
        id: CHEST.offerId,
        options: ids.map((id) => ({
            kind: SHOP.cardKind,
            id,
        })),
        taken: [],
        claimed: null,
        takeCount: CHEST.takeCount,
    };
    const claim = (destination) => (index) =>
    {
        claims.push([destination, index]);
        offer.taken.push(index);
        offer.claimed = index;
    };
    MountGameProfileOffers(app, {
        registries,
        run,
        offer,
        title: CHEST.title,
        onTake: claim(CHEST.commits[1].destination),
        onContinue()
        {
        },
        onAddToDeck: claim(CHEST.commits[0].destination),
    });
    return {
        faces: [...app.querySelectorAll(SELECTORS.choiceFace)],
        ids,
        claims,
    };
}

const chosen = (faces) => faces.map((face) => face.classList.contains(FIXTURE.chosenClass));
const onlyChosen = (faces, index) => faces.map((face, at) => at === index);

// The card's own modal answers where it goes, Add to deck or Send to library, one click.
test('a chest card tap selects it and shows its (i); the (i) opens Add to deck and Send to library without claiming', () =>
    withGlobalDom(() =>
    {
        const {
            faces,
            ids,
            claims,
        } = mountChest();
        const picked = CHEST.pickedIndex;
        assert.equal(faces.length, ids.length);
        assert.deepEqual(chosen(faces), faces.map(() => false));
        tap(faces[picked]);
        assert.equal(
            modal(),
            null,
            'a tap never opens the modal',
        );
        assert.deepEqual(
            chosen(faces),
            onlyChosen(faces, picked),
            'the tap chose the card',
        );
        faces[picked].querySelector(SELECTORS.infoButton).click();
        const shownId = modal().querySelector(SELECTORS.inspectedCard)?.dataset.cardId;
        assert.equal(shownId, ids[picked]);
        const acts = [...modal().querySelectorAll(SELECTORS.inspectionAct)];
        assert.deepEqual(acts.map((node) => node.textContent).sort(), [...CHEST.actLabels].sort());
        closeInspection();
        assert.deepEqual(
            chosen(faces),
            onlyChosen(faces, picked),
            'Back keeps the pick',
        );
        assert.deepEqual(
            claims,
            [],
            'Back claims nothing',
        );
    }));

for (const { act, destination } of CHEST.commits)
{
    // The claim reaches the host synchronously on the click (the DOM helper is synchronous).
    test(`chest ${act} claims that card exactly once in one click`, () =>
        withGlobalDom(() =>
        {
            const { faces, claims } = mountChest();
            inspect(faces[CHEST.committedIndex]);
            const commit = modal().querySelector(actSelector(act));
            commit.click();
            commit.click();
            assert.equal(modal(), null);
            const review = document.querySelector(SELECTORS.confirmationModal);
            assert.equal(
                review,
                null,
                'no second page',
            );
            assert.deepEqual(claims, [[destination, CHEST.committedIndex]]);
        }));
}
