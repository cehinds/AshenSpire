import test from 'node:test';
import assert from 'node:assert/strict';
import { rewardDom } from './helpers/dom.mjs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { RewardDoorCopy } from '../src/ui/components/gameProfileOffers.js';
import { t } from '../src/ui/strings.js';
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from '../src/model/gameProfile.js';

// Deck editing is off by default (balanceDeck.json `editing`), so these notes turn it on unless a test passes settings.
const EDITING_ON = Object.freeze({ deckEditing: true });

// editorWhere 'noncombat' is the pre-rest Core, whose deck edits happen at the Armoury (the shipped Core edits at rest sites); the other profiles still rest at Strategize.
function rewardNote(profileId, options, { editorWhere, servicesPerVisit, editorEnabled, settings = EDITING_ON } = {}) {
  const profile = resolveGameProfile(profileId);
  const registries = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, profile)), profile);
  const dom = rewardDom();
  const before = Object.fromEntries(Object.keys(dom).map(key => [key, globalThis[key]]));
  Object.assign(globalThis, dom);
  try {
    // Only the run's copy is edited: the snapshot digest guards the registry profile.
    const policy = structuredClone(profile);
    if (editorWhere) policy.modules.cards.editorWhere = editorWhere;
    if (editorEnabled !== undefined) policy.modules.cards.editorEnabled = editorEnabled;
    if (servicesPerVisit) policy.content.rests.servicesPerVisit = servicesPerVisit;
    const run = { class: 'reaver', gameProfile: policy, cinders: 0, deck: [] };
    // Owner 2026-11-18: a door of only cards is the multi-pick door with its own prompt line; the deck/Armoury note still
    // heads a door that mixes in another kind (a chest's relic), so the note is read from the mixed door's copy.
    const offer = { id: `note-${profileId}`, options: [...options.map(id => ({ kind: 'combatCards', id })), { kind: 'relics', id: 'cinderPouch' }], taken: [], claimed: null, takeCount: 1 };
    return t(RewardDoorCopy(offer, run, settings).note, { count: 1 });
  } finally {
    for (const [key, value] of Object.entries(before)) globalThis[key] = value;
  }
}


// The note follows cards.editorWhere, independent of the rest servicesPerVisit.
test('the reward note follows editorWhere, not rest servicesPerVisit', () => {
  const armoury = 'Choose 1. Add the card to your deck or edit your deck now; the rest stays in your collection.';
  const strategize = 'Choose 1. Add the card to your deck or keep it in your collection; edit your deck at Strategize.';
  const ids = ['core.strike', 'core.defend'];
  assert.equal(rewardNote('core', ids, { editorWhere: 'noncombat', servicesPerVisit: 'one' }), armoury);
  assert.equal(rewardNote('core', ids, { editorWhere: 'strategize', servicesPerVisit: 'all' }), strategize);
  assert.equal(rewardNote('core', ids, { editorWhere: 'noncombat', servicesPerVisit: 'all' }), armoury);
  assert.equal(rewardNote('core', ids, { editorWhere: 'strategize', servicesPerVisit: 'one' }), strategize);
});

test('a Core reward promises no editing when the deck editor is disabled', () => {
  const ids = ['core.strike', 'core.defend'];
  assert.equal(rewardNote('core', ids, { editorWhere: 'noncombat', editorEnabled: false }), 'Choose 1. Add the card to your deck or keep it in your collection.');
  assert.equal(rewardNote('core', ids, { editorWhere: 'noncombat', editorEnabled: true }), 'Choose 1. Add the card to your deck or edit your deck now; the rest stays in your collection.');
});

test('a Core reward promises no editing when the player turns Deck editing off', () => {
  const ids = ['core.strike', 'core.defend'];
  assert.equal(rewardNote('core', ids, { editorWhere: 'noncombat', settings: { deckEditing: false } }), 'Choose 1. Add the card to your deck or keep it in your collection.');
  assert.equal(rewardNote('core', ids, { editorWhere: 'noncombat', settings: { deckEditing: true } }), 'Choose 1. Add the card to your deck or edit your deck now; the rest stays in your collection.');
  assert.equal(rewardNote('core', ids, { editorWhere: 'noncombat', settings: {} }), 'Choose 1. Add the card to your deck or keep it in your collection.', 'the default is off');
});
