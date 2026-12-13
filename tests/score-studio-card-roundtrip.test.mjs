// Load scoring directly, even when the main Studio shell has never mounted.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/studioLocationGlobal.mjs';
import './helpers/studioStorageGlobal.mjs';
import { ScoreCardEntry } from '../tools/score-studio/studio/cardModel.js';
import { shippedScoring } from '../tools/score-studio/studio/studioCore.js';
import { PinStudioStamina } from '../tools/score-studio/studio/chargedCosts.js';
import { CreateEmptyDeck, AddCardsToDeck } from '../tools/score-studio/deckWorkspace.js';
import { ProjectStore } from '../tools/score-studio/projects/projectStore.js';
import { CreateMemoryBackend } from '../tools/score-studio/projects/projectBackends.js';
import { TuneCard } from '../tools/score-studio/studio/workspace/systems/tuning.js';
import { ProfileOf } from '../tools/score-studio/studio/workspace/systems/preferences.js';
import {
    Opponents,
    RecordRules,
    ReplayRules,
} from '../tools/score-studio/studio/workspace/ruleSimulation.js';
import catalog from '../games/ashenspire/content/studioDecks.json' with { type: 'json' };
import cases from './fixtures/score-studio-systems.json' with { type: 'json' };
import lab from './fixtures/score-studio-world-lab.json' with { type: 'json' };

const adapter = {
    score: card => ScoreCardEntry(card, shippedScoring),
    costs: card => ({ stamina: card.staminaCost, mana: card.manaCost }),
    write: (card, key, value, costs) => PinStudioStamina(card, value, costs),
};

test(cases.endToEnd, async () =>
{
    const source = catalog.cards.find(card => card.id === cases.card);
    const result = TuneCard({
        card: { ...source, id: cases.copyId, triggers: [lab.rule] },
        profile: ProfileOf(),
        key: cases.price,
        method: cases.sum,
        operand: cases.increment,
    }, adapter);
    const { card } = result;
    assert.equal(card.staminaCost, source.staminaCost + cases.increment);
    assert.ok(card.tags.includes(cases.layer.matchValue));
    const draft = CreateEmptyDeck({ customDecks: [] });
    const decks = AddCardsToDeck(draft.customDecks, draft.deck.id, [card.id]);
    const recording = RecordRules(card, {
        hp: cases.health,
        enemy: Opponents()[0].value,
        event: lab.rule.on,
        times: 1,
        seed: cases.seed,
    });
    assert.deepEqual(recording.result.fires, [1]);

    const backend = CreateMemoryBackend();
    const project = await new ProjectStore({ backend }).Create({
        name: cases.projectName,
        snapshot: {
            scoring: shippedScoring,
            customDecks: decks.customDecks,
            customCards: [card],
            artLayers: { version: cases.v1, layers: [cases.layer] },
        },
    });
    const { snapshot } = await new ProjectStore({ backend }).Read(project.id);
    const reopened = snapshot.customCards.find(item => item.id === card.id);
    const deck = snapshot.customDecks.find(item => item.id === draft.deck.id);
    assert.ok(deck.cardIds.includes(reopened.id));
    assert.deepEqual(snapshot.artLayers.layers, [cases.layer]);
    assert.equal(ScoreCardEntry(reopened, snapshot.scoring).cp, result.after.cp);
    assert.equal(ReplayRules({ ...recording, card: reopened }).matches, true);
});
