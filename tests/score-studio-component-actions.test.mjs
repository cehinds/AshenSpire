import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    RegisterComponentActions,
    CurrentComponentActions,
    RefreshComponentActions,
    OnComponentActionsChange,
    RunComponentAction,
} from '../tools/score-studio/studio/componentActions.js';

test('context registration chooses the active widget and respects enabled actions', () =>
{
    let active = false;
    let enabled = false;
    const calls = [];
    const removeCard = RegisterComponentActions('fixture-card', () => ({
        label: 'Card', save: { enabled: true, run: () => calls.push('card') },
    }));
    const removeWidget = RegisterComponentActions('fixture-widget', () => active ? {
        label: 'Trigger', save: { enabled, run: () => calls.push('trigger') },
    } : null);
    try
    {
        RunComponentAction('save');
        assert.deepEqual(calls, ['card']);
        active = true;
        assert.equal(CurrentComponentActions().label, 'Trigger');
        assert.equal(RunComponentAction('save'), false);
        assert.equal(RunComponentAction('saveAs'), false);
        enabled = true;
        RunComponentAction('save');
        assert.deepEqual(calls, ['card', 'trigger']);
        active = false;
        assert.equal(CurrentComponentActions().label, 'Card');
    }
    finally
    {
        removeWidget();
        removeCard();
    }
});

test('refresh only notifies shell subscribers and replacing a provider keeps its registration', () =>
{
    const notices = [];
    const removeOld = RegisterComponentActions('fixture-replaced', () => ({ label: 'Old' }));
    const removeNew = RegisterComponentActions('fixture-replaced', () => ({ label: 'New' }));
    const unsubscribe = OnComponentActionsChange(current => notices.push(current.label));
    try
    {
        removeOld();
        RefreshComponentActions();
        assert.deepEqual(notices, ['New']);
        unsubscribe();
        RefreshComponentActions();
        assert.deepEqual(notices, ['New']);
    }
    finally
    {
        unsubscribe();
        removeNew();
    }
});
