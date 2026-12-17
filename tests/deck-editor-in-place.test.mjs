import assert from 'node:assert/strict';
import test from 'node:test';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { withModalDom } from './helpers/dom.mjs';
import { FillTemplate, LoadTestFixture } from './helpers/testFixture.mjs';
import { mountDeckEditor } from '../src/ui/screens/deckEditor.js';

const FIXTURE = LoadTestFixture('deck-editor-in-place.json');
const SELECTORS = FIXTURE.selectors;
const ACTIONS = FIXTURE.actions;
const EVENTS = FIXTURE.events;
const ATTRIBUTES = FIXTURE.attributes;
const CARD_KEY = FIXTURE.cardKey;
const registries = createRegistries(contentBundle);

function runState()
{
    return createRunState({
        ...FIXTURE.run,
        registries,
    });
}

function tile(root, key)
{
    return root.querySelector(FillTemplate(SELECTORS.tileByKey, { key }));
}

function step(
    root,
    key,
    action,
)
{
    return tile(root, key).querySelector(FillTemplate(SELECTORS.step, { action }));
}

function pressStep(root, action)
{
    step(
        root,
        CARD_KEY,
        action,
    ).click();
}

function stepDisabled(root, action)
{
    return step(
        root,
        CARD_KEY,
        action,
    ).hasAttribute(ATTRIBUTES.disabled);
}

function removeUntilNoCopies(root, run)
{
    let removals = 0;
    while (!stepDisabled(root, ACTIONS.remove) && removals < FIXTURE.removalLimit)
    {
        const before = run.deck.length;
        pressStep(root, ACTIONS.remove);
        assert.equal(run.deck.length, before - 1);
        removals += 1;
    }
    return removals;
}

function collectionKeys(root)
{
    const tiles = [...root.querySelectorAll(SELECTORS.collectionTile)];
    return tiles.map((node) => node.dataset.key);
}

function mounted(body, options = {})
{
    withModalDom((dom) =>
    {
        const run = runState();
        const editor = mountDeckEditor(document.body, {
            registries,
            run,
            settings: {
                ...FIXTURE.editorSettings,
                ...options.settings,
            },
            search: true,
        });
        try
        {
            body(
                editor,
                run,
                dom,
            );
        }
        finally
        {
            editor.close();
        }
    });
}

function findNodes(root, specs)
{
    const nodes = {};
    for (const spec of specs)
    {
        const owner = spec.owner
            ? nodes[spec.owner]
            : root;
        const node = owner.querySelector(SELECTORS[spec.selector]);
        assert.ok(node, spec.name);
        nodes[spec.name] = node;
    }
    return nodes;
}

function assertSameNodes(before, after)
{
    for (const [name, node] of Object.entries(before))
    {
        assert.equal(
            after[name],
            node,
            `${name} is the same node`,
        );
    }
}

function setScrollTops(nodes, scrollTops)
{
    for (const [name, scrollTop] of Object.entries(scrollTops))
    {
        nodes[name].scrollTop = scrollTop;
    }
}

function assertScrollTops(nodes, scrollTops)
{
    for (const [name, scrollTop] of Object.entries(scrollTops))
    {
        assert.equal(
            nodes[name].scrollTop,
            scrollTop,
            `${name} keeps its scroll`,
        );
    }
}

test('deck transfers keep the desk, both scroll owners, controls and unrelated cards mounted', () =>
{
    mounted((editor, run) =>
    {
        const root = editor.root;
        const specs = FIXTURE.transferKeepsNodes.nodes;
        const scrollTops = FIXTURE.transferKeepsNodes.scrollTops;
        const before = findNodes(root, specs);
        const tiles = [...root.querySelectorAll(SELECTORS.tile)];
        const other = tiles.find((node) => node.dataset.key !== CARD_KEY);
        const otherKey = other.dataset.key;
        setScrollTops(before, scrollTops);
        const count = run.deck.length;
        pressStep(root, ACTIONS.add);
        assert.equal(run.deck.length, count + 1);
        assertSameNodes(before, findNodes(root, specs));
        assert.equal(tile(root, otherKey), other);
        assertScrollTops(before, scrollTops);
        const counterText = root.querySelector(SELECTORS.counter).textContent;
        const counterPattern = FillTemplate(FIXTURE.counterPattern, { count: count + 1 });
        assert.match(counterText, new RegExp(counterPattern));
    });
});

test(
    'repeated removals use the current instance and update the stepper until no copies remain',
    () =>
    {
        mounted((editor, run) =>
        {
            const root = editor.root;
            pressStep(root, ACTIONS.add);
            pressStep(root, ACTIONS.add);
            const removals = removeUntilNoCopies(root, run);
            assert.ok(removals >= FIXTURE.minimumRemovals && removals < FIXTURE.removalLimit);
            assert.equal(stepDisabled(root, ACTIONS.remove), true);
            const focusKey = FillTemplate(FIXTURE.focusKeyAfterLastRemoval, { key: CARD_KEY });
            assert.equal(document.activeElement.dataset.focusKey, focusKey);
            const countText =
                tile(root, CARD_KEY).querySelector(SELECTORS.stepperCount).textContent;
            assert.match(countText, new RegExp(FIXTURE.emptyStepperPattern));
            const beforeAdd = run.deck.length;
            pressStep(root, ACTIONS.add);
            assert.equal(stepDisabled(root, ACTIONS.remove), false);
            pressStep(root, ACTIONS.remove);
            assert.equal(run.deck.length, beforeAdd);
        });
    },
);

test('inspection and Back retain the same list and card nodes', () =>
{
    mounted((editor) =>
    {
        const root = editor.root;
        const collection = root.querySelector(SELECTORS.collectionPane);
        const list = collection.querySelector(SELECTORS.list);
        const original = tile(root, CARD_KEY);
        list.scrollTop = FIXTURE.inspectScrollTop;
        original.querySelector(SELECTORS.tileMain).click();
        root.querySelector(SELECTORS.inspectBack).click();
        assert.equal(collection.querySelector(SELECTORS.list), list);
        assert.equal(tile(root, CARD_KEY), original);
        assert.equal(list.scrollTop, FIXTURE.inspectScrollTop);
        const pressed = original.querySelector(SELECTORS.tileMain).getAttribute(ATTRIBUTES.pressed);
        assert.equal(pressed, FIXTURE.pressedValue);
    });
});

test('search and expanded filters survive a transfer with their mounted controls intact', () =>
{
    mounted((
        editor,
        run,
        dom,
    ) =>
    {
        const root = editor.root;
        const search = root.querySelector(SELECTORS.search);
        search.value = FIXTURE.searchText;
        search.dispatchEvent(new dom.Event(EVENTS.input));
        const tools = root.querySelector(SELECTORS.tools);
        tools.open = true;
        tools.dispatchEvent(new dom.Event(EVENTS.toggle));
        const filteredKeys = collectionKeys(root);
        const before = run.deck.length;
        pressStep(root, ACTIONS.add);
        assert.equal(run.deck.length, before + 1);
        assert.equal(root.querySelector(SELECTORS.search), search);
        assert.equal(search.value, FIXTURE.searchText);
        assert.equal(root.querySelector(SELECTORS.tools), tools);
        assert.equal(tools.open, true);
        assert.deepEqual(collectionKeys(root), filteredKeys);
    });
});

test('a transfer preserves the mounted collapsed deck group', () =>
{
    mounted((editor) =>
    {
        const root = editor.root;
        const deck = root.querySelector(SELECTORS.deckPane);
        const group = deck.querySelector(SELECTORS.group);
        group.open = false;
        group.dispatchEvent(new Event(EVENTS.toggle));
        pressStep(root, ACTIONS.add);
        assert.equal(root.querySelector(SELECTORS.deckPane), deck);
        assert.equal(deck.querySelector(SELECTORS.group), group);
        assert.equal(group.open, false);
    });
});

test('moving a middle card keeps its node and updates the deck order in place', () =>
{
    mounted((editor, run) =>
    {
        const root = editor.root;
        const pane = root.querySelector(SELECTORS.deckPane);
        const list = pane.querySelector(SELECTORS.list);
        const row = list.querySelectorAll(SELECTORS.row)[FIXTURE.movedRowIndex];
        const instanceId = row.dataset.instanceId;
        const deckIndex = () => run.deck.findIndex((card) => card.instanceId === instanceId);
        const oldIndex = deckIndex();
        list.scrollTop = FIXTURE.orderScrollTop;
        row.querySelector(SELECTORS.moveDown).click();
        assert.equal(deckIndex(), oldIndex + 1);
        assert.equal(root.querySelector(SELECTORS.deckPane), pane);
        assert.equal(pane.querySelector(SELECTORS.list), list);
        const rowSelector = FillTemplate(SELECTORS.rowById, { id: instanceId });
        assert.equal(list.querySelector(rowSelector), row);
        assert.equal(list.scrollTop, FIXTURE.orderScrollTop);
    }, { settings: FIXTURE.orderedDeckSettings });
});
