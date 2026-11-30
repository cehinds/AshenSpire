// The Decks pane tiles, menu actions, ordering, selection edits and rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DeckCostCurve } from '../tools/score-studio/deckTiles.js';
import {
  AssignDeckClass,
  DeckExportBundle,
  DeckExportFileName,
  DuplicateDeck,
  MergeDeckInto,
  MoveDeckBefore,
  ShiftDeck,
  ToggleActiveDeck,
} from '../tools/score-studio/deckActions.js';
import {
  CopyToDeck,
  DuplicateInDeck,
  MoveToDeck,
  RemoveFromDeck,
} from '../tools/score-studio/deckSelectionActions.js';
import { CopiesOf, DeckSize } from '../tools/score-studio/deckCopies.js';
import { DeckRuleBreaks, EffectiveRules } from '../tools/score-studio/deckRules.js';
import { DeckStats, GroupFor } from '../tools/score-studio/deckSort.js';
import { CreateDeckReorder } from '../tools/score-studio/deckTileReorder.js';
import { DeckMenuEntries } from '../tools/score-studio/deckTileMenuEntries.js';
import { resolveStudioDeck } from '../tools/score-studio/deckCatalog.js';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/score-studio-deck-pane.json', import.meta.url), 'utf8'),
);

function freshState()
{
  return structuredClone(fixture.state);
}

function deckOf(state, deckId)
{
  return state.customDecks.find(deck => deck.id === deckId);
}

test('the cost curve counts the deck cards by SP and folds the high costs into the last bar', () =>
{
  const state = freshState();
  const deck = deckOf(state, fixture.curve.deckId);
  assert.deepEqual(DeckCostCurve(state.cards, deck, fixture.curve.buckets), fixture.curve.expected);
});

const idsOf = decks => decks.map(deck => deck.id);

test('duplicating a custom deck puts the copy right after it, unactive, with a free id', () =>
{
  const { deckId, name, expectedId, expectedOrder } = fixture.menu.duplicate;
  const state = freshState();
  state.customDecks[0].isActiveDeckList = true;
  const copy = DuplicateDeck(state, deckId, name);
  assert.equal(copy.deck.id, expectedId);
  assert.equal(copy.deck.isActiveDeckList, false);
  assert.deepEqual(copy.deck.cardIds, deckOf(state, deckId).cardIds);
  assert.deepEqual(idsOf(copy.customDecks), expectedOrder);
  assert.equal(state.customDecks.length, 3, 'the state is not changed');
});

test('duplicating a built-in list makes an editable custom deck holding its cards', () =>
{
  const { deckId, name, expectedCardIds } = fixture.menu.builtInDuplicate;
  const state = freshState();
  const copy = DuplicateDeck(state, deckId, name);
  assert.deepEqual(copy.deck.cardIds, expectedCardIds);
  assert.equal(copy.customDecks.at(-1), copy.deck);
  assert.equal(resolveStudioDeck({ ...state, customDecks: copy.customDecks }, copy.deck.id).readOnly, false);
});

test('assigning a class and toggling the active list change only the named deck', () =>
{
  const { deckId, classId } = fixture.menu.assign;
  const state = freshState();
  const assigned = AssignDeckClass(state.customDecks, deckId, classId);
  assert.equal(deckOf({ customDecks: assigned }, deckId).assignedClassId, classId);
  assert.equal(AssignDeckClass(assigned, deckId, '').find(deck => deck.id === deckId).assignedClassId, null);
  const active = ToggleActiveDeck(state.customDecks, fixture.menu.toggleActive.deckId);
  assert.deepEqual(active.filter(deck => deck.isActiveDeckList).map(deck => deck.id), fixture.menu.toggleActive.activeAfter);
  const cleared = ToggleActiveDeck(state.customDecks, fixture.menu.toggleActive.clearsWhenActive);
  assert.equal(cleared.some(deck => deck.isActiveDeckList), false);
});

test('merging adds the source cards to the target once and keeps the source', () =>
{
  const { fromId, toId, expectedCardIds } = fixture.menu.merge;
  const state = freshState();
  const merged = MergeDeckInto(state.customDecks, fromId, toId);
  assert.deepEqual(deckOf({ customDecks: merged }, toId).cardIds, expectedCardIds);
  assert.deepEqual(deckOf({ customDecks: merged }, fromId).cardIds, deckOf(state, fromId).cardIds);
  assert.equal(MergeDeckInto(state.customDecks, fromId, fromId), state.customDecks);
});

test('decks reorder before another deck, to the end and one step at a time', () =>
{
  const state = freshState();
  const { moveBefore, moveLast, shift } = fixture.menu;
  assert.deepEqual(idsOf(MoveDeckBefore(state.customDecks, moveBefore.deckId, moveBefore.beforeId)), moveBefore.expectedOrder);
  assert.deepEqual(idsOf(MoveDeckBefore(state.customDecks, moveLast.deckId, null)), moveLast.expectedOrder);
  assert.deepEqual(idsOf(ShiftDeck(state.customDecks, shift.deckId, shift.step)), shift.expectedOrder);
  assert.equal(ShiftDeck(state.customDecks, shift.edgeDeckId, shift.edgeStep), state.customDecks);
});

test('a deck exports as a bundle with its cards and a file name from its name', () =>
{
  const state = freshState();
  const deck = resolveStudioDeck(state, fixture.menu.exportFile.deckId);
  const bundle = DeckExportBundle(state, deck);
  assert.equal(bundle.cards.length, fixture.menu.exportFile.cardCount);
  assert.equal(bundle.customDecks[0].id, deck.id);
  assert.equal(DeckExportFileName(deck), fixture.menu.exportFile.fileName);
});

test('a built-in list gets only the menu items that do not edit it', () =>
{
  const { custom, builtIn, builtInId, customId } = fixture.menu.entries;
  const state = freshState();
  const handlers = new Proxy({}, { get: () => () => {} });
  assert.equal(DeckMenuEntries(state, resolveStudioDeck(state, customId), handlers).length, custom);
  assert.equal(DeckMenuEntries(state, resolveStudioDeck(state, builtInId), handlers).length, builtIn);
});

function fakeRow()
{
  const listeners = new Map();
  return {
    classList: { add() {}, remove() {} },
    getBoundingClientRect: () => fixture.reorder.rect,
    addEventListener: (name, handler) => listeners.set(name, handler),
    fire: (name, event) => listeners.get(name)(event),
  };
}

function fakeEvent(extra = {})
{
  return {
    preventDefault() {},
    stopPropagation() {},
    dataTransfer: { setData() {} },
    ...extra,
  };
}

function reorderFixture()
{
  const calls = [];
  const document = { querySelectorAll: () => [] };
  const reorder = CreateDeckReorder({
    document,
    nextDeckId: () => fixture.reorder.nextId,
    move: (deckId, beforeId) => calls.push(['move', deckId, beforeId]),
    shift: (deckId, step) => calls.push(['shift', deckId, step]),
  });
  return { reorder, calls };
}

test('dropping a dragged tile on the upper half goes before it and on the lower half after it', () =>
{
  const { draggedId, targetId, nextId, upperY, lowerY } = fixture.reorder;
  const { reorder, calls } = reorderFixture();
  const source = fakeRow();
  const target = fakeRow();
  reorder.wire(source, draggedId);
  reorder.wire(target, targetId);
  source.fire('dragstart', fakeEvent());
  target.fire('drop', fakeEvent({ clientY: upperY }));
  source.fire('dragstart', fakeEvent());
  target.fire('drop', fakeEvent({ clientY: lowerY }));
  assert.deepEqual(calls, [['move', draggedId, targetId], ['move', draggedId, nextId]]);
});

test('Alt with an arrow key shifts a tile and any other key does nothing', () =>
{
  const { reorder, calls } = reorderFixture();
  const row = fakeRow();
  reorder.wire(row, fixture.reorder.targetId);
  const { key, step } = fixture.reorder.keyShift;
  row.fire('keydown', fakeEvent({ key, altKey: true }));
  row.fire('keydown', fakeEvent({ key, altKey: false }));
  row.fire('keydown', fakeEvent({ key: fixture.reorder.ignoredKey, altKey: true }));
  assert.deepEqual(calls, [['shift', fixture.reorder.targetId, step]]);
});

test('duplicating checked cards adds a copy each and the deck size counts them', () =>
{
  const { ids, deckId, copiesAfterDuplicate, sizeAfterDuplicate } = fixture.selection;
  const state = freshState();
  const decks = DuplicateInDeck(state.customDecks, deckId, ids);
  const deck = deckOf({ customDecks: decks }, deckId);
  assert.deepEqual(deck.copies, copiesAfterDuplicate);
  assert.equal(DeckSize(deck), sizeAfterDuplicate);
  assert.equal(CopiesOf(deck, 'fx.c'), 1);
  assert.equal(CopiesOf(deck, 'fx.missing'), 0);
});

test('removing checked cards takes their copies with them', () =>
{
  const { ids, deckId } = fixture.selection;
  const state = freshState();
  const doubled = DuplicateInDeck(state.customDecks, deckId, ids);
  const removed = deckOf({ customDecks: RemoveFromDeck(doubled, deckId, ids) }, deckId);
  assert.deepEqual(removed.cardIds, fixture.selection.moveSourceCardIds);
  assert.equal(removed.copies, undefined);
});

test('moving takes the cards from one deck, copying only adds them to the other', () =>
{
  const { ids, deckId, targetId, moveTargetCardIds, moveSourceCardIds, copyTargetCardIds } = fixture.selection;
  const state = freshState();
  const moved = MoveToDeck(state.customDecks, deckId, targetId, ids);
  assert.deepEqual(deckOf({ customDecks: moved }, targetId).cardIds, moveTargetCardIds);
  assert.deepEqual(deckOf({ customDecks: moved }, deckId).cardIds, moveSourceCardIds);
  const copied = CopyToDeck(state.customDecks, targetId, ids);
  assert.deepEqual(deckOf({ customDecks: copied }, targetId).cardIds, copyTargetCardIds);
  assert.equal(deckOf({ customDecks: copied }, deckId).cardIds.length, 4);
  assert.equal(MoveToDeck(state.customDecks, deckId, deckId, ids), state.customDecks);
});

function rulesFixtureDeck(own)
{
  const state = freshState();
  const doubled = DuplicateInDeck(state.customDecks, 'deck_one', [fixture.rules.doubledId]);
  return { ...deckOf({ customDecks: doubled }, 'deck_one'), rules: own };
}

test('a deck breaking copies, rarity and class rules gets one break per card involved', () =>
{
  const deck = rulesFixtureDeck(fixture.rules.own);
  const breaks = DeckRuleBreaks(deck, freshState().cards);
  assert.deepEqual(breaks.map(({ code, cardId }) => ({ code, cardId })), fixture.rules.expected);
});

test('the size rules warn below the smallest deck and above the largest', () =>
{
  const cards = freshState().cards;
  const { tooSmallOwn, tooBigOwn, defaultsCode, okOwn } = fixture.rules;
  const codeOf = own => DeckRuleBreaks(rulesFixtureDeck({ ...fixture.rules.own, ...own, rarityLimits: {}, allowedClasses: [] }), cards)
    .filter(ruleBreak => ruleBreak.cardId === undefined).map(ruleBreak => ruleBreak.code);
  assert.deepEqual(codeOf(tooSmallOwn), [tooSmallOwn.expectedCode]);
  assert.deepEqual(codeOf(tooBigOwn), [tooBigOwn.expectedCode]);
  assert.deepEqual(codeOf(okOwn), []);
  assert.equal(DeckRuleBreaks(rulesFixtureDeck(undefined), cards).at(-1).code, defaultsCode);
});

test('a deck without rules uses the defaults and own fields replace them one by one', () =>
{
  const defaults = EffectiveRules({});
  assert.equal(EffectiveRules({ rules: { maxCopies: 9 } }).maxCopies, 9);
  assert.equal(EffectiveRules({ rules: { maxCopies: 9 } }).minSize, defaults.minSize);
});

test('rows group by cost, type, rarity or name, and the default mode keeps class and type groups', () =>
{
  const cards = freshState().cards;
  for (const [mode, keys] of Object.entries(fixture.sort.groupKeys))
  {
    const actual = cards.map(card => GroupFor(card, mode)?.key ?? null);
    assert.deepEqual(actual, keys ?? cards.map(() => null), mode);
  }
});

test('the stats strip counts types, rarities and costs with copies', () =>
{
  const deck = rulesFixtureDeck(undefined);
  const stats = DeckStats(deck, freshState().cards);
  assert.deepEqual(Object.fromEntries(stats.type), fixture.sort.stats.type);
  assert.deepEqual(Object.fromEntries(stats.rarity), fixture.sort.stats.rarity);
  assert.deepEqual(stats.cost, fixture.sort.stats.cost);
});
