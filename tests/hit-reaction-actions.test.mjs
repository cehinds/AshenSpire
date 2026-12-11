// The Combat feel buttons that edit the rule list: Duplicate and Earlier/Later, run the way the
// section runs them (its own action config, a click), against a small made-up rule list.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import CASES from './fixtures/hit-reaction-actions.json' with { type: 'json' };
import { SectionActionButtons } from '../tools/score-studio/contentEditor/sectionActions.js';
import section from '../tools/score-studio/contentEditor/sections/combatFeel.json' with {
    type: 'json',
};
import { installDom, rewardDom } from './helpers/dom.mjs';

globalThis.location = { hostname: CASES.host };
globalThis.localStorage = {
    getItem: () => null,
    setItem: () =>
    {},
};
const { RegisterHitReactionActions } = await import(
    '../tools/score-studio/studio/hitReactionActions.js'
);

const { rules: RULES, titles: TITLES, handlers: HANDLERS } = CASES;
RegisterHitReactionActions();

// `index` picks a rule; without one the entry is the whole section root, like Hit sizes.
function press(handler, index)
{
    const root = { [CASES.rulesKey]: structuredClone(RULES) };
    const read = index === undefined
        ? () => root
        : () => root[CASES.rulesKey][index];
    const log = {
        changed: [],
        statuses: [],
        reloads: 0,
    };
    const context = {
        entry: { Read: read },
        store: {
            Root: () => root,
            MarkChanged: (file) => log.changed.push(file),
        },
        setStatus: (text) => log.statuses.push(text),
        reload: () =>
        {
            log.reloads += 1;
        },
    };
    const restore = installDom(rewardDom());
    const action = section.actions.find((candidate) => candidate.handler === handler);
    const [button] = SectionActionButtons([action], CASES.buttonClass, context);
    button.dispatchEvent({ type: CASES.clickEvent });
    restore();
    return {
        ids: () => root[CASES.rulesKey].map((rule) => rule.id),
        log,
    };
}

const settled = () => new Promise((resolve) => setTimeout(resolve));

test(TITLES.duplicate, async () =>
{
    const { ids, log } = press(HANDLERS.duplicate, CASES.entryIndex);
    await settled();
    assert.deepEqual(ids(), CASES.afterDuplicate);
    assert.deepEqual(log.changed, [CASES.rulesFile]);
    assert.equal(log.reloads, 1);
});

test(TITLES.up, async () =>
{
    const { ids, log } = press(HANDLERS.up, CASES.entryIndex);
    await settled();
    assert.deepEqual(ids(), CASES.afterMoveUp);
    assert.equal(log.reloads, 1);
});

test(TITLES.down, async () =>
{
    const { ids } = press(HANDLERS.down, CASES.entryIndex);
    await settled();
    assert.deepEqual(ids(), CASES.afterMoveDown);
});

test(TITLES.edge, async () =>
{
    const { ids, log } = press(HANDLERS.down, CASES.lastIndex);
    await settled();
    assert.deepEqual(ids(), CASES.unchanged);
    assert.deepEqual(log.statuses, [CASES.edgeStatus]);
    assert.equal(log.reloads, 0);
});

test(TITLES.notRule, async () =>
{
    const { ids, log } = press(HANDLERS.duplicate);
    await settled();
    assert.deepEqual(ids(), RULES.map((rule) => rule.id));
    assert.deepEqual(log.changed, []);
    assert.equal(log.reloads, 0);
});
