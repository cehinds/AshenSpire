// Acting on the fight in Studio: the menu of an enemy or a card, how a form's answers become
// arguments, and what a drop does. Pure; the browser flow is its own check.
import test from 'node:test';
import assert from 'node:assert/strict';
import debugActions from '../src/engine/debugActions.json' with { type: 'json' };
import config from '../tools/score-studio/studio/playDebug/playActions.json' with { type: 'json' };
import {
    ActionArgs,
    ActionMenuModel,
    DropAction,
    HitArgs,
    SourceOfNode,
    WhyNot,
} from '../tools/score-studio/studio/playDebug/playActionsModel.js';

const ENEMY = {
    kind: 'enemy',
    id: 'test-enemy',
    instance: 'e1',
};
const CARD = {
    kind: 'card',
    id: 'test-card',
    instance: 'gp1',
};

test('every menu and sandbox action is an action of the engine registry', () =>
{
    const named = [
        ...Object.entries(config.menus).filter(([kind]) => !kind.startsWith('$')).flatMap((
            [, ids],
        ) => ids),
        ...config.sandbox.controls.map((control) => control.action).filter(Boolean),
        ...Object.values(config.drop.kinds).flatMap((zones) =>
            Object.values(zones)
                .map((rule) => rule.action)
        ),
    ];
    named
        .filter((id) => !config.actions[id]?.unavailable)
        .forEach((id) => assert.ok(debugActions.actions[id], id));
});

test('an enemy has the six entries of the brief and a card has five', () =>
{
    const ready = {
        ready: true,
        choices: {
            heldStatuses: 1,
            moves: 2,
        },
    };
    assert.deepEqual(
        ActionMenuModel(ENEMY, ready).map((entry) => entry.id),
        ['setHp', 'addStatus', 'removeStatus', 'forceMove', 'swapDeck', 'kill'],
    );
    assert.deepEqual(
        ActionMenuModel(CARD, ready).map((entry) => entry.id),
        ['upgradeCard', 'duplicateCard', 'discardCard', 'exhaustCard', 'topOfDraw'],
    );
});

test('Swap deck is grey with its reason, and an entry with nothing to pick is grey', () =>
{
    const model = ActionMenuModel(ENEMY, {
        ready: true,
        choices: {
            heldStatuses: 0,
            moves: 3,
        },
    });
    const whyOf = (id) => model.find((entry) => entry.id === id).why;
    assert.equal(whyOf('swapDeck'), WhyNot.notBuilt);
    assert.equal(whyOf('removeStatus'), WhyNot.noChoices);
    assert.equal(whyOf('forceMove'), null);
    assert.equal(whyOf('kill'), null);
});

test('with no game connected every entry is grey', () =>
{
    ActionMenuModel(CARD, {
        ready: false,
        choices: {},
    }).forEach((entry) => assert.equal(entry.why, WhyNot.notConnected));
});

test('arguments come from the object, and a number answer must be a whole number', () =>
{
    assert.deepEqual(HitArgs('setHp', ENEMY), { targetId: 'e1' });
    assert.deepEqual(ActionArgs('setHp', ENEMY, { value: '4' }).args, {
        targetId: 'e1',
        value: 4,
    });
    ['1.5', 'x', ''].forEach((answer) =>
        assert.equal(
            ActionArgs('setHp', ENEMY, { value: answer }).problem,
            'value',
        )
    );
    assert.deepEqual(
        ActionArgs('addStatus', ENEMY, {
            status: 'burn',
            stacks: '2',
        }).args,
        {
            targetId: 'e1',
            status: 'burn',
            stacks: 2,
        },
    );
    assert.deepEqual(ActionArgs('upgradeCard', CARD).args, { cardInstanceId: 'gp1' });
});

test(
    'a card dropped on the hand or a pile is added there, a status on a combatant is '
        + 'applied',
    () =>
    {
        const card = {
            kind: 'card',
            id: 'test-card',
        };
        assert.deepEqual(DropAction(card, { zone: 'hand' }), {
            action: 'addCard',
            args: {
                pile: 'hand',
                cardId: 'test-card',
            },
        });
        assert.deepEqual(
            DropAction(card, {
                zone: 'pile',
                pile: 'discard',
            }),
            {
                action: 'addCard',
                args: {
                    pile: 'discard',
                    cardId: 'test-card',
                },
            },
        );
        assert.deepEqual(
            DropAction({
                kind: 'status',
                id: 'burn',
            }, {
                zone: 'combatant',
                instance: 'e1',
            }),
            {
                action: 'addStatus',
                args: {
                    stacks: 1,
                    status: 'burn',
                    targetId: 'e1',
                },
            },
        );
        assert.equal(
            DropAction(card, {
                zone: 'combatant',
                instance: 'e1',
            }),
            null,
            'a card on an enemy does nothing',
        );
        assert.equal(DropAction(null, { zone: 'hand' }), null);
    },
);

test('a drag source is read from its payload attribute or a gallery tile', () =>
{
    const marked = {
        closest: (selector) => (selector.includes(config.drop.payloadAttribute)
            ? {
                getAttribute: () => JSON.stringify({
                    kind: 'status',
                    id: 'burn',
                }),
            }
            : null),
    };
    assert.deepEqual(SourceOfNode(marked), {
        kind: 'status',
        id: 'burn',
    });
    const tile = {
        closest: (selector) => (selector === config.drop.tile.selector
            ? {
                dataset: {
                    tileKind: 'card',
                    key: 'test-card',
                },
            }
            : null),
    };
    assert.deepEqual(SourceOfNode(tile), {
        kind: 'card',
        id: 'test-card',
    });
    assert.equal(SourceOfNode({ closest: () => null }), null);
});
