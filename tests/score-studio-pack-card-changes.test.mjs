// A Studio Save sends only the authored keys an edit changed, so untouched keys keep their form,
// and the baseline follows each Save so a revert is a real change.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CreatePackCardBaseline,
    StudioCardChange,
    StudioCardChanges,
} from '../tools/score-studio/packCardChanges.js';
import { MergePackCards } from '../tools/score-studio-pack-cards.mjs';
import { ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE_NAME = 'score-studio-pack-card-changes.json';

const cases = ReadTestFixture(FIXTURE_NAME);
const baselineCard = Object.freeze(cases.baselineCard);

function editedCard(overrides)
{
    return {
        ...structuredClone(baselineCard),
        [cases.editedFlag]: true,
        ...structuredClone(overrides),
    };
}

function untouchedCard()
{
    return {
        ...structuredClone(baselineCard),
        id: cases.untouchedId,
    };
}

test('pack card change: only the changed authored keys are set; Studio fields are dropped', () =>
{
    const card = editedCard(cases.studioOnlyEdit.overrides);
    assert.deepEqual(StudioCardChange(card, baselineCard), cases.studioOnlyEdit.expected);
});

test('pack card change: a removed key is unset and a nested change sets the whole value', () =>
{
    const card = editedCard(cases.nestedEdit);
    delete card[cases.removedKey];
    const change = StudioCardChange(card, baselineCard);
    assert.deepEqual(change.set, {
        effects: card.effects,
    });
    assert.deepEqual(change.unset, [cases.removedKey]);
});

test('pack card change: a new card sets every authored key but its id', () =>
{
    const card = structuredClone(cases.newCard.card);
    assert.deepEqual(StudioCardChange(card, null), cases.newCard.expected);
});

test('pack card changes: a card equal to its baseline is left out', () =>
{
    const baselines = new Map([
        [cases.editedId, baselineCard],
        [cases.untouchedId, untouchedCard()],
    ]);
    const cards = [
        editedCard(cases.costEdit),
        {
            ...untouchedCard(),
            [cases.editedFlag]: true,
        },
    ];
    const changes = StudioCardChanges(cards, (id) => baselines.get(id) ?? null);
    assert.deepEqual(changes.map((change) => change.id), [cases.editedId]);
    assert.deepEqual(changes[0].set, cases.costEdit);
});

// A Save round trip through the server's merge, with the baseline following each Save.
function saveInto(pack, baseline, studioCards, removedIds = [])
{
    const isEdited = (card) => Boolean(card[cases.editedFlag]);
    const sent = baseline.snapshot(studioCards, isEdited, removedIds);
    const data = {
        cards: baseline.changes(studioCards, isEdited),
        removedCardIds: removedIds,
    };
    baseline.markSaved(sent);
    return MergePackCards(pack, data);
}

// A one-card pack and the baseline the Studio loaded it with.
function loadedPack()
{
    const original = structuredClone(baselineCard);
    const loaded = new Map([[cases.editedId, structuredClone(original)]]);
    return {
        original,
        pack: [structuredClone(original)],
        baseline: CreatePackCardBaseline((id) => loaded.get(id) ?? null),
    };
}

test('pack card baseline: edit, save, revert, save leaves the game card as it was', () =>
{
    const { original, baseline, pack: loaded } = loadedPack();
    let pack = saveInto(loaded, baseline, [editedCard(cases.rename)]);
    assert.equal(pack[0].name, cases.rename.name);
    pack = saveInto(pack, baseline, [structuredClone(original)]);
    assert.deepEqual(pack, [original], 'Undo to the loaded card reaches the game');
});

test('pack card baseline: undoing a saved removal puts the card back in the game', () =>
{
    const { original, baseline, pack: loaded } = loadedPack();
    let pack = saveInto(loaded, baseline, [], [cases.editedId]);
    assert.deepEqual(pack, []);
    pack = saveInto(pack, baseline, [structuredClone(original)]);
    assert.deepEqual(pack.map((card) => card.id), [cases.editedId]);
    assert.equal(pack[0].name, original.name);
});
