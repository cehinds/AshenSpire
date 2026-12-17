// Clicking an Active features tag chip stages its weight like a Weights edit until Apply,
// updates the Weights draft row, and recomputes the card's CP when applied.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { CardDefinitionToScoreFace } from '../src/model/cardUpgradeCp.js';
import { CombatPower, ScoreCard } from '../src/model/combatPower.js';

function memoryStorage()
{
    const store = new Map();
    return {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: key => store.delete(key),
    };
}

function fakeInput()
{
    const listeners = new Map();
    return {
        type: '',
        step: '',
        className: '',
        value: '',
        focused: false,
        selected: false,
        focus()
        {
            this.focused = true;
        },
        select()
        {
            this.selected = true;
        },
        addEventListener(event, handler)
        {
            listeners.set(event, handler);
        },
        trigger(event, payload = {})
        {
            listeners.get(event)?.(payload);
        },
    };
}

function fakeHolder(tag)
{
    return {
        dataset: { tagWeight: tag },
        innerHTML: '<span>0</span>',
        child: null,
        closest()
        {
            return this;
        },
        querySelector()
        {
            return this.child;
        },
        replaceChildren(node)
        {
            this.child = node;
        },
    };
}

globalThis.localStorage ??= memoryStorage();
globalThis.location ??= { search: '', pathname: '/tools/score-studio/' };
globalThis.addEventListener ??= () => {};
globalThis.document ??= {
    getElementById: () => null,
    createElement: () => fakeInput(),
    addEventListener: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
};

const { state, StudioUi } = await import('../tools/score-studio/studio/studioState.js');
const { Clone } = await import('../tools/score-studio/studio/studioCore.js');
const {
    ApplyWeightEdit,
    ClearPendingWeights,
    PendingWeightCount,
    StagedScoring,
    WithScoring,
} = await import('../tools/score-studio/studio/weightStaging.js');
const { TagRows } = await import('../tools/score-studio/studio/tagWeightRows.js');
const {
    CommitTagWeight,
    StartTagWeightEdit,
} = await import('../tools/score-studio/studio/tagWeightEdit.js');

const SAMPLE_TAG = 'test:compositeProbe';
const SAMPLE_CARD = {
    id: 'test.tagWeightCard',
    name: 'Test Tag Card',
    class: 'reaver',
    type: 'attack',
    rarity: 'common',
    cost: 1,
    staminaCost: 1,
    manaCost: 0,
    tags: [SAMPLE_TAG],
    keywords: [],
    effects: [{ op: 'damage', target: 'enemy', amount: 6 }],
    textTemplate: 'Deal {damage} damage.',
};

function cardCp(scoring)
{
    const face = CardDefinitionToScoreFace(SAMPLE_CARD, { scoring });
    const result = ScoreCard(face, scoring);
    return CombatPower(result.raw, SAMPLE_CARD.rarity, scoring);
}

function resetScoring()
{
    state.scoring = Clone(state.repoScoring);
    ClearPendingWeights();
    state.autosave = false;
}

test('clicking a tag chip stages the weight until Apply recomputes CP', () =>
{
    resetScoring();
    const beforeCp = cardCp(state.scoring);
    const holder = fakeHolder(SAMPLE_TAG);
    StartTagWeightEdit({ target: holder });
    assert.ok(holder.child, 'chip swapped for weight input');
    assert.equal(holder.child.className, 'tag-weight-input');
    holder.child.value = '3';
    holder.child.trigger('keydown', { key: 'Enter' });

    assert.equal(PendingWeightCount(), 1, 'edit is staged, not auto-applied');
    assert.equal(
        state.scoring.tags[SAMPLE_TAG],
        undefined,
        'applied scoring unchanged before Apply',
    );

    const staged = StagedScoring();
    const rows = WithScoring(staged, () => TagRows(state.repoScoring));
    const row = rows.find(entry => entry.id === SAMPLE_TAG);
    assert.ok(row, 'Weights draft lists the edited tag row');
    assert.equal(row.val, 3, 'Weights draft row holds staged weight 3');

    state.scoring = staged;
    ClearPendingWeights();
    const afterCp = cardCp(state.scoring);
    assert.equal(afterCp, beforeCp + 3, 'card CP recomputed with new tag weight');
});

test('in-place tag weight edit preserves other staged weights and Escape cancels cleanly', () =>
{
    resetScoring();
    ApplyWeightEdit(() =>
    {
        state.scoring.effects.damage.weight += 1;
    });
    assert.equal(PendingWeightCount(), 1);

    const holder = fakeHolder(SAMPLE_TAG);
    StartTagWeightEdit({ target: holder });
    holder.child.value = '9';
    holder.child.trigger('keydown', { key: 'Escape' });
    assert.equal(PendingWeightCount(), 1, 'Escape does not stage an edit');

    CommitTagWeight(SAMPLE_TAG, 4);
    assert.equal(PendingWeightCount(), 2, 'stages alongside existing pending weight edit');
    assert.equal(StagedScoring().tags[SAMPLE_TAG].weight, 4);
});

after(() =>
{
    clearTimeout(StudioUi.draftTimer);
});
