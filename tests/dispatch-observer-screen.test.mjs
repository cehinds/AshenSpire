import test from 'node:test';
import assert from 'node:assert/strict';
import { SeededFight } from './helpers/studioDebugFake.mjs';
import {
    RegisterCombatScreen,
    SetDispatchObserver,
    UnregisterCombatScreen,
} from '../src/engine/dispatchObserver.js';

const TOLD_TWICE = 2;

test.afterEach(() => SetDispatchObserver(null));

test('an observer is told when a fight screen shows, even one that showed first', () =>
{
    const told = [];
    const screen = {};
    const combat = SeededFight();
    RegisterCombatScreen(combat, screen);
    SetDispatchObserver({ ScreenReady: (shown) => told.push(shown) });
    assert.deepEqual(told, [combat]);
    const later = SeededFight();
    RegisterCombatScreen(later, screen);
    assert.deepEqual(told, [combat, later]);
    UnregisterCombatScreen(later);
    UnregisterCombatScreen(combat);
    SetDispatchObserver({ ScreenReady: (shown) => told.push(shown) });
    assert.equal(told.length, TOLD_TWICE);
});

test('a fight that closed is not announced to an observer that comes later', () =>
{
    const told = [];
    const combat = SeededFight();
    RegisterCombatScreen(combat, {});
    UnregisterCombatScreen(combat);
    SetDispatchObserver({ ScreenReady: (shown) => told.push(shown) });
    assert.equal(told.length, 0);
});

test('a faulty ScreenReady never breaks the screen', () =>
{
    SetDispatchObserver({
        ScreenReady: () =>
        {
            throw new Error('observer bug');
        },
    });
    const combat = SeededFight();
    RegisterCombatScreen(combat, {});
    UnregisterCombatScreen(combat);
});
