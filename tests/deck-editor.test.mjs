// tests/deck-editor.test.mjs — SPEC §14.1 step 3, the deck editor UI
// (docs/FINISH.md §14 "Deck editor UI").
//
// The model half: the live counter and its refusal, the collection's owned
// counts, the cost curve, filters and sort, the session's add/remove/move and
// the Cancel that restores both piles, the attack-slot allocation, the guard
// instances and the mint counter; and which doors the settings open.
//
// The DOM half (the production screen over tests/helpers/dom.mjs): a
// card added and removed by tap, by the ＋/－ buttons, and by a keyboard and a
// gamepad dispatch; Done disabled with the refusal as visible text; Cancel
// through the screen; Armoury under `free`, with no map-header door; the
// shrine's Rest card under `restOnly` only, and never the camp's.
//   node --test tests/deck-editor.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentBundle } from '../src/content/index.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { applyGameProfileToContent, bindGameProfileRegistries, resolveGameProfile } from '../src/model/gameProfile.js';
import { TRADITION_SIGILS } from '../src/content/combatSigils.js';
import { locationServices, locationTags } from '../src/model/locations.js';
import { deckEditorModel, deckEditorDoors, deckVariantKey, openDeckEdit, nextFilterPreset, deckEditorView } from '../src/ui/models/DeckEditorModel.js';
import { deckEditorCollectionRows } from '../src/ui/models/deckEditorCollectionRows.js';
import { setKeyBindings } from '../src/ui/input.js';
import { withModalDom as withBaseDom } from './helpers/dom.mjs';

// The shared discard confirmation owns a short input-shield timer. Keep it
// inside this synchronous DOM fixture instead of leaking into the next test.
const withDom = fn => withBaseDom((...args) => {
  const nativeTimeout = globalThis.setTimeout;
  const nativeElement = globalThis.HTMLElement;
  globalThis.HTMLElement = args[0].document.body.constructor;
  const timers = new Set();
  globalThis.setTimeout = (...params) => { const id = nativeTimeout(...params); timers.add(id); return id; };
  try { return fn(...args); }
  finally { for (const id of timers) clearTimeout(id); globalThis.setTimeout = nativeTimeout;
    if (nativeElement === undefined) delete globalThis.HTMLElement; else globalThis.HTMLElement = nativeElement; }
});

// The (i) badge is gone (owner, 2026-11-03): a right-click on the card opens the inspector at once.
const openInspector = (scope) => {
  const main = scope.matches?.('.deck-editor-main') ? scope : scope.querySelector('.deck-editor-main');
  main.dispatchEvent(new Event('contextmenu', { cancelable: true }));
};

const REG = createRegistries(contentBundle);
// Keep the historical equipment filler allocation used by these edit plants.
const freshRun = (seed = 0x5eed) => createRunState({ seed, classId: 'reaver', registries: REG, combatExpansionVersion: 1 });
const ordinary = (run) => run.deck.find((c) => !c.equipmentRole && !c.grantedBy);
const editState = (run) => structuredClone({
  deck: run.deck, sideboard: run.sideboard, equipmentAttackSlotCount: run.equipmentAttackSlotCount,
  removedAttackSlotIds: run.removedAttackSlotIds, editMintCounter: run.editMintCounter,
  guards: run.deck.filter((c) => c.equipmentRole === 'guard').length,
});
setKeyBindings(null);

// ---- the model -------------------------------------------------------------

test('the counter reads "N / min–max" and the refusal is the rules\' sentence', () => {
  const run = freshRun();
  const n = run.deck.length;
  const inside = deckEditorModel({ registries: REG, run, settings: { deckMinSize: 1 } });
  assert.equal(inside.counter.text, `${n} / 1-∞`);
  assert.equal(inside.counter.outOfBounds, false);
  assert.equal(inside.done.disabled, false);
  const out = deckEditorModel({ registries: REG, run, settings: { deckMinSize: n + 5 } });
  assert.equal(out.counter.outOfBounds, true);
  assert.equal(out.done.disabled, true);
  assert.match(out.done.refusal, new RegExp(`\\b${n}\\b`));
  assert.match(out.done.refusal, new RegExp(`\\b${n + 5}\\b`));
  const capped = deckEditorModel({ registries: REG, run, settings: { deckMinSize: 1, deckMaxUnlimited: false, deckMaxSize: n + 2 } });
  assert.equal(capped.counter.text, `${n} / 1-${n + 2}`);
});

test('the curve counts the whole deck; filters and sort shape only the lists', () => {
  const run = freshRun();
  const model = deckEditorModel({ registries: REG, run, settings: {} });
  assert.equal(model.curve.reduce((sum, bar) => sum + bar.count, 0), run.deck.length);
  assert.ok(model.curve.some((bar) => bar.share === 1), 'the tallest bar is full height');
  const attacks = deckEditorModel({ registries: REG, run, settings: {}, view: { filters: { type: ['attack'] } } });
  assert.ok(attacks.deck.length > 0 && attacks.deck.every((row) => row.type === 'attack'));
  assert.equal(attacks.curve.reduce((sum, bar) => sum + bar.count, 0), run.deck.length, 'a filter never changes the curve');
  const byName = deckEditorModel({ registries: REG, run, settings: {}, view: { sort: 'name' } });
  const names = byName.deck.map((row) => row.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  // Y cycles: no filter → first type → … → back to no filter.
  let view = deckEditorView({});
  const seen = [];
  for (let i = 0; i < 20; i++) {
    view = nextFilterPreset(model, view);
    seen.push(JSON.stringify(deckEditorView(view).filters));
    if (!deckEditorView(view).filters.type.length && !deckEditorView(view).filters.source.length) break;
  }
  assert.ok(seen.length > 2, 'the cycle visits presets and wraps to none');
});

test('the collection: basics are ∞, every other card says owned and in deck, and a spent one greys out', () => {
  const run = freshRun();
  const model = deckEditorModel({ registries: REG, run, settings: {} });
  const basics = model.collection.filter((tile) => tile.unlimited);
  assert.deepEqual(basics.map((tile) => tile.key), ['basic:attack', 'basic:guard'], 'an equipped run offers its basics by role');
  assert.ok(basics.every((tile) => tile.countText.startsWith('∞') && tile.addable));
  const card = ordinary(run);
  const tile = model.collection.find((x) => x.key === `card:${deckVariantKey(card)}`);
  assert.equal(tile.addable, false, 'every owned copy is already in the deck');
  assert.match(tile.countText, /owned · \d+ in deck/);
  assert.match(tile.refusal, new RegExp(tile.name));
  assert.ok(model.deck.every((row) => row.removable && !row.locked), 'every owned card can leave the deck');
});

test('the session adds and removes through the rules, and Cancel restores everything it can change', () => {
  const run = freshRun();
  run.sideboard = [];
  const before = editState(run);
  const edit = openDeckEdit(REG, run, {});
  const card = ordinary(run);
  const strike = run.deck.find((c) => c.equipmentRole === 'attack' && !c.grantedBy);
  const guard = run.deck.find((c) => c.equipmentRole === 'guard' && !c.grantedBy);
  assert.equal(edit.remove(card.instanceId).ok, true);
  assert.equal(edit.remove(strike.instanceId).ok, true, 'a Strike retires its slot');
  assert.equal(edit.remove(guard.instanceId).ok, true);
  assert.equal(edit.add('basic:attack').ok, true, 'the retired slot comes back first');
  assert.equal(edit.add('basic:attack').ok, true, 'then the allocation grows');
  assert.equal(edit.add('basic:guard').ok, true);
  assert.equal(edit.add('basic:guard').ok, true, 'a fresh guard is minted');
  assert.ok(run.editMintCounter > (before.editMintCounter || 0), 'the edit spent mint numbers');
  assert.notEqual(run.equipmentAttackSlotCount, before.equipmentAttackSlotCount);
  const locked = run.deck.find((c) => c.grantedBy);
  const refused = edit.remove(locked.instanceId);
  assert.equal(refused.ok, true, 'item-owned cards can be set aside too');
  edit.cancel();
  assert.deepEqual(editState(run), before, 'both piles, the slot allocation, the guards and the mint counter are back');
  assert.throws(() => edit.add('basic:attack'), /closed/);
});

test('a limited card comes back from the sideboard, and a class Power past its limit is refused by name', () => {
  const run = freshRun();
  const edit = openDeckEdit(REG, run, {});
  const card = ordinary(run);
  edit.remove(card.instanceId);
  assert.equal(run.sideboard.at(-1).instanceId, card.instanceId);
  assert.equal(edit.add(`card:${card.cardId}`).ok, true);
  assert.ok(run.deck.some((c) => c.instanceId === card.instanceId), 'the same instance returns');
  const powerId = REG.classes.get('reaver').cardPool.find((id) => REG.cards.get(id).type === 'power');
  run.deck.push({ instanceId: 'p1', cardId: powerId, upgraded: false });
  run.sideboard.push({ instanceId: 'p2', cardId: powerId, upgraded: false });
  const refused = edit.add(`card:${powerId}`);
  assert.equal(refused.ok, false);
  assert.match(refused.refusal, new RegExp(REG.cards.get(powerId).name));
  const tile = deckEditorModel({ registries: REG, run, settings: {} }).collection.find((x) => x.key === `card:${deckVariantKey({ cardId: powerId })}`);
  assert.equal(tile.addable, false);
  assert.equal(tile.countText, '2 owned · 1 in deck');
  edit.cancel();
});

test('each variant is its own tile, and its tap moves that variant (Codex review on #1372)', () => {
  const run = freshRun();
  const powerId = REG.classes.get('reaver').cardPool.find((id) => REG.cards.get(id).type === 'power');
  // Two loose copies that differ only in `upgraded`, the plain one first, under the one-copy limit.
  run.sideboard = [
    { instanceId: 'plain', cardId: powerId, upgraded: false },
    { instanceId: 'better', cardId: powerId, upgraded: true, mods: [] },
  ];
  const model = deckEditorModel({ registries: REG, run, settings: {} });
  const tiles = model.collection.filter((tile) => tile.cardId === powerId);
  assert.equal(tiles.length, 2, 'the plain and the upgraded copy are two tiles');
  const upgradedTile = tiles.find((tile) => tile.upgraded);
  assert.equal(upgradedTile.name, REG.cards.get(powerId).name + '+', 'the upgraded tile shows the upgraded card');
  const edit = openDeckEdit(REG, run, {});
  assert.equal(edit.add(upgradedTile.key).ok, true);
  assert.ok(run.deck.some((c) => c.instanceId === 'better'), 'the tapped variant moved, not the first match');
  assert.ok(run.sideboard.some((c) => c.instanceId === 'plain'), 'the plain copy stays loose');
  const after = deckEditorModel({ registries: REG, run, settings: {} }).collection.filter((tile) => tile.cardId === powerId);
  assert.equal(after.find((tile) => !tile.upgraded).addable, false, 'the one-copy limit counts the card id across variants');
  // And it can come back out: the upgraded copy is never stranded.
  assert.equal(edit.remove('better').ok, true);
  assert.ok(run.sideboard.some((c) => c.instanceId === 'better'));
  edit.cancel();
});

test('set-aside basics: each kept variant is its own tile, shown and chosen as itself (Codex review on #1372)', () => {
  const modded = { instanceId: 'm1', cardId: 'defend', upgraded: false, mods: [Object.keys(REG.equipment.modFields || {})[0] || 'mod'] };
  const run = {
    class: 'reaver', editMintCounter: 0,
    deck: [{ instanceId: 's1', cardId: 'strike', upgraded: false }],
    sideboard: [{ instanceId: 'u1', cardId: 'strike', upgraded: true }, { instanceId: 'u2', cardId: 'strike', upgraded: true }, modded],
  };
  const model = deckEditorModel({ registries: REG, run, settings: {} });
  const strikePlus = model.collection.find((tile) => tile.key === `kept:${deckVariantKey(run.sideboard[0])}`);
  assert.ok(strikePlus, 'the kept Strike+ has its own tile');
  assert.equal(strikePlus.name, `${REG.cards.get('strike').name}+`, 'shown as the upgraded card');
  assert.equal(strikePlus.countText, '2 set aside · upgraded');
  assert.ok(model.collection.some((tile) => tile.key === `kept:${deckVariantKey(modded)}`), 'the modded Defend is another tile');
  assert.equal(model.collection.find((tile) => tile.key === 'basic:strike').upgraded, false, 'the ∞ tile is a fresh Strike');
  const upgradedOnly = deckEditorModel({ registries: REG, run, settings: {}, view: { filters: { upgraded: true } } });
  assert.deepEqual(upgradedOnly.collection.map((tile) => tile.key), [strikePlus.key], 'the Upgraded filter finds exactly the kept Strike+');
  const edit = openDeckEdit(REG, run, {});
  assert.equal(edit.add(`kept:${deckVariantKey(modded)}`).ok, true);
  assert.equal(run.deck.at(-1).instanceId, 'm1', 'the modded Defend tile restores exactly it');
  assert.equal(edit.add('basic:defend').ok, true);
  assert.equal(run.deck.at(-1).instanceId, 'edit:1', 'the ∞ Defend mints');
  edit.cancel();
});

test('an equipped run never splits a role basic: its upgrade comes from the source piece', () => {
  const run = freshRun();
  const strike = run.deck.find((c) => c.equipmentRole === 'attack' && !c.grantedBy);
  strike.upgraded = true;
  const edit = openDeckEdit(REG, run, {});
  edit.remove(strike.instanceId);
  const model = deckEditorModel({ registries: REG, run, settings: {} });
  // Sorted: the collection lists deck cards first (playtest 2026-11-17 item 45b), and this asks only which tiles exist.
  assert.deepEqual(model.collection.filter((tile) => tile.source === 'basic').map((tile) => tile.key).sort(), ['basic:attack', 'basic:guard'],
    'stampDeck restamps every attack copy from its weapon, so there is no kept variant to choose');
  assert.equal(edit.add('basic:attack').ok, true);
  const slots = [...run.deck, ...run.sideboard].map((c) => c.equipmentAttackSlotId).filter(Boolean);
  assert.equal(new Set(slots).size, slots.length, 'no two attack instances share a slot');
  edit.cancel();
});

test('a plain run: a kept Strike+ has its own tile, and the ∞ tile mints a new Strike', () => {
  const run = {
    class: 'reaver', editMintCounter: 0,
    deck: [{ instanceId: 's1', cardId: 'strike', upgraded: false }],
    sideboard: [{ instanceId: 's2', cardId: 'strike', upgraded: true }],
  };
  const model = deckEditorModel({ registries: REG, run, settings: {} });
  assert.deepEqual(model.collection.filter((tile) => tile.source === 'basic').map((tile) => tile.key),
    ['basic:strike', 'basic:defend', `kept:${deckVariantKey(run.sideboard[0])}`]);
  const edit = openDeckEdit(REG, run, {});
  assert.equal(edit.add('basic:strike').ok, true);
  assert.equal(run.deck.at(-1).instanceId, 'edit:1', 'minted, not the kept Strike+');
  assert.equal(edit.add(`kept:${deckVariantKey({ cardId: 'strike', upgraded: true })}`).ok, true);
  assert.equal(run.deck.at(-1).instanceId, 's2');
  edit.cancel();
});

test('equipment cards are removable for bare and namespaced owner refs', () => {
  const armament = REG.equipment.armaments[0];
  const armour = REG.equipment.armour.find((a) => a.classId && a.name);
  for (const [grantedBy, name] of [
    [armament.id, armament.name],
    [`armament/${armament.id}`, armament.name],
    [`armor/${armour.classId}/${armour.id}`, armour.name],
  ]) {
    const run = freshRun();
    run.deck.push({ instanceId: `lock-${grantedBy}`, cardId: 'strike', upgraded: false, equipmentRole: 'granted', grantedBy });
    const row = deckEditorModel({ registries: REG, run, settings: {} }).deck.find((r) => r.instanceId === `lock-${grantedBy}`);
    assert.equal(row.removable, true, `grantedBy '${grantedBy}' does not lock ${name}`);
    assert.equal(row.lockText, '');
  }
});

test('unordered, the deck list is one row per variant with a ×N count; ordered, one row per copy (SPEC §14.7, Codex review on #1372)', () => {
  // A fresh Starseer: its three attack-slot Strikes and two guard Defends are one row each.
  const fresh = createRunState({ seed: 0x5eed, classId: 'starseer', registries: REG, combatExpansionVersion: 1 });
  const freshModel = deckEditorModel({ registries: REG, run: fresh, settings: {} });
  const attacks = fresh.deck.filter((c) => c.equipmentRole === 'attack');
  const guards = fresh.deck.filter((c) => c.equipmentRole === 'guard');
  assert.ok(attacks.length > 1 && guards.length > 1);
  assert.equal(freshModel.deck.filter((row) => attacks.some((c) => row.instanceIds.includes(c.instanceId))).length, 1, 'one Strike row');
  assert.equal(freshModel.deck.find((row) => row.instanceIds.includes(attacks[0].instanceId)).countText, `×${attacks.length}`);
  assert.equal(freshModel.deck.find((row) => row.instanceIds.includes(guards[0].instanceId)).countText, `×${guards.length}`, 'one Defend row');
  assert.equal(deckEditorModel({ registries: REG, run: fresh, settings: { playInDeckOrder: true } }).deck.length, fresh.deck.length);
  const run = freshRun();
  run.deck.push({ instanceId: 'x1', cardId: 'strike', upgraded: false }, { instanceId: 'x2', cardId: 'strike', upgraded: false }, { instanceId: 'x3', cardId: 'strike', upgraded: true });
  const grouped = deckEditorModel({ registries: REG, run, settings: {} });
  const plain = grouped.deck.filter((row) => row.cardId === 'strike' && !row.upgraded && !row.locked && !row.instanceIds.some((id) => !['x1', 'x2'].includes(id)));
  assert.equal(plain.length, 1, 'two plain copies are one row');
  assert.equal(plain[0].count, 2);
  assert.equal(plain[0].countText, '×2');
  assert.equal(plain[0].instanceId, 'x2', 'the row removes its last copy');
  assert.equal(grouped.deck.find((row) => row.instanceIds.includes('x3')).count, 1, 'the upgraded copy is its own row');
  assert.equal(grouped.deck.reduce((sum, row) => sum + row.count, 0), run.deck.length, 'every copy is counted once');
  const ordered = deckEditorModel({ registries: REG, run, settings: { playInDeckOrder: true } });
  assert.equal(ordered.deck.length, run.deck.length, 'ordered: one row per copy');
  assert.ok(ordered.deck.every((row) => row.count === 1));
  // Removing from the grouped row takes one copy: the count drops.
  const edit = openDeckEdit(REG, run, {});
  assert.equal(edit.remove(plain[0].instanceId).ok, true);
  const after = deckEditorModel({ registries: REG, run, settings: {} }).deck.find((row) => row.instanceIds.includes('x1'));
  assert.equal(after.count, 1);
  edit.cancel();
});

test('every card type the content uses has its own filter label', async () => {
  const { has } = await import('../src/ui/strings.js');
  const types = [...new Set(REG.cards.all().map((def) => def.type))];
  for (const type of types) assert.ok(has(`deckEditor.type.${type}`), `uiStrings has deckEditor.type.${type}`);
});

test('a technique (a technique:* tag, not extractable) is its own source', () => {
  const run = freshRun();
  const def = REG.cards.get('quickCut');
  assert.ok(def.tags.some((tag) => tag.startsWith('technique:')) && !def.tags.includes('extractable'));
  run.sideboard = [{ instanceId: 'qc', cardId: 'quickCut', upgraded: false }];
  const model = deckEditorModel({ registries: REG, run, settings: {} });
  assert.equal(model.collection.find((tile) => tile.cardId === 'quickCut').source, 'technique');
  assert.ok(model.filters.source.some((chip) => chip.id === 'technique' && chip.label === 'Technique'));
  const only = deckEditorModel({ registries: REG, run, settings: {}, view: { filters: { source: ['technique'] } } });
  assert.ok(only.collection.length > 0 && only.collection.every((tile) => tile.source === 'technique'));
});

test('under play-in-deck-order the rows keep run.deck order and move one place at a time', () => {
  const run = freshRun();
  const settings = { playInDeckOrder: true };
  const edit = openDeckEdit(REG, run, settings);
  const [first, second] = run.deck;
  const model = deckEditorModel({ registries: REG, run, settings });
  assert.deepEqual(model.deck.map((row) => row.instanceId), run.deck.map((c) => c.instanceId));
  assert.equal(model.deck[0].canUp, false);
  assert.equal(model.deck[0].canDown, true);
  assert.equal(edit.move(first.instanceId, 1).ok, true);
  assert.deepEqual(run.deck.slice(0, 2).map((c) => c.instanceId), [second.instanceId, first.instanceId]);
  assert.equal(openDeckEdit(REG, freshRun(), {}).move(first.instanceId, 1).ok, false, 'no reorder without the setting');
  edit.cancel();
});

test('confirm succeeds only inside the bounds', () => {
  const run = freshRun();
  const edit = openDeckEdit(REG, run, { deckMinSize: run.deck.length + 1 });
  const refused = edit.confirm();
  assert.equal(refused.ok, false);
  assert.match(refused.refusal, /needs at least/);
  edit.add('basic:attack');
  assert.equal(edit.confirm().ok, true);
});

test('the doors: free opens the Armoury, restOnly only a deckEdit place\'s Rest, off none', () => {
  const shrine = locationServices(REG, locationTags(REG, 'shrine'));
  const camp = locationServices(REG, locationTags(REG, 'camp'));
  for (const id of ['shrine', 'inn']) assert.ok(locationTags(REG, id).includes('deckEdit'), `${id} carries deckEdit`);
  assert.equal(locationTags(REG, 'camp').includes('deckEdit'), false, 'the camp does not');
  // Deck editing is off by default (balanceDeck.json `editing`); the doors below turn it on.
  assert.deepEqual({ ...deckEditorDoors({ settings: {}, services: shrine }) }, { armoury: false, rest: false });
  assert.deepEqual({ ...deckEditorDoors({ settings: { deckEditing: true }, services: shrine }) }, { armoury: true, rest: false });
  assert.deepEqual({ ...deckEditorDoors({ settings: { deckEditing: true, deckEditingWhere: 'restOnly' }, services: shrine }) }, { armoury: false, rest: true });
  assert.deepEqual({ ...deckEditorDoors({ settings: { deckEditing: true, deckEditingWhere: 'restOnly' }, services: camp }) }, { armoury: false, rest: false });
  assert.deepEqual({ ...deckEditorDoors({ settings: { deckEditing: false }, services: shrine }) }, { armoury: false, rest: false });
  assert.deepEqual({ ...deckEditorDoors({ settings: {}, inCombat: true, services: shrine }) }, { armoury: false, rest: false });
});

// ---- the DOM ---------------------------------------------------------------


test('DOM: inspection is read-only; explicit actions, keyboard and pad edit; Done and Cancel', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom((dom, win) => {
    const run = freshRun();
    run.sideboard = [];
    const before = editState(run);
    const n = run.deck.length;
    let done = 0;
    let cancelled = 0;
    const editor = mountDeckEditor(document.body, {
      registries: REG, run, settings: { deckMinSize: n }, onDone: () => { done += 1; }, onCancel: () => { cancelled += 1; },
    });
    const root = editor.root;
    assert.equal(root.dataset.uiComponent, 'deck-editor');
    assert.ok(root.classList.contains('modal-veil'), 'a veil, so the focus cursor and the map keys defer to it');
    const counter = () => root.querySelector('.deck-editor-counter');
    const refusal = () => root.querySelector('#deck-editor-refusal');
    const doneButton = () => root.querySelector('#deck-editor-done');
    assert.equal(counter().textContent, `${n} / ${n}-∞`);
    assert.equal(doneButton().disabled, false);

    // Selection is read-only. Only the explicit inspector action changes a copy.
    const card = ordinary(run);
    root.querySelector(`.deck-editor-row[data-instance-id="${card.instanceId}"] .deck-editor-main`).click();
    assert.equal(run.deck.length, n, 'inspecting a deck copy does not remove it');
    openInspector(root.querySelector('.deck-editor-row .deck-editor-main[aria-pressed="true"]'));
    root.querySelector('[data-focus-key="selected-remove"]').click();
    assert.equal(run.deck.length, n - 1);
    assert.equal(counter().textContent, `${n - 1} / ${n}-∞`);
    assert.equal(counter().dataset.state, 'out');
    assert.equal(doneButton().disabled, true, 'Done is disabled out of bounds');
    assert.equal(doneButton().getAttribute('aria-disabled'), 'true');
    assert.equal(refusal().hasAttribute('hidden'), false, 'the refusal is shown');
    assert.match(refusal().textContent, new RegExp(`\\b${n - 1}\\b.*\\b${n}\\b`), 'and names the count and the bound');
    doneButton().click();
    assert.equal(done, 0, 'a disabled Done confirms nothing');

    // Tap its collection tile: the same instance comes back.
    root.querySelector(`.deck-editor-tile[data-key="card:${deckVariantKey(card)}"] .deck-editor-main`).click();
    assert.equal(run.deck.length, n - 1, 'inspecting a collection copy does not add it');
    openInspector(root.querySelector('.deck-editor-tile .deck-editor-main[aria-pressed="true"]'));
    root.querySelector('[data-focus-key="selected-add"]').click();
    assert.ok(run.deck.some((c) => c.instanceId === card.instanceId));
    assert.equal(refusal().hasAttribute('hidden'), true, 'back in bounds, no refusal');

    // ＋ on the Strike tile, － on a row.
    root.querySelector('.deck-editor-tile[data-key="basic:attack"] .deck-editor-step[data-action="add"]').click();
    assert.equal(run.deck.length, n + 1);
    const minus = root.querySelector(`.deck-editor-row[data-instance-id="${card.instanceId}"] .deck-editor-step[data-action="remove"]`);
    minus.click();
    assert.equal(run.deck.length, n);

    // The keyboard: focus the tile, press +; focus a row, press −.
    root.querySelector(`.deck-editor-tile[data-key="card:${deckVariantKey(card)}"] .deck-editor-main`).focus();
    win.dispatchEvent(new dom.Event('keydown', { key: '+' }));
    assert.equal(run.deck.length, n + 1, 'the window keydown listener adds the focused tile');
    root.querySelector(`.deck-editor-row[data-instance-id="${card.instanceId}"] .deck-editor-main`).focus();
    assert.equal(editor.dispatch({ family: 'keyboard', key: 'Delete' }), true);
    assert.equal(run.deck.length, n);

    // The gamepad: A on a focused tile adds it; RB/LB switch panes; A on a row removes it.
    root.querySelector('.deck-editor-tile[data-key="basic:guard"] .deck-editor-main').focus();
    assert.equal(editor.dispatch({ family: 'controller', button: 0 }), true);
    assert.equal(run.deck.length, n, 'pad A inspects the row');
    openInspector(root.querySelector('.deck-editor-tile[data-key="basic:guard"]'));
    root.querySelector('[data-focus-key="selected-add"]').focus();
    editor.dispatch({ family: 'controller', button: 0 });
    assert.equal(run.deck.length, n + 1);
    editor.dispatch({ family: 'controller', button: 5 });
    assert.equal(root.querySelector('.deck-editor-panes').dataset.active, 'deck', 'RB moves to the deck pane');
    const guardRow = run.deck.filter((c) => c.equipmentRole === 'guard').at(-1);
    root.querySelector(`.deck-editor-row[data-instance-id="${guardRow.instanceId}"] .deck-editor-main`).focus();
    editor.dispatch({ family: 'controller', button: 0 });
    openInspector(root.querySelector(`.deck-editor-row[data-instance-id="${guardRow.instanceId}"]`));
    root.querySelector('[data-focus-key="selected-remove"]').focus();
    editor.dispatch({ family: 'controller', button: 0 });
    assert.equal(run.deck.length, n);
    editor.dispatch({ family: 'controller', button: 4 });
    assert.equal(root.querySelector('.deck-editor-panes').dataset.active, 'collection', 'LB moves back');
    // Y cycles the filters: the first press turns a chip on.
    editor.dispatch({ family: 'controller', button: 3 });
    assert.ok(root.querySelectorAll('.deck-editor-chip.on').length >= 2, 'a filter chip and the sort chip are on');

    // B cancels: everything the session changed is back, and the veil is gone.
    editor.dispatch({ family: 'controller', button: 1 });
    document.querySelector('.confirmation-confirm').click();
    assert.equal(cancelled, 1);
    assert.deepEqual(editState(run), before, 'Cancel restores both piles, the slots, the guards and the mint counter');
    assert.equal(root.isConnected, false);
    assert.equal(editor.dispatch({ family: 'keyboard', key: '+' }), false, 'a closed editor answers nothing');
  });
});

test('DOM: Start confirms inside the bounds, and the Escape key cancels', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom((dom, win) => {
    const run = freshRun();
    let done = 0;
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: { deckMinSize: 1 }, onDone: () => { done += 1; } });
    editor.root.querySelector('.deck-editor-tile[data-key="basic:attack"] .deck-editor-main').click();
    openInspector(editor.root.querySelector('.deck-editor-tile[data-key="basic:attack"]'));
    editor.root.querySelector('[data-focus-key="selected-add"]').click();
    const size = run.deck.length;
    editor.dispatch({ family: 'controller', button: 9 });
    assert.equal(done, 1, 'Start is Done');
    assert.equal(run.deck.length, size, 'a confirmed edit stays');

    const again = freshRun();
    const before = editState(again);
    let cancelled = 0;
    const second = mountDeckEditor(document.body, { registries: REG, run: again, settings: {}, onCancel: () => { cancelled += 1; } });
    second.root.querySelector('.deck-editor-tile[data-key="basic:guard"] .deck-editor-step[data-action="add"]').click();
    win.dispatchEvent(new dom.Event('keydown', { key: 'Escape' }));
    document.querySelector('.confirmation-confirm').click();
    assert.equal(cancelled, 1);
    assert.deepEqual(editState(again), before);
  });
});

test('Reading Desk: text search is off by default (owner, 2026-10-11)', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    assert.equal(editor.root.querySelector('.deck-editor-search'), null, 'no collection search by default');
    assert.equal(editor.root.querySelector('[data-focus-key="deck-search"]'), null, 'no deck search by default');
    assert.equal(editor.root.querySelector('input[type="search"]'), null, 'no search input at all by default');
    assert.equal(editor.root.querySelector('[data-focus-key="scope:all"]'), null, 'redundant scope tabs are omitted');
    assert.equal(editor.root.querySelector('[data-focus-key="scope:deck"]'), null);
    assert.equal(editor.root.querySelector('[data-pane="collection"] .deck-editor-pane-title'), null, 'the header already reports the deck count');
    editor.close();
  });
});

test('Reading Desk: search accepts hotkey characters without mutating or closing the editor', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom((dom) => {
    const run = freshRun();
    const before = editState(run);
    const editor = mountDeckEditor(document.body, { registries: REG, run, search: true });
    const search = editor.root.querySelector('.deck-editor-search');
    search.focus();
    for (const key of ['+', '-', 'Delete', 'Backspace', 'Enter', ' ']) {
      assert.equal(editor.dispatch({ family: 'keyboard', key }), false, `${key} belongs to the search input`);
    }
    search.value = 'zzzz-no-card';
    search.dispatchEvent(new dom.Event('input'));
    assert.equal(editor.root.querySelectorAll('.deck-editor-tile').length, 0);
    assert.ok(editor.root.querySelector('.deck-editor-empty'));
    assert.deepEqual(editState(run), before);
    editor.close();
  });
});

test('Reading Desk: inspector uses one artwork background with independent cutout layers', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const { illustratedArtwork } = await import('../src/ui/components/illustratedCard.js');
  withDom(() => {
    const run = freshRun();
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    try {
      const tiles = deckEditorModel({ registries: REG, run }).collection.filter(tile => tile.equipmentEligible !== false);
      for (const tile of tiles.slice(0, 3)) {
        editor.root.querySelector(`[data-focus-key="tile:${tile.key}"]`).click();
        openInspector(editor.root.querySelector(`[data-focus-key="tile:${tile.key}"]`));
        const face = editor.root.querySelector('.deck-editor-reading .card');
        const images = face.querySelectorAll('[data-component="art"] .playing-card-art');
        assert.equal(images.length, 1, tile.name);
        assert.ok(images[0].classList.contains('playing-card-art'));
        const art = illustratedArtwork(tile.ref, face.dataset.cardId, { large: true, definition:resolveCard(REG,tile.ref), registries:REG });
        assert.equal(images[0].getAttribute('data-card-art'), art.kind);
        const cutouts = face.querySelectorAll('[data-card-art-component]');
        assert.equal(cutouts.length, art.componentArt?.sprites.filter(layer => layer.id !== 'background').length || 0);
        if (cutouts.length) {
          cutouts[0].dispatchEvent(new Event('error'));
          assert.notEqual(images[0].getAttribute('data-card-art'), 'simple');
          assert.equal(face.querySelectorAll('[data-card-art-component]').length, 0);
        }
        assert.equal(face.querySelector('.deck-editor-art'), null, 'no second Reading Desk artwork overlay');
      }
    } finally { editor.close(); }
  });
});

test('Reading Desk: footer omits Undo and Cancel restores the opening state after confirmation', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun(), before = editState(run);
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    editor.root.querySelector('.deck-editor-tile .deck-editor-step[data-action="add"]').click();
    assert.equal(run.deck.length, before.deck.length + 1);
    assert.equal(editor.root.querySelector('.deck-editor-undo'), null);
    assert.equal(editor.root.querySelector('#deck-editor-close'), null);
    editor.root.querySelector('#deck-editor-cancel').click();
    document.querySelector('.confirmation-confirm')?.click();
    document.querySelector('.confirmation-confirm')?.click();
    assert.deepEqual(editState(run), before);
  });
});

test('Reading Desk: deck search and Cards mode preserve the run and Back returns to deck', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(dom => {
    const run = freshRun(), before = editState(run);
    const editor = mountDeckEditor(document.body, { registries: REG, run, search: true });
    const search = editor.root.querySelector('[data-focus-key="deck-search"]');
    search.value = 'Gorefire';
    search.dispatchEvent(new dom.Event('input'));
    assert.equal(editor.root.querySelectorAll('.deck-editor-row').length, 1);
    editor.root.querySelector('[data-focus-key="display:cards"]').click();
    assert.ok(editor.root.querySelector('.deck-editor-row .deck-editor-art'));
    editor.root.querySelector('.deck-editor-row .deck-editor-main').click();
    openInspector(editor.root.querySelector('.deck-editor-row'));
    assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'inspect');
    editor.root.querySelector('[data-focus-key="inspect-back"]').click();
    assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'deck', 'Back returns to the source deck on desktop');
    assert.deepEqual(editState(run), before);
    editor.close();
  });
});

test('Reading Desk: thumbnail art follows the live style preference and retains legacy fallback', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const { applyCardArtStyle } = await import('../src/ui/cardArtStyle.js');
  withDom(dom => {
    applyCardArtStyle({});
    const run=freshRun(),before=editState(run);
    const editor=mountDeckEditor(document.body,{registries:REG,run,search:true});
    try {
      const search=editor.root.querySelector('[data-focus-key="deck-search"]');
      search.value='Gorefire';
      search.dispatchEvent(new dom.Event('input'));
      editor.root.querySelector('[data-focus-key="display:cards"]').click();
      const well=()=>editor.root.querySelector('.deck-editor-row .deck-editor-art');
      assert.equal(well().dataset.cardArt,'simple');
      well().querySelector('img').dispatchEvent(new dom.Event('error'));
      assert.equal(well().dataset.cardArt,'official');
      assert.equal(well().querySelector('[data-card-art-layers]'),null);
      applyCardArtStyle({cardArtStyle:'Legacy'});
      assert.equal(well().dataset.cardArt,'official');
      applyCardArtStyle({});
      assert.equal(well().dataset.cardArt,'simple');
      assert.deepEqual(editState(run),before);
    } finally {editor.close();applyCardArtStyle({});}
  });
});

test('Reading Desk: removed cards remain available and Undo restores their deck count', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    const reward = deckEditorModel({ registries: REG, run }).deck.find(row => row.cardId === 'gorefireSlash');
    editor.root.querySelector(`[data-focus-key="row-remove:${reward.groupKey}"]`).click();
    const removed = editor.root.querySelector(`.deck-editor-tile[data-key="card:${deckVariantKey(reward.ref)}"]`);
    assert.equal(removed.querySelector('.deck-editor-stepper-count').textContent, '0/1', 'owned cards remain available without another tab');
    removed.querySelector('.deck-editor-step[data-action="add"]').click();
    assert.equal([...editor.root.querySelectorAll('.deck-editor-tile .deck-editor-name')].some(node => node.textContent === reward.name), true);
    editor.close();
  });
});

test('Reading Desk: unordered decks expose both source tabs; library Inspect returns to the library', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun(), before = editState(run);
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    assert.equal(editor.root.querySelectorAll('.deck-editor-mobile-tabs .deck-editor-chip').length, 2);
    const tile = editor.root.querySelector('.deck-editor-tile[data-key="basic:guard"]');
    tile.querySelector('.deck-editor-main').click();
    openInspector(tile);
    assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'inspect');
    assert.ok(editor.root.querySelector('.deck-editor-inspector [data-focus-key="inspect-back"]'), 'the inspector stands over the list with Back');
    editor.root.querySelector('[data-focus-key="inspect-back"]').click();
    assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'collection');
    assert.deepEqual(editState(run), before);
    editor.close();
  });
});

test('Reading Desk: the first press anywhere on a card opens Inspect without editing it', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom((dom) => {
    const run = freshRun();
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    const view = () => editor.root.querySelector('.deck-editor').dataset.mobileView;
    const tile = () => editor.root.querySelector('.deck-editor-tile[data-key="basic:guard"]');
    const pressArt = () => {
      const main = tile().querySelector('.deck-editor-main');
      main.dispatchEvent(new dom.Event('pointerdown', { target: main.querySelector('.deck-editor-art') }));
      main.click();
    };
    const before = editState(run);
    pressArt();
    assert.equal(view(), 'inspect', 'the first press opens Inspect');
    assert.equal(tile().querySelector('.deck-editor-inline-inspect'), null, 'no (i) badge is drawn');
    editor.root.querySelector('[data-focus-key="inspect-back"]').click();
    tile().querySelector('.deck-editor-main').click();
    assert.equal(view(), 'inspect', 'a press outside the artwork opens Inspect too');
    assert.deepEqual(editState(run), before, 'opening and closing Inspect moves no copies');
    editor.close();
  });
});

test('Reading Desk: removing the inspected final copy returns Back to the source deck', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    const reward = deckEditorModel({ registries: REG, run }).deck.find(row => row.cardId === 'gorefireSlash');
    assert.equal(reward.count, 1);
    editor.root.querySelector(`[data-focus-key="row:${reward.groupKey}"]`).click();
    openInspector(editor.root.querySelector(`[data-focus-key="row:${reward.groupKey}"]`));
    editor.root.querySelector('[data-focus-key="selected-remove"]').click();
    assert.equal(run.deck.some(card => card.instanceId === reward.instanceId), false);
    editor.root.querySelector('[data-focus-key="inspect-back"]').click();
    assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'deck');
    editor.close();
  });
});

test('Reading Desk: pane switching and redraw skip rows inside collapsed deck groups', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(dom => {
    const run = freshRun(), before = editState(run);
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    const collapse = () => {
      for (const group of editor.root.querySelectorAll('.deck-editor-group')) {
        group.open = false;
        group.dispatchEvent(new dom.Event('toggle'));
      }
    };
    collapse();
    editor.dispatch({ family: 'controller', button: 5 });
    assert.equal(document.activeElement.dataset.focusKey, 'display:list', 'a focus restore never lands in the search box');
    assert.equal(editor.dispatch({ family: 'keyboard', key: '-' }), false);
    assert.deepEqual(editState(run), before, 'a hidden row is never removed');
    assert.ok([...editor.root.querySelectorAll('.deck-editor-group')].every(group => !group.open));

    // A selected row may disappear under a collapsed group between draws.
    // Restoration must choose a control rather than the hidden row, and never the search box.
    editor.root.querySelector('.deck-editor-row .deck-editor-main').focus();
    collapse();
    editor.root.querySelector('.deck-editor-tile .deck-editor-step[data-action="add"]').click();
    assert.equal(document.activeElement.dataset.focusKey, 'tile-add:basic:attack', 'the pressed ＋ keeps focus');
    assert.notEqual(document.activeElement.tagName, 'INPUT', 'never the search box');
    assert.equal(run.deck.length, before.deck.length + 1);
    // The ＋ and － of one tile are one control group: － on the focused ＋ takes back the copy ＋ added.
    assert.equal(editor.dispatch({ family: 'keyboard', key: '-' }), true);
    assert.equal(run.deck.length, before.deck.length, 'the copy ＋ added is taken back');
    editor.close();
  });
});

test('Reading Desk: an equipment-granted card can be inspected and removed to the library', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const before = editState(run);
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    const granted = run.deck.find(card => card.grantedBy);
    const row = editor.root.querySelector(`.deck-editor-row[data-instance-id="${granted.instanceId}"] .deck-editor-main`);
    row.click();
    openInspector(row.closest('.deck-editor-item'));
    assert.equal(editor.root.querySelector('[data-focus-key="selected-remove"]').disabled, false);
    assert.deepEqual(editState(run), before);
    editor.root.querySelector('[data-focus-key="selected-remove"]').click();
    assert.equal(run.deck.some(card => card.instanceId === granted.instanceId), false);
    assert.ok(run.sideboard.some(card => card.instanceId === granted.instanceId));
    editor.close();
  });
});

test('Reading Desk: shared glossary explains repeated keywords once', async () => {
  const { keywordExplanations } = await import('../src/ui/components/tooltipGlossary.js');
  const rows = keywordExplanations(REG, 'Gain 3 Block. Keep Block.');
  assert.equal(rows.filter(row => row.name.toLowerCase() === 'block').length, 1);
  assert.match(rows.find(row => row.name.toLowerCase() === 'block').explanation, /attack damage/i);
});

test('Reading Desk: the I key on a focused card opens the inspector, with no (i) badge', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const editor = mountDeckEditor(document.body, { registries: REG, run: freshRun() });
    const main = editor.root.querySelector('.deck-editor-tile[data-key="basic:guard"] .deck-editor-main');
    main.dispatchEvent(new Event('keydown', { key: 'i', cancelable: true }));
    assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'inspect');
    assert.equal(editor.root.querySelector('.deck-editor-inline-inspect'), null);
    editor.close();
  });
});

test('Reading Desk: selecting a card opens Inspect without an (i) or changing the deck', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun(), before = editState(run);
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    const row = editor.root.querySelector('.deck-editor-tile[data-key="basic:guard"]');
    assert.equal(row.querySelector('.deck-editor-inline-inspect'), null, 'no (i) badge is drawn');
    row.querySelector('.deck-editor-main').click();
    assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'inspect');
    assert.deepEqual(editState(run), before);
    openInspector(row);
    assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'inspect');
    assert.equal(editor.root.querySelector('.deck-editor-reading .card').dataset.cardId, 'defend');
    assert.equal(editor.root.querySelector('.deck-editor-animation'), null, 'animation is hidden until requested');
    assert.deepEqual(editState(run), before);
    editor.close();
  });
});

test('DOM: a held row moves with the arrows under play-in-deck-order', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const [first, second] = run.deck;
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: { playInDeckOrder: true } });
    editor.root.querySelector(`.deck-editor-row[data-instance-id="${first.instanceId}"] .deck-editor-main`).focus();
    assert.equal(editor.dispatch({ family: 'controller', button: 2 }), true, 'X picks the focused row up');
    assert.ok(editor.root.querySelector(`.deck-editor-row[data-instance-id="${first.instanceId}"]`).classList.contains('held'));
    editor.dispatch({ family: 'controller', button: 13 });
    assert.deepEqual(run.deck.slice(0, 2).map((c) => c.instanceId), [second.instanceId, first.instanceId], 'D-pad down moves it');
    editor.dispatch({ family: 'keyboard', key: 'ArrowUp' });
    assert.equal(run.deck[0].instanceId, first.instanceId, 'the arrow key moves it back');
    editor.dispatch({ family: 'controller', button: 0 });
    assert.equal(editor.root.querySelector('.deck-editor-row.held'), null, 'A drops it');
    editor.root.querySelector(`.deck-editor-row[data-instance-id="${second.instanceId}"] .deck-editor-order[data-action="up"]`).click();
    assert.equal(run.deck[0].instanceId, second.instanceId, 'the ▲ button reorders too');
    editor.close();
  });
});

test('DOM: a finger drag moves cards between panes and reorders rows (pointer events, Codex review on #1372)', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom((dom) => {
    const run = freshRun();
    const settings = { playInDeckOrder: true, deckMinSize: 1 };
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings, dragHoldMs: 0 });
    const root = editor.root;
    // Hit-testing: the release point names the element under it.
    let under = null;
    document.elementFromPoint = () => under;
    const fire = (node, type, x, y, pointerType = 'touch') => node.dispatchEvent(new dom.Event(type, {
      bubbles: true, pointerId: 7, pointerType, button: 0, clientX: x, clientY: y,
    }));
    const drag = (source, target, pointerType) => {
      fire(source, 'pointerdown', 10, 10, pointerType);
      under = target;
      fire(source, 'pointermove', 10, 60, pointerType);
      fire(source, 'pointerup', 10, 60, pointerType);
      under = null;
    };
    const card = ordinary(run);
    const rowMain = (id) => root.querySelector(`.deck-editor-row[data-instance-id="${id}"] .deck-editor-main`);
    const pane = (id) => root.querySelector(`[data-pane="${id}"]`);
    const size = run.deck.length;

    // A row dropped on the collection pane leaves the deck.
    drag(rowMain(card.instanceId), pane('collection').querySelector('.deck-editor-list'));
    assert.equal(run.deck.length, size - 1);
    assert.ok(run.sideboard.some((c) => c.instanceId === card.instanceId));
    // Its tile dropped on the deck pane comes back.
    const tileMain = root.querySelector(`.deck-editor-tile[data-key="card:${deckVariantKey(card)}"] .deck-editor-main`);
    drag(tileMain, pane('deck').querySelector('.deck-editor-pane-title'));
    assert.equal(run.deck.length, size);
    assert.ok(run.deck.some((c) => c.instanceId === card.instanceId), 'the same instance returns');
    // A row dropped on another row takes its place.
    const [first, second] = run.deck;
    drag(rowMain(second.instanceId), root.querySelector(`.deck-editor-row[data-instance-id="${first.instanceId}"]`));
    assert.equal(run.deck[0].instanceId, second.instanceId, 'reordered by the drop');
    // A press that never passes the slop is a tap, left to the click path.
    const before = run.deck.map((c) => c.instanceId);
    fire(rowMain(first.instanceId), 'pointerdown', 10, 10);
    under = pane('collection');
    fire(rowMain(first.instanceId), 'pointermove', 12, 13);
    fire(rowMain(first.instanceId), 'pointerup', 12, 13);
    assert.deepEqual(run.deck.map((c) => c.instanceId), before, 'a short press drags nothing');
    // A tile let go outside any target changes nothing.
    drag(root.querySelector('.deck-editor-tile[data-key="basic:attack"] .deck-editor-main'), null);
    assert.deepEqual(run.deck.map((c) => c.instanceId), before, 'no target, no move');
    editor.close();

    // With the real hold, a finger that moves at once is scrolling, not dragging.
    const again = freshRun();
    const held = mountDeckEditor(document.body, { registries: REG, run: again, settings: { deckMinSize: 1 } });
    const target = again.deck.find((c) => !c.equipmentRole && !c.grantedBy);
    const main = held.root.querySelector(`.deck-editor-row[data-instance-id="${target.instanceId}"] .deck-editor-main`);
    fire(main, 'pointerdown', 10, 10);
    under = held.root.querySelector('[data-pane="collection"]');
    fire(main, 'pointermove', 10, 80);
    fire(main, 'pointerup', 10, 80);
    assert.ok(again.deck.includes(target), 'a swipe before the hold scrolls instead');
    held.close();
    delete document.elementFromPoint;
  });
});

test('DOM: the editor is a real modal — Tab wraps inside it, and the page under it is inert', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom((dom, win) => {
    // The page the editor opens over: the map header's Save & quit and a Deck door.
    const app = document.createElement('div');
    app.id = 'app';
    const saveQuit = document.createElement('button');
    saveQuit.setAttribute('data-map-quit', '');
    const door = document.createElement('button');
    door.setAttribute('data-map-deck', '');
    app.append(saveQuit, door);
    document.body.append(app);
    const run = freshRun();
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    assert.equal(app.hasAttribute('inert'), true, 'everything beside the veil is inert');
    const panel = editor.root.querySelector('.deck-editor');
    assert.equal(panel.getAttribute('aria-modal'), 'true');
    const controls = [...panel.querySelectorAll('button')].filter((b) => !b.disabled);
    const [first, last] = [controls[0], controls.at(-1)];
    last.focus();
    win.press('Tab');
    assert.equal(document.activeElement, first, 'Tab from the last control wraps to the first');
    win.press('Tab', { shiftKey: true });
    assert.equal(document.activeElement, last, 'Shift+Tab from the first wraps to the last');
    // Focus that has escaped the panel is pulled back in, never onto the page.
    saveQuit.focus();
    win.press('Tab');
    assert.ok(panel.contains(document.activeElement), 'Tab from outside lands inside the editor');
    assert.notEqual(document.activeElement, saveQuit);
    assert.notEqual(document.activeElement, door);
    // Escape reaches the modal shell and cancels (topmost modal only).
    win.press('Escape');
    assert.equal(editor.root.isConnected, false);
    assert.equal(app.hasAttribute('inert'), false, 'closing gives the page back');
  });
});

test('DOM: [ and ] switch panes once, through input.js\'s real listener', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const { initInput } = await import('../src/ui/input.js');
  withDom((dom, win) => {
    initInput({ getSettings: () => ({}) });
    const editor = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: {} });
    const active = () => editor.root.querySelector('.deck-editor-panes').dataset.active;
    assert.equal(active(), 'collection');
    win.press(']');
    assert.equal(active(), 'deck', '] moves to the deck pane (once)');
    win.press(']');
    assert.equal(active(), 'collection', 'and again wraps back');
    win.press('[');
    assert.equal(active(), 'deck', '[ moves the other way');
    editor.close();
  });
});

test('DOM: under Play in deck order no sort chip is offered', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const ordered = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: { playInDeckOrder: true } });
    const sortChips = (editor) => editor.root.querySelectorAll('.deck-editor-chip').filter((c) => String(c.dataset.focusKey).startsWith('sort:'));
    assert.equal(sortChips(ordered).length, 0);
    ordered.close();
    const sorted = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: {} });
    assert.equal(sortChips(sorted).length, 5);
    sorted.close();
  });
});

test('DOM: Enter on the Rest card through input.js\'s real listener opens exactly one editor (Codex review on #1372)', async () => {
  const { mountRest } = await import('../src/ui/screens/rest.js');
  const { createLocationVisit } = await import('../src/engine/locations.js');
  const { initInput, focusElement } = await import('../src/ui/input.js');
  withDom((dom, win) => {
    initInput({ getSettings: () => ({}) });
    const run = freshRun();
    const app = document.createElement('main');
    app.id = 'app';
    document.body.append(app);
    const visit = createLocationVisit({ run, registries: REG, rng: null }, 'shrine', {});
    let opened = 0;
    mountRest(app, { registries: REG, run, meta: { settings: {} }, onDone() {}, visit, deckEditor: { onOpen: () => { opened += 1; } } });
    const card = app.querySelector('#deck-opt');
    card.focus();
    focusElement(card);
    win.press('Enter');
    assert.ok(opened <= 1, `Enter opened the editor ${opened} times`);
    // With no focus cursor on it (a plain browser Enter on the focused card), the card's own handler opens it once.
    opened = 0;
    const plain = new dom.Event('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    card.dispatchEvent(plain);
    assert.equal(opened, 1, 'the card\'s own Enter opens it once');
    const consumed = new dom.Event('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    consumed.preventDefault();
    card.dispatchEvent(consumed);
    assert.equal(opened, 1, 'a keydown already consumed opens nothing more');
    app.remove();
  });
});

test('DOM: a grouped deck row shows ×N and its － takes one copy', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    run.deck.push({ instanceId: 'x1', cardId: 'strike', upgraded: false }, { instanceId: 'x2', cardId: 'strike', upgraded: false });
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const row = () => editor.root.querySelector('.deck-editor-row[data-instance-id="x2"]') || editor.root.querySelector('.deck-editor-row[data-instance-id="x1"]');
    assert.equal(row().querySelector('.deck-editor-count').textContent, '×2');
    row().querySelector('.deck-editor-step[data-action="remove"]').click();
    assert.ok(!run.deck.some((c) => c.instanceId === 'x2') && run.deck.some((c) => c.instanceId === 'x1'), 'one copy left');
    assert.equal(row().querySelector('.deck-editor-count').textContent, '×1', 'single and multiple copies share the count column');
    editor.close();
  });
});

test('DOM: removing a deck card by its － keeps focus off the search box (no phone keyboard)', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const minus = editor.root.querySelector('.deck-editor-row .deck-editor-step[data-action="remove"]');
    assert.ok(minus, 'a deck row carries a − button');
    minus.focus();
    minus.click();
    const active = document.activeElement;
    assert.ok(active, 'something keeps focus');
    assert.notEqual(active.tagName, 'INPUT', 'a removal never focuses a search input');
    assert.notEqual(active.tagName, 'TEXTAREA', 'a removal never focuses a text area');
    editor.close();
  });
});

test('DOM: a known attack card shows its stance type on the row and in the inspector', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const strike = deckEditorModel({ registries: REG, run, settings: {} }).deck.find(row => row.cardId === 'strike');
    assert.ok(strike, 'the starting deck holds a Strike');
    const row = editor.root.querySelector(`.deck-editor-row[data-instance-id="${strike.instanceId}"]`)
      || [...editor.root.querySelectorAll('.deck-editor-row')].find(node => node.querySelector('.deck-editor-name')?.textContent === strike.name);
    const stance = row.querySelector('.deck-editor-stance');
    assert.ok(stance, 'the row carries a stance label');
    assert.equal(stance.textContent, 'Stance · Attack');
    assert.equal(stance.dataset.stance, 'attack');
    row.querySelector('.deck-editor-main').click();
    openInspector(row);
    const reason = editor.root.querySelector('.deck-editor-inspector .deck-editor-selected-reason');
    // The deck action can set this copy aside, so an unrelated Add refusal
    // must not appear beside its available Add to library action.
    assert.equal(reason?.textContent, 'Item-owned · Stance · Attack', 'the stance follows the source without an unrelated refusal');
    assert.equal(editor.root.querySelector('.deck-editor-inspector .deck-editor-reading .deck-editor-stance'), null, 'no stance label over the card face');
    // A library tile with no refusal names the stance on the reason line.
    const clean = deckEditorModel({ registries: REG, run, settings: {} }).collection.find(tile => tile.addable && !tile.refusal && tile.equipmentEligible !== false);
    assert.ok(clean, 'a library card can be added');
    const cleanTile = editor.root.querySelector(`.deck-editor-tile[data-key="${clean.key}"]`);
    cleanTile.querySelector('.deck-editor-main').click();
    openInspector(cleanTile);
    const cleanReason = editor.root.querySelector('.deck-editor-inspector .deck-editor-selected-reason');
    const cleanStance = cleanTile.querySelector('.deck-editor-stance').textContent;
    assert.ok(cleanReason?.textContent.endsWith(` · ${cleanStance}`), 'the stance follows the count on the reason line');
    editor.close();
  });
});

test('DOM: a library tile － takes one deck copy out and its count falls; － is disabled at zero', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const n = run.deck.length;
    const variant = deckVariantKey(run.deck.find(c => c.cardId === 'gorefireSlash'));
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const count = (key) => Number(editor.root.querySelector(`.deck-editor-tile[data-key="${key}"] .deck-editor-stepper-count`).textContent.split('/')[0]);
    const strikeBefore = count('basic:attack');
    assert.ok(strikeBefore >= 1, 'the starting deck holds a Strike');
    editor.root.querySelector('.deck-editor-tile[data-key="basic:attack"] .deck-editor-step[data-action="remove"]').click();
    assert.equal(run.deck.length, n - 1, 'one copy is taken out');
    assert.equal(count('basic:attack'), strikeBefore - 1, 'the tile count falls by one');

    // The Gorefire copy is the last of its variant: after its row is removed,
    // the tile's count is zero and its － is disabled.
    const reward = deckEditorModel({ registries: REG, run, settings: {} }).deck.find(row => row.cardId === 'gorefireSlash');
    editor.root.querySelector(`[data-focus-key="row-remove:${reward.groupKey}"]`).click();
    assert.equal(count(`card:${variant}`), 0);
    const minus = editor.root.querySelector(`.deck-editor-tile[data-key="card:${variant}"] .deck-editor-step[data-action="remove"]`);
    assert.equal(minus.hasAttribute('disabled'), true, '－ is disabled at zero');
    minus.click();
    assert.equal(run.deck.length, n - 2, 'a disabled － takes nothing');
    editor.close();
  });
});

test('DOM: a pressed － keeps focus; when its copy runs out, focus moves to the ＋ in the same row', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const variant = deckVariantKey(run.deck.find(c => c.cardId === 'gorefireSlash'));
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const minus = editor.root.querySelector(`.deck-editor-tile[data-key="card:${variant}"] .deck-editor-step[data-action="remove"]`);
    minus.focus();
    minus.click();
    assert.equal(document.activeElement.dataset.focusKey, `tile-add:card:${variant}`, 'the copy ran out: focus is on the ＋ in the same row');
    assert.notEqual(document.activeElement.tagName, 'INPUT');
    editor.close();
  });
});

test('DOM: on a phone unordered and ordered decks both switch source panes with the pad', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'matchMedia');
  const previous = globalThis.matchMedia;
  globalThis.matchMedia = (query) => ({ matches: query === '(max-width: 1000px)' });
  try {
    withDom(() => {
      const unordered = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: {} });
      assert.equal(unordered.dispatch({ family: 'controller', button: 5 }), true, 'RB switches to the deck on a phone');
      assert.equal(unordered.root.querySelector('.deck-editor-panes').dataset.active, 'deck');
      assert.equal(unordered.root.querySelector('.deck-editor').dataset.mobileView, 'deck');
      assert.equal(unordered.dispatch({ family: 'controller', button: 4 }), true);
      assert.equal(unordered.root.querySelector('.deck-editor').dataset.mobileView, 'collection');
      unordered.close();
      const ordered = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: { playInDeckOrder: true } });
      assert.equal(ordered.dispatch({ family: 'controller', button: 5 }), true, 'RB switches an ordered deck');
      assert.equal(ordered.root.querySelector('.deck-editor').dataset.mobileView, 'deck');
      ordered.close();
    });
  } finally {
    if (had) globalThis.matchMedia = previous; else delete globalThis.matchMedia;
  }
});

test('DOM: a spent inspector transfer hands focus to Back', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const variant = deckVariantKey(run.deck.find(c => c.cardId === 'gorefireSlash'));
    // Exactly one library copy: adding it leaves the tile with nothing to add.
    run.sideboard = [...run.sideboard.filter(c => deckVariantKey(c) !== variant),
      { ...structuredClone(run.deck.find(c => deckVariantKey(c) === variant)), instanceId: 'loose-gorefire' }];
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    editor.root.querySelector(`.deck-editor-tile[data-key="card:${variant}"] .deck-editor-main`).click();
    openInspector(editor.root.querySelector(`.deck-editor-tile[data-key="card:${variant}"]`));
    const add = editor.root.querySelector('.deck-editor-inspector [data-focus-key="selected-add"]');
    add.focus();
    add.click();
    assert.equal(run.deck.filter(c => deckVariantKey(c) === variant).length, 2);
    assert.equal(document.activeElement.dataset.focusKey, 'inspect-back', 'focus stays in the inspector on Back');
    editor.close();
  });
});

test('DOM: a basic deck row offers Add to library and transfers one copy', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const n = run.deck.length;
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const strike = deckEditorModel({ registries: REG, run, settings: {} }).deck.find(row => row.tileKey === 'basic:attack');
    assert.ok(strike, 'a basic deck row names its own basic tile');
    editor.root.querySelector(`[data-focus-key="row:${strike.groupKey}"]`).click();
    openInspector(editor.root.querySelector(`[data-focus-key="row:${strike.groupKey}"]`));
    const transfer = editor.root.querySelector('.deck-editor-inspector [data-focus-key="selected-remove"]');
    assert.equal(editor.root.querySelector('.deck-editor-inspector [data-focus-key="selected-add"]'), null);
    assert.equal(transfer.textContent, 'Add to library');
    assert.equal(transfer.disabled, false);
    transfer.click();
    assert.equal(run.deck.length, n - 1, 'one basic leaves the deck');
    assert.ok(run.sideboard.some(card => card.instanceId === strike.instanceId));
    editor.close();
  });
});

test('DOM: － on a focused collection tile removes one copy from the keyboard', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const n = run.deck.length;
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    editor.root.querySelector('.deck-editor-tile[data-key="basic:attack"] .deck-editor-main').focus();
    assert.equal(editor.dispatch({ family: 'keyboard', key: '-' }), true);
    assert.equal(run.deck.length, n - 1, 'one copy out');
    editor.close();
  });
});

test('a plain run: the mint tile removes plain copies only; a set-aside copy in the deck belongs to its kept tile', () => {
  const run = {
    class: 'reaver', editMintCounter: 0,
    deck: [
      { instanceId: 'p1', cardId: 'strike', upgraded: false },
      { instanceId: 'u1', cardId: 'strike', upgraded: true },
      { instanceId: 'p2', cardId: 'strike', upgraded: false },
    ],
    sideboard: [],
  };
  const model = deckEditorModel({ registries: REG, run, settings: {} });
  const kept = `kept:${deckVariantKey(run.deck[1])}`;
  const mint = model.collection.find((tile) => tile.key === 'basic:strike');
  assert.equal(mint.inDeck, 2, 'the mint counts plain copies only');
  assert.equal(mint.removeInstanceId, 'p2', 'the mint removes the last PLAIN copy');
  const keptTile = model.collection.find((tile) => tile.key === kept);
  assert.ok(keptTile, 'the deck-held set-aside copy has a kept tile');
  assert.equal(keptTile.inDeck, 1);
  assert.equal(keptTile.removeInstanceId, 'u1');
  assert.equal(keptTile.removable, true);
  assert.equal(keptTile.addable, false, 'nothing to restore with no sideboard copy');
  const row = model.deck.find((r) => r.instanceId === 'u1' || r.groupKey === 'u1');
  assert.ok(row, 'the upgraded copy is its own deck row');
  assert.equal(row.tileKey, kept, 'an inspected set-aside deck row resolves to the kept tile');
  const plainRow = model.deck.find((r) => r.tileKey === 'basic:strike');
  assert.ok(plainRow, 'a plain deck row resolves to the mint tile');
  // Removing through the kept tile takes the upgraded copy, not a plain one.
  const edit = openDeckEdit(REG, run, {});
  assert.equal(edit.remove(keptTile.removeInstanceId).ok, true);
  assert.equal(run.deck.some((c) => c.instanceId === 'u1'), false);
  assert.equal(run.deck.filter((c) => !c.upgraded).length, 2, 'both plain copies stay');
  edit.cancel();
});

test('a set-aside variant in the deck with no sideboard copy: add is refused cleanly, not thrown', () => {
  const run = {
    class: 'reaver', editMintCounter: 0,
    deck: [{ instanceId: 'u1', cardId: 'strike', upgraded: true }],
    sideboard: [],
  };
  const key = `kept:${deckVariantKey(run.deck[0])}`;
  const edit = openDeckEdit(REG, run, {});
  assert.doesNotThrow(() => edit.add(key));
  assert.equal(edit.add(key).ok, false);
  edit.cancel();
});

test('DOM: the inspector offers only the transfer appropriate to its source', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const n = run.deck.length;
    const card = run.deck.find(c => c.cardId === 'gorefireSlash');
    const variant = deckVariantKey(card);
    // No copy of Gorefire outside the deck: its library tile has nothing to add.
    run.sideboard = run.sideboard.filter(c => deckVariantKey(c) !== variant);
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const model = () => deckEditorModel({ registries: REG, run, settings: {} });
    const add = () => editor.root.querySelector('.deck-editor-inspector [data-focus-key="selected-add"]');
    const remove = () => editor.root.querySelector('.deck-editor-inspector [data-focus-key="selected-remove"]');
    const off = (node) => !node || node.disabled === true || node.hasAttribute('disabled');
    const inspectDeckRow = (groupKey) => {
      editor.root.querySelector(`[data-focus-key="row:${groupKey}"]`).click();
      openInspector(editor.root.querySelector(`[data-focus-key="row:${groupKey}"]`));
    };

    // The deck offers only Add to library, even if the library owns copies.
    inspectDeckRow(model().deck.find(row => row.cardId === 'gorefireSlash').groupKey);
    assert.equal(add(), null, 'the deck inspector has no Add to deck action');
    assert.equal(off(remove()), false, 'Remove is on');
    remove().click();
    assert.equal(run.deck.some(copy => copy.instanceId === card.instanceId), false, 'the inspected copy moved');

    // Its library tile now has a copy outside the deck: Add is on, Remove is off on the tile.
    editor.root.querySelector(`.deck-editor-tile[data-key="card:${variant}"] .deck-editor-main`).click();
    openInspector(editor.root.querySelector(`.deck-editor-tile[data-key="card:${variant}"]`));
    assert.equal(off(add()), false, 'Add is on for a library copy');
    assert.equal(remove(), null, 'the library inspector has no Add to library action');
    add().click();
    assert.equal(run.deck.length, n, 'Add put a copy back in the deck');
    assert.ok(run.deck.some(c => deckVariantKey(c) === variant), 'the copy is the same variant');
    editor.close();
  });
});

test('DOM: unordered phone source tabs transfer one duplicate copy and Back preserves the source', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const original = run.deck.find(card => card.cardId === 'gorefireSlash');
    const variant = deckVariantKey(original);
    run.deck.push({ ...structuredClone(original), instanceId: 'deck-duplicate' });
    run.sideboard.push(
      { ...structuredClone(original), instanceId: 'library-duplicate-1' },
      { ...structuredClone(original), instanceId: 'library-duplicate-2' },
    );
    const previousMedia = globalThis.matchMedia;
    globalThis.matchMedia = query => ({ matches: query === '(max-width: 1000px)' });
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    try {
      const initial = editState(run);
      const view = () => editor.root.querySelector('.deck-editor').dataset.mobileView;
      assert.equal(view(), 'collection', 'the default view remains the library');
      editor.root.querySelector('[data-focus-key="mobile:deck"]').click();
      assert.equal(view(), 'deck', 'the unordered phone can reach actual deck copies');
      const deckRow = deckEditorModel({ registries: REG, run }).deck.find(row => row.cardId === original.cardId);
      editor.root.querySelector(`[data-focus-key="row:${deckRow.groupKey}"]`).click();
      assert.equal(editor.root.querySelector('.deck-editor-selected-buttons').children.length, 1);
      const toLibrary = editor.root.querySelector('[data-focus-key="selected-remove"]');
      assert.equal(toLibrary.textContent, 'Add to library');
      toLibrary.click();
      assert.equal(run.deck.length, initial.deck.length - 1);
      assert.equal(run.sideboard.length, initial.sideboard.length + 1);
      assert.ok(run.sideboard.some(card => card.instanceId === deckRow.instanceId), 'the inspected instance moved');
      assert.equal(run.deck.filter(card => deckVariantKey(card) === variant).length, 1, 'the other deck copy remains');
      editor.root.querySelector('[data-focus-key="inspect-back"]').click();
      assert.equal(view(), 'deck', 'Back returns to Your Deck');
      editor.root.querySelector('[data-focus-key="mobile:collection"]').click();
      editor.root.querySelector(`.deck-editor-tile[data-key="card:${variant}"] .deck-editor-main`).click();
      assert.equal(editor.root.querySelector('[data-focus-key="selected-remove"]'), null);
      const beforeBack = editState(run);
      editor.root.querySelector('[data-focus-key="inspect-back"]').click();
      assert.deepEqual(editState(run), beforeBack);
      assert.equal(view(), 'collection', 'library Back returns to Card Library');
      editor.root.querySelector(`.deck-editor-tile[data-key="card:${variant}"] .deck-editor-main`).click();
      editor.root.querySelector('[data-focus-key="selected-add"]').click();
      assert.equal(run.deck.length, initial.deck.length);
      assert.equal(run.sideboard.length, initial.sideboard.length);
      assert.equal(run.deck.filter(card => deckVariantKey(card) === variant).length, 2);
      assert.equal(run.sideboard.filter(card => deckVariantKey(card) === variant).length, 2, 'two duplicate library copies remain');
    } finally { editor.close(); globalThis.matchMedia = previousMedia; }
  });
});

test('DOM: narrowing to phone width preserves the deck pane; the listener is removed on close', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'matchMedia');
  const previous = globalThis.matchMedia;
  const listeners = [];
  const query = { matches: false,
    addEventListener(type, fn) { if (type === 'change') listeners.push(fn); },
    removeEventListener(type, fn) { const at = listeners.indexOf(fn); if (at >= 0) listeners.splice(at, 1); } };
  // Other components ask matchMedia too: only the phone query is recorded.
  const inert = { matches: false, addEventListener() {}, removeEventListener() {} };
  globalThis.matchMedia = (q) => (q === '(max-width: 1000px)' ? query : inert);
  try {
    withDom(() => {
      const editor = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: {} });
      assert.equal(listeners.length, 1, 'the editor watches the phone width');
      editor.dispatch({ family: 'controller', button: 5 });
      assert.equal(editor.root.querySelector('.deck-editor-panes').dataset.active, 'deck', 'the deck pane stands on desktop');
      query.matches = true;
      for (const fn of [...listeners]) fn({ matches: true });
      assert.equal(editor.root.querySelector('.deck-editor-panes').dataset.active, 'deck');
      assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'deck');
      const focused = document.activeElement;
      assert.notEqual(focused.tagName, 'INPUT', 'focus never lands in a search box');
      let inPane = null;
      for (let at = focused; at && !inPane; at = at.parentNode) if (at.dataset?.pane) inPane = at.dataset.pane;
      assert.equal(inPane, 'deck', 'focus stays in the source deck pane');
      editor.close();
      assert.equal(listeners.length, 0, 'the listener is removed on close');
    });
  } finally {
    if (had) globalThis.matchMedia = previous; else delete globalThis.matchMedia;
  }
});

test('DOM: an ordered deck narrowing to phone width shows the pane that holds focus', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'matchMedia');
  const previous = globalThis.matchMedia;
  const listeners = [];
  const query = { matches: false,
    addEventListener(type, fn) { if (type === 'change') listeners.push(fn); },
    removeEventListener(type, fn) { const at = listeners.indexOf(fn); if (at >= 0) listeners.splice(at, 1); } };
  const inert = { matches: false, addEventListener() {}, removeEventListener() {} };
  globalThis.matchMedia = (q) => (q === '(max-width: 1000px)' ? query : inert);
  try {
    withDom(() => {
      const editor = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: { playInDeckOrder: true } });
      // On desktop a deck row takes focus; the phone view still reads the library.
      editor.root.querySelector('[data-pane="deck"] .deck-editor-main').focus();
      assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'collection');
      query.matches = true;
      for (const fn of [...listeners]) fn({ matches: true });
      assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'deck', 'the Draw order view follows the focused pane');
      editor.close();
    });
  } finally {
    if (had) globalThis.matchMedia = previous; else delete globalThis.matchMedia;
  }
});

test('DOM: a phone-width change keeps an open deck-row inspection and its Back destination', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'matchMedia');
  const previous = globalThis.matchMedia;
  const listeners = [];
  const query = { matches: false,
    addEventListener(type, fn) { if (type === 'change') listeners.push(fn); },
    removeEventListener(type, fn) { const at = listeners.indexOf(fn); if (at >= 0) listeners.splice(at, 1); } };
  const inert = { matches: false, addEventListener() {}, removeEventListener() {} };
  globalThis.matchMedia = (q) => (q === '(max-width: 1000px)' ? query : inert);
  try {
    withDom(() => {
      const run = freshRun();
      const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
      const groupKey = deckEditorModel({ registries: REG, run, settings: {} }).deck.find(row => row.cardId === 'gorefireSlash').groupKey;
      editor.root.querySelector(`[data-focus-key="row:${groupKey}"]`).click();
      openInspector(editor.root.querySelector(`[data-focus-key="row:${groupKey}"]`));
      assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'inspect');
      query.matches = true;
      for (const fn of [...listeners]) fn({ matches: true });
      assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'inspect', 'the inspection stays open');
      editor.root.querySelector('[data-focus-key="inspect-back"]').click();
      assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'deck', 'Back lands on its source deck');
      editor.close();
    });
  } finally {
    if (had) globalThis.matchMedia = previous; else delete globalThis.matchMedia;
  }
});

test('DOM: under the phone inspector the list is inert and hidden from assistive tech; Back releases it; desktop never sets it', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'matchMedia');
  const previous = globalThis.matchMedia;
  const phone = { matches: true, addEventListener() {}, removeEventListener() {} };
  const desktop = { matches: false, addEventListener() {}, removeEventListener() {} };
  const panes = (editor) => [...editor.root.querySelectorAll('[data-pane]')];
  try {
    withDom(() => {
      globalThis.matchMedia = (q) => (q === '(max-width: 1000px)' ? phone : desktop);
      const editor = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: {} });
      const tile = editor.root.querySelector('.deck-editor-tile[data-key="basic:guard"]');
      tile.querySelector('.deck-editor-main').click();
      openInspector(tile);
      assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'inspect');
      assert.ok(panes(editor).length >= 2);
      for (const node of panes(editor)) {
        assert.equal(node.hasAttribute('inert'), true, `${node.dataset.pane} is inert under the inspector`);
        assert.equal(node.getAttribute('aria-hidden'), 'true');
      }
      assert.equal(editor.root.querySelector('.deck-editor-inspector').hasAttribute('inert'), false, 'the inspector is never inert');
      editor.root.querySelector('[data-focus-key="inspect-back"]').click();
      assert.equal(editor.root.querySelector('.deck-editor').dataset.mobileView, 'collection');
      for (const node of panes(editor)) {
        assert.equal(node.hasAttribute('inert'), false, `${node.dataset.pane} is released on Back`);
        assert.equal(node.hasAttribute('aria-hidden'), false);
      }
      editor.close();

      globalThis.matchMedia = () => desktop;
      const wide = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: {} });
      const wideTile = wide.root.querySelector('.deck-editor-tile[data-key="basic:guard"]');
      wideTile.querySelector('.deck-editor-main').click();
      openInspector(wideTile);
      assert.equal(wide.root.querySelector('.deck-editor').dataset.mobileView, 'inspect');
      for (const node of panes(wide)) assert.equal(node.hasAttribute('inert'), false, 'desktop never sets inert');
      wide.close();
    });
  } finally {
    if (had) globalThis.matchMedia = previous; else delete globalThis.matchMedia;
  }
});

test('DOM: an ordered deck exposes explicit library and deck source tabs', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const editor = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: { playInDeckOrder: true } });
    const panel = editor.root.querySelector('.deck-editor');
    const chips = editor.root.querySelectorAll('.deck-editor-mobile-tabs .deck-editor-chip');
    assert.equal(chips.length, 2);
    assert.deepEqual([...chips].map(chip => chip.textContent), ['Card Library', 'Your Deck']);
    assert.equal(editor.root.querySelector('[data-mobile-tab]'), null);
    editor.root.querySelector('[data-focus-key="mobile:deck"]').click();
    assert.equal(panel.dataset.mobileView, 'deck');
    assert.equal(editor.root.querySelector('[data-focus-key="mobile:deck"]').getAttribute('aria-pressed'), 'true');
    editor.root.querySelector('[data-focus-key="mobile:collection"]').click();
    assert.equal(panel.dataset.mobileView, 'collection');
    editor.close();
  });
});

test('DOM: every row names a stance and a rank; rank 0 reads Cantrip for magical cards, Basic for basics and the source label for the rest', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const stances = new Set(['attack', 'defense', 'evade', 'counter', 'smash', 'sweep', 'skill', 'power', 'consumable', 'spell', 'prepare', 'status']);
  for (const classId of ['rogue', 'starseer', 'reaver']) {
    withDom(() => {
      const run = createRunState({ seed: 0x5eed, classId, registries: REG, combatExpansionVersion: 1 });
      const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
      const modelRows = deckEditorModel({ registries: REG, run }).deck;
      const sourceLabel = { basic: 'Basic', art: 'Weapon art', technique: 'Technique', reward: 'Reward', item: 'Item-owned' };
      for (const item of editor.root.querySelectorAll('.deck-editor-item')) {
        const stance = item.querySelector('.deck-editor-stance');
        assert.ok(stance && stances.has(stance.dataset.stance), `${classId}: every row names a known stance`);
        const rank = item.querySelector('.deck-editor-rank');
        const ranksAlways = !['skill', 'power', 'consumable', 'prepare', 'status'].includes(stance.dataset.stance);
        assert.ok(!ranksAlways || rank, `${classId}: a ${stance.dataset.stance} row always shows its rank`);
        assert.ok(['physical', 'magical'].includes(item.querySelector('.deck-editor-camp')?.dataset.camp), `${classId}: every row marks physical or magical`);
        if (!rank) continue;
        const n = Number(rank.dataset.rank);
        const magical = item.querySelector('.deck-editor-camp')?.dataset.camp === 'magical';
        // The badge agrees with the Basic filter: only a basic-sourced row reads Basic.
        const source = item.dataset.source ?? modelRows.find(r => r.instanceId === item.querySelector('[data-instance-id]')?.dataset.instanceId)?.source;
        const expected = n > 0 ? `Rank ${n}` : magical ? 'Cantrip' : sourceLabel[source];
        assert.equal(rank.textContent, expected, `${classId}: rank ${n} on a ${stance.dataset.stance} row`);
      }
      editor.close();
    });
  }
});

test('DOM: range follows the expanded combat delivery; the mark follows the camp', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const run = createRunState({ seed: 0x5eed, classId: 'starseer', registries: REG, combatExpansionVersion: 2 });
  for (const cardId of ['cometFragment', 'starbladePhalanx', 'ricochet', 'strike', 'phaseWard', 'stargazerCard']) {
    if (!run.deck.some(c => c.cardId === cardId)) run.sideboard.push({ instanceId: `probe-${cardId}`, cardId, upgraded: false });
  }
  withDom(() => {
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const row = (cardId) => [...editor.root.querySelectorAll('.deck-editor-tile')].find(t => t.dataset.key?.startsWith(`card:${cardId}~`));
    const read = (cardId) => { const r = row(cardId); return [r?.querySelector('.deck-editor-range')?.dataset.range, r?.querySelector('.deck-editor-camp')?.dataset.camp]; };
    // A v2 spell takes its delivery as range: a projectile reads Ranged, a melee blade Melee.
    assert.deepEqual(read('cometFragment'), ['ranged', 'magical']);
    assert.deepEqual(read('starbladePhalanx'), ['melee', 'magical']);
    // Canonical Attack identity leaves delivery range to the separate range chip.
    assert.deepEqual(read('ricochet'), ['reach', 'physical'], 'a ranged attack retains its authored Reach delivery');
    assert.equal(row('ricochet').querySelector('.deck-editor-stance')?.dataset.stance, 'attack');
    // Physical marks retain the shield; magic uses its card-face tradition mark.
    const mark = (cardId) => row(cardId).querySelector('.deck-editor-camp .combat-sigil')?.dataset.sigil;
    assert.equal(mark('ricochet'), 'physical');
    assert.equal(mark('cometFragment'), 'arcane');
    const spellMark = row('cometFragment').querySelector('.deck-editor-camp .combat-sigil');
    assert.ok(spellMark.classList.contains('combat-sigil-tradition'));
    assert.equal(spellMark.querySelector('path').getAttribute('d'), TRADITION_SIGILS.arcane.shape.match(/<path d="([^"]+)"/)[1]);
    // Phase Ward carries range:melee but attacks nothing: no range.
    assert.equal(read('phaseWard')[0], undefined, 'a card that attacks nothing shows no range');
    // A magical Power is a Power, with no Cantrip badge.
    const stargazer = row('stargazerCard');
    assert.equal(stargazer?.querySelector('.deck-editor-stance')?.dataset.stance, 'prepare');
    assert.equal(stargazer.querySelector('.deck-editor-rank'), null);
    editor.close();
  });
});

test('DOM: the range chip reads Melee, Reach and Ranged from the card\'s own range (owner, 2026-10-12)', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const run = createRunState({ seed: 0x5eed, classId: 'starseer', registries: REG, combatExpansionVersion: 2 });
  for (const cardId of ['starbladePhalanx', 'rimeNeedle', 'cometFragment']) {
    if (!run.deck.some(c => c.cardId === cardId)) run.sideboard.push({ instanceId: `probe-${cardId}`, cardId, upgraded: false });
  }
  withDom(() => {
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const chip = (cardId) => [...editor.root.querySelectorAll('.deck-editor-tile')]
      .find(t => t.dataset.key?.startsWith(`card:${cardId}~`))?.querySelector('.deck-editor-range');
    for (const [cardId, range, label] of [['starbladePhalanx', 'melee', 'Melee'], ['rimeNeedle', 'reach', 'Reach'], ['cometFragment', 'ranged', 'Ranged']]) {
      assert.equal(chip(cardId)?.dataset.range, range, cardId);
      assert.equal(chip(cardId)?.textContent, label, cardId);
    }
    editor.close();
  });
});

test('DOM: the stepper reads in-deck / owned (∞ for a basic); its label is the tile countText', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const variant = deckVariantKey(run.deck.find(c => c.cardId === 'gorefireSlash'));
    // Two Gorefire copies owned, one in the deck: one loose in the library.
    run.sideboard = [...run.sideboard.filter(c => deckVariantKey(c) !== variant),
      { ...structuredClone(run.deck.find(c => deckVariantKey(c) === variant)), instanceId: 'loose-gorefire' }];
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const model = deckEditorModel({ registries: REG, run, settings: {} });
    const basic = editor.root.querySelector('.deck-editor-tile[data-key="basic:attack"] .deck-editor-stepper-count');
    const groupedBasic = deckEditorCollectionRows({ registries: REG, run, collection: model.collection }).find(t => t.key === 'basic:attack');
    assert.equal(basic.textContent, `${groupedBasic.inDeck}/∞`);
    const limited = editor.root.querySelector(`.deck-editor-tile[data-key="card:${variant}"] .deck-editor-stepper-count`);
    assert.equal(limited.textContent, '1/2', 'one in the deck of two owned');
    const tile = model.collection.find(t => t.key === `card:${variant}`);
    assert.equal(limited.getAttribute('aria-label'), '1 in deck of 2 owned.', 'the label speaks the same numbers');
    assert.equal(limited.getAttribute('title'), '1 in deck of 2 owned.');
    assert.equal(basic.getAttribute('aria-label'), `${groupedBasic.inDeck} in deck; unlimited copies.`);
    editor.close();
  });
});

test('DOM: a set-aside variant with no sideboard copy reads 1/1 aloud as 1 in deck of 1 owned', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = {
      class: 'reaver', editMintCounter: 0, sideboard: [],
      deck: [{ instanceId: 'u1', cardId: 'strike', upgraded: true }],
    };
    const key = `kept:${deckVariantKey(run.deck[0])}`;
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const stepper = editor.root.querySelector(`.deck-editor-tile[data-key="${key}"] .deck-editor-stepper-count`);
    assert.ok(stepper, 'the set-aside copy has its tile');
    assert.equal(stepper.textContent, '1/1');
    assert.equal(stepper.getAttribute('aria-label'), '1 in deck of 1 owned.', 'the spoken count matches the visible one');
    editor.close();
  });
});

test('DOM: every collection tile displays its current deck count beneath resource costs', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const editor = mountDeckEditor(document.body, { registries: REG, run: freshRun(), settings: {} });
    const tiles = editor.root.querySelectorAll('.deck-editor-tile');
    assert.ok(tiles.length > 0);
    for (const tile of tiles) {
      assert.ok(tile.querySelector('.deck-editor-count'), `tile ${tile.dataset.key} has a deck count`);
      assert.equal(tile.querySelectorAll('.deck-editor-cost').length, 2);
      assert.equal(tile.querySelector('.resource-action'), null);
    }
    editor.close();
  });
});

test('DOM: with a row held, Escape and pad B cancel the whole edit; Enter, A and X only drop (Codex review on #1372)', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const { initInput } = await import('../src/ui/input.js');
  withDom((dom, win) => {
    initInput({ getSettings: () => ({}) });
    const settings = { playInDeckOrder: true };
    const pickUp = (editor, run) => {
      editor.root.querySelector(`.deck-editor-row[data-instance-id="${run.deck[0].instanceId}"] .deck-editor-main`).focus();
      editor.dispatch({ family: 'controller', button: 2 });
      assert.ok(editor.root.querySelector('.deck-editor-row.held'), 'a row is held');
    };
    for (const [how, fire] of [
      ['Escape through the real input listener', (editor) => win.press('Escape')],
      ['pad B', (editor) => editor.dispatch({ family: 'controller', button: 1 })],
    ]) {
      const run = freshRun();
      const before = editState(run);
      let cancelled = 0;
      const editor = mountDeckEditor(document.body, { registries: REG, run, settings, onCancel: () => { cancelled += 1; } });
      pickUp(editor, run);
      editor.dispatch({ family: 'controller', button: 13 }); // move it, so there is something to restore
      fire(editor);
      document.querySelector('.confirmation-confirm').click();
      assert.equal(cancelled, 1, `${how} cancels the edit`);
      assert.equal(editor.root.isConnected, false, `${how} closes the editor`);
      assert.deepEqual(editState(run), before, `${how} restores the deck order`);
    }
    for (const [how, fire] of [
      ['Enter', (editor) => editor.dispatch({ family: 'keyboard', key: 'Enter' })],
      ['pad A', (editor) => editor.dispatch({ family: 'controller', button: 0 })],
      ['pad X', (editor) => editor.dispatch({ family: 'controller', button: 2 })],
    ]) {
      const run = freshRun();
      const editor = mountDeckEditor(document.body, { registries: REG, run, settings });
      pickUp(editor, run);
      fire(editor);
      assert.equal(editor.root.isConnected, true, `${how} keeps the editor open`);
      assert.equal(editor.root.querySelector('.deck-editor-row.held'), null, `${how} drops the row`);
      editor.close();
    }
  });
});

test('DOM: a second editor cannot open while one is live', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    const first = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const second = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    assert.equal(second, first, 'the live editor is returned, no second session');
    assert.equal(document.body.querySelectorAll('.deck-editor-veil').length, 1);
    first.close();
    const third = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    assert.notEqual(third, first, 'after closing, a new editor opens');
    third.close();
  });
});

test('DOM: the header omits Edit Deck in every mode; the shrine Rest card remains restOnly', async () => {
  const { runHudHtml } = await import('../src/ui/components/runHud.js');
  const { mountRest } = await import('../src/ui/screens/rest.js');
  const { createLocationVisit } = await import('../src/engine/locations.js');
  withDom(() => {
    const run = freshRun();
    const meta = { settings: {} };
    for (const settings of [{}, { deckEditingWhere: 'restOnly' }, { deckEditing: false }]) {
      const markup = runHudHtml({ registries: REG, run, meta, place: 'map' });
      assert.equal(markup.includes('id="open-deck-editor"'), false, `No header deck door under ${JSON.stringify(settings)}`);
      assert.equal(markup.includes('data-ui-component="deck-editor-control"'), false);
    }
    for (const [settings, locationId, shown] of [
      [{ deckEditing: true, deckEditingWhere: 'restOnly' }, 'shrine', true],
      [{ deckEditing: true, deckEditingWhere: 'restOnly' }, 'camp', false],
      [{ deckEditingWhere: 'restOnly' }, 'shrine', false],
      [{}, 'shrine', false],
      [{ deckEditing: false, deckEditingWhere: 'restOnly' }, 'shrine', false],
    ]) {
      const app = document.createElement('main');
      document.body.append(app);
      const visit = createLocationVisit({ run, registries: REG, rng: null }, locationId, {});
      let opened = 0;
      const door = deckEditorDoors({ settings, services: visit.services }).rest ? { onOpen: () => { opened += 1; } } : null;
      mountRest(app, { registries: REG, run, meta, onDone() {}, visit, deckEditor: door });
      const card = app.querySelector('#deck-opt');
      assert.equal(!!card, shown, `the ${locationId} Rest card under ${JSON.stringify(settings)}`);
      if (card) {
        card.click();
        assert.equal(opened, 1, 'the Rest card opens the editor');
      }
      app.remove();
    }
  });
});

test('Hub tabs confirm valid deck edits before navigation and refuse an invalid deck', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun();
    let destination = null;
    const editor = mountDeckEditor(document.body, { registries: REG, run,
      settings: { deckMinSize: run.deck.length + 1 }, onNavigate: id => { destination = id; } });
    editor.root.querySelector('[data-modal-tab="character"]').click();
    assert.equal(destination, null);
    assert.equal(editor.session.closed, false);
    assert.ok(editor.root.isConnected);
    editor.close();
    const valid = mountDeckEditor(document.body, { registries: REG, run,
      settings: { deckMinSize: 1 }, onNavigate: id => { destination = id; } });
    valid.session.add('basic:attack');
    const savedLength = run.deck.length;
    valid.root.querySelector('[data-modal-tab="armory"]').click();
    assert.equal(destination, 'armory');
    assert.equal(valid.session.closed, true);
    assert.equal(valid.root.isConnected, false);
    assert.equal(run.deck.length, savedLength);
  });
});

test('DOM: a Counter shows a range only when its reply deals damage (v2)', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const run = createRunState({ seed: 0x5eed, classId: 'reaver', registries: REG, combatExpansionVersion: 2 });
  const probes = ['evasiveGuard', 'backstep', 'dodgeRoll', 'quickstep', 'guardCounter'];
  for (const cardId of probes) {
    if (!run.deck.some(c => c.cardId === cardId)) run.sideboard.push({ instanceId: `probe-${cardId}`, cardId, upgraded: false });
  }
  withDom(() => {
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const row = (cardId) => [...editor.root.querySelectorAll('.deck-editor-tile')].find(t => t.dataset.key?.startsWith(`card:${cardId}~`));
    const rangeOf = (cardId) => row(cardId)?.querySelector('.deck-editor-range')?.dataset.range;
    // W25-EvadeCards (2026-11-15): Evasive Guard, Backstep and Dodge Roll add Evade stacks and carry no reply, so they show no return range.
    for (const cardId of ['evasiveGuard', 'backstep', 'dodgeRoll']) assert.equal(rangeOf(cardId), undefined, `${cardId} has no reply range`);
    // Quickstep adds a Counter stack that returns damage, so it reads Melee.
    assert.equal(rangeOf('quickstep'), 'melee', 'Quickstep replies with its Counter stack');
    // Guard Counter's reply is a damage effect, so it keeps its Melee range.
    assert.equal(rangeOf('guardCounter'), 'melee', 'Guard Counter deals damage');
    editor.close();
  });
});

test('public deck group headings use canonical categories while raw filter kinds and saved refs remain intact', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = createRunState({ seed: 0x5eed, classId: 'starseer', registries: REG, combatExpansionVersion: 2 });
    run.deck.push({ instanceId: 'category-force', cardId: 'forceCounter', upgraded: false });
    run.deck.push({ instanceId: 'category-frost', cardId: 'frostCounter', upgraded: false });
    const saved = JSON.stringify(run.deck.filter(card => card.instanceId.startsWith('category-')));
    const model = deckEditorModel({ registries: REG, run, settings: {} });
    for (const cardId of ['forceCounter', 'frostCounter']) {
      const row = model.deck.find(row => row.cardId === cardId);
      assert.equal(row.type, 'skill', 'raw compatibility filter kind remains');
      assert.equal(row.cardCategory, 'spell');
    }
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: {} });
    const groups = editor.root.querySelectorAll('.deck-editor-group');
    assert.ok([...groups].some(group => /^Spell ·/.test(group.querySelector('summary').textContent)));
    for (const group of groups) {
      const name = group.querySelector('summary').textContent.split(' ·')[0];
      for (const row of group.querySelectorAll('.deck-editor-item')) {
        const ref = run.deck.find(card => card.instanceId === row.dataset.instanceId);
        if (ref?.cardId === 'forceCounter' || ref?.cardId === 'frostCounter') assert.equal(name, 'Spell');
      }
    }
    assert.equal(JSON.stringify(run.deck.filter(card => card.instanceId.startsWith('category-'))), saved,
      'presentation does not migrate saved Counter card references');
    editor.close();
  });
});

test('Reading Desk rows share the card face tradition labels and icons without changing canonical groups', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  const cases = [
    ['core.mindLance', 'Arcane', ['arcane']],
    ['core.purifyingLight', 'Divine', ['divine']],
    ['core.cleansingEmbers', 'Spell', ['arcane', 'divine']],
  ];
  // The face footer shows only an Arcane or Divine category mark; a Shared Spell wears the Spell mark alone (owner 2026-11-20).
  const faceMarks = traditions => traditions.length === 1 ? 1 : 0;
  const profile = resolveGameProfile('core');
  const registries = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, profile)), profile);
  for (const marker of [1, 0, null]) withDom(() => {
    const run = createRunState({ seed: 0x5eed, classId: 'reaver', registries });
    // This is the marker saved by the effects module, rather than a live flag.
    run.gameProfile = structuredClone(run.gameProfile);
    run.gameProfile.modules.effects.spellTraditionsVersion = marker;
    if (marker === null) delete run.gameProfile.modules.effects.spellTraditionsVersion;
    for (const [id] of cases) run.deck.push({ instanceId: `tradition-${id}`, cardId: id, upgraded: false });
    const editor = mountDeckEditor(document.body, { registries, run, settings: {} });
    for (const [id, label, traditions] of cases) {
      const row = editor.root.querySelector(`[data-instance-id="tradition-${id}"]`);
      assert.ok(row, id);
      assert.equal(row.querySelector('.deck-editor-stance').textContent, `${marker === 1 ? label : 'Spell'} · Prepare`);
      assert.equal(row.querySelectorAll('.deck-editor-camp .combat-sigil-tradition').length, marker === 1 ? traditions.length : 0);
      assert.equal(row.closest('.deck-editor-group').querySelector('summary').textContent.split(' ·')[0], 'Spell');
      assert.equal(row.querySelector('.deck-editor-stance').dataset.stance, 'prepare');
      row.querySelector('.deck-editor-main').dispatchEvent(new Event('focus'));
      const face = editor.root.querySelector('.deck-editor-inspector .playing-poker-card');
      assert.ok(face, `${id}: selecting a row renders its face`);
      assert.equal(face.querySelector('.card-sigil-band').dataset.traditions, marker === 1 ? traditions.join(' ') : undefined);
      assert.equal(face.querySelectorAll('.combat-sigil-tradition').length, marker === 1 ? faceMarks(traditions) : 0);
    }
    editor.close();
  });
});


test('Reading Desk: selecting or focusing a new row immediately replaces a previously opened inspection', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun(), before = editState(run);
    const editor = mountDeckEditor(document.body, { registries: REG, run });
    const counter = editor.root.querySelector('.deck-editor-row[data-instance-id="' + run.deck.find(card => card.cardId === 'guardCounter').instanceId + '"]');
    counter.querySelector('.deck-editor-main').click();
    openInspector(counter);
    assert.equal(editor.root.querySelector('.deck-editor-reading .card').dataset.cardId, 'guardCounter');
    const defend = editor.root.querySelector('.deck-editor-tile[data-key="basic:guard"] .deck-editor-main');
    defend.focus();
    assert.equal(editor.root.querySelector('.deck-editor-reading .card').dataset.cardId, 'defend', 'focus updates the face without another inspection action');
    editor.root.querySelector('.deck-editor-tile[data-key="basic:attack"] .deck-editor-main').click();
    assert.equal(editor.root.querySelector('.deck-editor-reading .card').dataset.cardId, 'strike', 'click updates an inspection that was already open');
    assert.equal(editor.root.querySelector('.deck-editor-animation'), null);
    assert.deepEqual(editState(run), before);
    editor.close();
  });
});


test('Reading Desk: Cancel and Escape guard edits, Keep editing preserves them, Accept uses the actual minimum', async () => {
  const { mountDeckEditor } = await import('../src/ui/screens/deckEditor.js');
  withDom(() => {
    const run = freshRun(), minimum = run.deck.length;
    let saved = 0;
    const editor = mountDeckEditor(document.body, { registries: REG, run, settings: { deckMinSize: minimum }, onDone: () => saved++ });
    const main = editor.root.querySelector('.deck-editor-tile .deck-editor-main');
    main.click();
    const buttons = editor.root.querySelector('.deck-editor-selected-buttons');
    assert.equal(buttons.children.length, 1);
    assert.equal(buttons.children[0].dataset.focusKey, 'selected-add');
    editor.root.querySelector('.deck-editor-tile .deck-editor-step[data-action="remove"]').click();
    assert.equal(editor.root.querySelector('#deck-editor-done').disabled, true);
    assert.equal(editor.root.querySelector('.deck-editor-counter').getAttribute('aria-invalid'), 'true');
    editor.root.querySelector('#deck-editor-cancel').click();
    assert.ok(document.querySelector('.confirmation-modal'));
    assert.equal(run.deck.length, minimum - 1, 'opening the confirmation does not discard');
    document.querySelector('.confirmation-cancel').click();
    assert.equal(editor.root.isConnected, true);
    assert.equal(run.deck.length, minimum - 1, 'Keep editing preserves edits');
    editor.root.querySelector('.deck-editor-tile .deck-editor-step[data-action="add"]').click();
    assert.equal(editor.root.querySelector('#deck-editor-done').disabled, false);
    assert.equal(editor.root.querySelector('.deck-editor-counter').getAttribute('aria-invalid'), 'false');
    editor.root.querySelector('#deck-editor-done').click();
    assert.equal(saved, 1);
  });
});

test('the collection lists cards in the deck first, then the library (playtest 2026-11-17 item 45b)', () => {
  const run = freshRun();
  const model = deckEditorModel({ registries: REG, run, settings: {} });
  const inDeck = model.collection.map((tile) => tile.inDeck > 0);
  const firstLibrary = inDeck.indexOf(false);
  assert.ok(inDeck.includes(true), 'the fresh deck has collection tiles');
  if (firstLibrary >= 0) assert.ok(inDeck.slice(firstLibrary).every((flag) => !flag), 'no deck card after the first library card');
});
