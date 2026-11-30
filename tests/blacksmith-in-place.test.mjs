import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentBundle } from '../src/content/index.js';
import { shops } from '../src/content/shops.js';
import { configuredContentBundle } from '../src/model/advancedConfig.js';
import { createRegistries } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { buildBlacksmithStock } from '../src/engine/shopKinds.js';
import { mountBlacksmith } from '../src/ui/screens/blacksmith.js';
import { t } from '../src/ui/strings.js';
import { withKitDom as baseDom } from './helpers/dom.mjs';
import { FillTemplate, LoadTestFixture } from './helpers/testFixture.mjs';
import '../src/engine/runCombat.js';

const FIXTURE = LoadTestFixture('blacksmith-in-place.json');
const SELECTORS = FIXTURE.selectors;
const CATEGORIES = FIXTURE.categories;
const CLICK_EVENT = 'click';
const profile = resolveGameProfile(FIXTURE.profile);
const settings = Object.fromEntries(shops.blacksmith.offerings.map((row) => [
    FillTemplate(FIXTURE.offeringChanceKey, { id: row.id }),
    FIXTURE.offeringChance,
]));
const registries = bindGameProfileRegistries(
    createRegistries(configuredContentBundle(
        applyGameProfileToContent(contentBundle, profile),
        settings,
    )),
    profile,
);

function shelfSelector(category)
{
    return FillTemplate(SELECTORS.shelf, { category });
}

function tabSelector(category)
{
    return FillTemplate(SELECTORS.tab, { category });
}

function stockedRun(runId, purse = {})
{
    const run = createRunState({
        seed: FIXTURE.run.seed,
        classId: FIXTURE.run.classId,
        registries,
        runId,
    });
    Object.assign(run, purse);
    run.seenEvents = [];
    run.shopStock = buildBlacksmithStock(
        registries,
        createRng(FIXTURE.run.seed),
        run,
    );
    return run;
}

function mountApp(
    dom,
    run,
    extraOptions,
)
{
    const app = dom.document.createElement('main');
    dom.document.body.replaceChildren(app);
    const screen = mountBlacksmith(app, {
        registries,
        run,
        meta: {
            settings: {},
        },
        onLeave()
        {
        },
        ...extraOptions,
    });
    return { app, screen };
}

function fixture(dom)
{
    const run = stockedRun(FIXTURE.run.runId, {
        cinders: FIXTURE.richPurse,
        smithingStones: FIXTURE.smithingStones,
    });
    let persisted = 0;
    const { app, screen } = mountApp(
        dom,
        run,
        {
            onChanged()
            {
                persisted++;
            },
        },
    );
    return {
        run,
        app,
        screen,
        persisted: () => persisted,
    };
}

function shelfOffers(app, category)
{
    return [...app.querySelectorAll(`${shelfSelector(category)} ${SELECTORS.offer}`)];
}

const offers = (app) => shelfOffers(app, CATEGORIES.armaments);
const action = (row) => row.querySelector(SELECTORS.offerAction);
const enabledOffers = (rows) => rows.filter((row) => !action(row).disabled);

// A browser's element.click() is a synthetic click with detail 0, which an armed Buy reads as a
// tap that opens its review; the kit DOM omits detail, which reads as a click with no press.
function withKitDom(body)
{
    const timers = [];
    const timeout = globalThis.setTimeout;
    globalThis.setTimeout = (...args) =>
    {
        const timer = timeout(...args);
        timers.push(timer);
        return timer;
    };
    try
    {
        return baseDom((dom, globals) =>
            withSyntheticClick(
                dom,
                globals,
                body,
            )
        );
    }
    finally
    {
        for (const timer of timers)
        {
            clearTimeout(timer);
        }
        globalThis.setTimeout = timeout;
    }
}

function withSyntheticClick(
    dom,
    globals,
    body,
)
{
    const proto = Object.getPrototypeOf(dom.document.createElement(SELECTORS.button));
    const click = proto.click;
    proto.click = function syntheticClick()
    {
        if (this.disabled)
        {
            return;
        }
        this.dispatchEvent(new globals.Event(CLICK_EVENT, {
            bubbles: true,
            detail: 0,
        }));
    };
    try
    {
        return body(dom);
    }
    finally
    {
        proto.click = click;
    }
}

function findNodes(app, nodeSelectors)
{
    const nodes = {};
    for (const [name, selectorName] of Object.entries(nodeSelectors))
    {
        const selector = FillTemplate(SELECTORS[selectorName], { category: CATEGORIES.armaments });
        nodes[name] = app.querySelector(selector);
    }
    return nodes;
}

function emptySellRun()
{
    const run = stockedRun(FIXTURE.emptySellRunId);
    Object.assign(run, structuredClone(FIXTURE.emptyInventory));
    run.loadout = {
        ...run.loadout,
        ...structuredClone(FIXTURE.emptyLoadout),
    };
    return run;
}

function confirmTopDialog(dom)
{
    dom.document.querySelector(SELECTORS.confirm).click();
}

test('Blacksmith armament and art purchases ask before changing funds, stock or inventory', () =>
    withKitDom((dom) =>
    {
        const {
            app,
            run,
            persisted,
        } = fixture(dom);
        for (const category of FIXTURE.purchaseCategories)
        {
            app.querySelector(tabSelector(category)).click();
            const buySelector = `${shelfSelector(category)} ${SELECTORS.buyAction}`;
            const control = [...app.querySelectorAll(buySelector)].find((node) => !node.disabled);
            assert.ok(control, `${category}: an affordable item is available`);
            const before = JSON.stringify(run);
            control.click();
            control.click();
            assert.ok(document.querySelector(SELECTORS.confirmationModal));
            const copy = document.querySelector(SELECTORS.confirmationCopy).outerHTML;
            assert.match(copy, new RegExp(FIXTURE.confirmCopyPattern));
            assert.equal(JSON.stringify(run), before);
            assert.equal(persisted(), 0);
            document.querySelector(SELECTORS.cancel).click();
            assert.equal(JSON.stringify(run), before);
        }
    }));

test('Blacksmith refresh preserves the shell, category, shelf, rows and scroll', () =>
    withKitDom((dom) =>
    {
        const { app, screen } = fixture(dom);
        const nodeSelectors = FIXTURE.refreshKeepsNodes.nodes;
        const scrollTops = FIXTURE.refreshKeepsNodes.scrollTops;
        const before = findNodes(app, nodeSelectors);
        const rows = offers(app);
        before.tab.click();
        for (const [name, scrollTop] of Object.entries(scrollTops))
        {
            before[name].scrollTop = scrollTop;
        }
        screen.refresh();
        const after = findNodes(app, nodeSelectors);
        for (const [name, node] of Object.entries(before))
        {
            assert.equal(
                after[name],
                node,
                `${name} is the same node`,
            );
        }
        assert.equal(before.tab.getAttribute(FIXTURE.selectedAttribute), FIXTURE.selectedValue);
        assert.deepEqual(offers(app), rows);
        for (const [name, scrollTop] of Object.entries(scrollTops))
        {
            assert.equal(
                before[name].scrollTop,
                scrollTop,
                `${name} keeps its scroll`,
            );
        }
    }));

test('sequential purchases retain unaffected rows and dispatch their refreshed quotes', () =>
    withKitDom((dom) =>
    {
        const {
            app,
            run,
            persisted,
        } = fixture(dom);
        app.querySelector(tabSelector(CATEGORIES.armaments)).click();
        const root = app.querySelector(SELECTORS.workspace);
        const port = app.querySelector(SELECTORS.offersPort);
        port.scrollTop = FIXTURE.purchaseScrollTop;
        const [first, second] = enabledOffers(offers(app));
        assert(first && second, 'two affordable rack items');
        const secondControl = action(second);
        const before = run.cinders;
        action(first).click();
        confirmTopDialog(dom);
        assert.equal(app.querySelector(SELECTORS.workspace), root);
        assert.equal(port.scrollTop, FIXTURE.purchaseScrollTop);
        assert.equal(
            second.isConnected,
            true,
            'unaffected row retains DOM',
        );
        assert.equal(action(second), secondControl);
        assert.equal(
            first.isConnected,
            false,
            'bought row is removed',
        );
        const afterFirst = run.cinders;
        assert(afterFirst < before);
        dom.document.querySelector(SELECTORS.whatChangedContinue).click();
        secondControl.click();
        confirmTopDialog(dom);
        assert(run.cinders < afterFirst, 'retained handler uses a current trade revision');
        assert.equal(persisted(), FIXTURE.expectedSaves);
        assert.equal(app.querySelector(SELECTORS.refusal), null);
    }));

test('purse changes update dependent action availability without replacing the parent shelf', () =>
    withKitDom((dom) =>
    {
        const {
            app,
            run,
            screen,
        } = fixture(dom);
        const shelf = app.querySelector(shelfSelector(CATEGORIES.armaments));
        assert(offers(app).some((row) => !action(row).disabled));
        run.cinders = 0;
        screen.refresh();
        assert.equal(app.querySelector(shelfSelector(CATEGORIES.armaments)), shelf);
        assert(offers(app).every((row) => action(row).disabled));
        assert(offers(app).some((row) => row.querySelector(SELECTORS.availability)));
        run.cinders = FIXTURE.richPurse;
        screen.refresh();
        assert(offers(app).some((row) => !action(row).disabled));
    }));

test('a refresh after leaving cannot replace the next screen', () =>
    withKitDom((dom) =>
    {
        const { app, screen } = fixture(dom);
        const next = dom.document.createElement('section');
        app.replaceChildren(next);
        screen.refresh();
        assert.equal(app.firstElementChild, next);
    }));

// A retained row's own button must run the plan of the latest refresh: upgrading one row moves
// the trade revision, and the other row's kept Upgrade button must not pass a stale plan.
test('upgrading a retained row after another upgrade commits its current plan', () =>
    withKitDom((dom) =>
    {
        const { app, run } = fixture(dom);
        app.querySelector(tabSelector(CATEGORIES.upgrade)).click();
        const [retainedRow, upgradedRow] = enabledOffers(shelfOffers(app, CATEGORIES.upgrade));
        assert(retainedRow && upgradedRow, 'two upgradable items');
        const choose = () =>
        {
            dom.document.querySelector(SELECTORS.smithOption).click();
            const buttons = [...dom.document.querySelectorAll(SELECTORS.button)];
            buttons.find((node) => node.textContent === FIXTURE.chooseLabel).click();
        };
        action(upgradedRow).click();
        choose();
        dom.document.querySelector(SELECTORS.whatChangedContinue)?.click();
        assert.equal(
            retainedRow.isConnected,
            true,
            'the untouched row is retained',
        );
        const stones = run.smithingStones;
        action(retainedRow).click();
        choose();
        const refusal = retainedRow.querySelector(SELECTORS.refusal);
        assert.equal(
            refusal,
            null,
            'the retained Upgrade is not refused as stale',
        );
        assert(run.smithingStones < stones, 'the second upgrade committed');
    }));

// Every row is keyed: a copy shelf with several owned cards draws one row per card, not one row
// that the next card's row replaces.
test('the card-copy shelf keeps one keyed row per owned card', () =>
    withKitDom((dom) =>
    {
        const { app } = fixture(dom);
        const tab = app.querySelector(tabSelector(CATEGORIES.cardCopy));
        assert.ok(tab, 'every offering is stocked, the copy shelf included');
        tab.click();
        const copyRows = shelfOffers(app, CATEGORIES.cardCopy);
        assert(copyRows.length > 1, 'several owned cards can be copied');
        const keys = new Set(copyRows.map((row) => row.dataset.smithKey));
        assert.equal(
            keys.size,
            copyRows.length,
            'each copy row has its own key',
        );
    }));

// A Blacksmith Sell tab with nothing the smith would buy reads as the merchant's empty Sell shelf.
test('the Blacksmith Sell tab says so when there is nothing to sell, and drops the line once there is', () =>
    withKitDom((dom) =>
    {
        const run = emptySellRun();
        const { app, screen } = mountApp(
            dom,
            run,
            {
                shopId: FIXTURE.emptySellShopId,
                onSell()
                {
                },
            },
        );
        const tab = app.querySelector(tabSelector(CATEGORIES.sell));
        assert.ok(tab, 'the Sell tab is offered');
        tab.click();
        const shelf = () => app.querySelector(shelfSelector(CATEGORIES.sell));
        assert.equal(
            shelf().querySelectorAll(SELECTORS.offer).length,
            0,
            'nothing is sellable',
        );
        const idleText = shelf().querySelector(SELECTORS.idleLine)?.textContent;
        assert.equal(idleText, t(FIXTURE.nothingWantedKey));
        run.relics = [registries.relics.all()[0].id];
        screen.refresh();
        const offerCount = shelf().querySelectorAll(SELECTORS.offer).length;
        assert.ok(offerCount > 0, 'the relic is offered for sale');
        assert.equal(
            shelf().querySelector(SELECTORS.idleLine),
            null,
            'the empty line is gone',
        );
    }));
