import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { alternativeCardAnimationFamily } from '../src/model/cardAnimationFamily.js';
import { playerPlacementRules } from '../src/content/generated/playerPlacementRules.js';
import previewConfig from '../src/ui/models/playerSourcePreviewConfig.json' with { type: 'json' };
import { ResolvePlayerBookendPose } from '../src/ui/models/PlayerBookendPose.js';
import { combatProfileFor } from '../src/model/combatCardProfile.js';
import { createStanceLedger, kindForCard, stanceForCard } from '../src/model/alternativeStance.js';

// The player's at-rest intent glyph reads the last confirmed card's authored
// kind (smash, counter, defend, sweep, spell), not the broad stance family.
test('a confirmed card keeps its authored kind across player turns until the next confirmed card', () => {
  const kinds = createStanceLedger(kindForCard);
  assert.equal(kinds.get(), null);
  assert.equal(kinds.accept({ type: 'cardPlayed', cardId: 'defend' }).maneuver, 'defend');
  assert.equal(kinds.get().maneuver, 'defend');
  kinds.accept({ type: 'cardPlayed', cardId: 'shieldBash' });
  assert.equal(kinds.get().maneuver, 'smash', 'the later confirmed card replaces the kind');
  kinds.accept({ type: 'playerTurnStart' });
  assert.equal(kinds.get().maneuver, 'smash', 'a new player turn keeps the held kind');
  kinds.accept({ type: 'combatStarted' });
  assert.equal(kinds.get(), null, 'a new combat clears it');
});

test('the default ledger still records the broad stance family', () => {
  const stances = createStanceLedger();
  assert.equal(stances.accept({ type: 'cardPlayed', cardId: 'defend' }), 'defensive');
  assert.equal(stanceForCard({ id: 'strike' }), 'offensive');
  assert.equal(kindForCard({ id: 'strike' }).maneuver, 'attack');
});

// Unarmed, the player's figure shows the last confirmed kind; an armed card wins.
test('an unarmed player shows the last confirmed kind, an armed card its own', () => {
  const source = readFileSync(new URL('../src/ui/screens/combat.js', import.meta.url), 'utf8');
  const begin = source.indexOf('  function syncPlayerActionIntent('), end = source.indexOf('  function armSelf(', begin);
  const actions = [];
  const leading = { querySelector: () => null, append: action => actions.push(action) };
  const context = {
    combat: {}, PlayerFluxView: () => null, ElementFluxRules: () => null, dv: entity => entity, inPreparedStance: () => false, SetPlayerFlux: () => {}, SetPlayerAdvanced: () => {}, upcastRanksByCard: new Map(), resolveCombatCard: () => ({ id: 'shieldBash' }), combatProfileFor, kindForCard, selfArm: null,
    playerActionIntent: profile => ({ profile, dataset: {} }), playCard() {}, selectCombatant() {},
    combatEl: { dispatchEvent() {} }, CustomEvent: class { constructor(type) { this.type = type; } },
  };
  const sync = runInNewContext(`${source.slice(begin, end)}\nsyncPlayerActionIntent`, context);
  sync({ querySelector: selector => selector === '.combatant-leading' ? leading : null }, null, kindForCard({ id: 'defend' }));
  assert.equal(actions.at(-1).profile.maneuver, 'defend', 'the held kind shows while nothing is armed');
  sync({ querySelector: selector => selector === '.combatant-leading' ? leading : null }, { instanceId: 'x', cardId: 'shieldBash' }, kindForCard({ id: 'defend' }));
  assert.equal(actions.at(-1).profile.maneuver, 'smash', 'the armed card wins over the held kind');
});

// Owner (2026-10-11): the figure shows its intent glyph with nothing played.
// Before a card is confirmed, the neutral resting mark is what it shows.
test('with nothing confirmed or armed, the figure shows the neutral resting mark', () => {
  const source = readFileSync(new URL('../src/ui/screens/combat.js', import.meta.url), 'utf8');
  const begin = source.indexOf('  function syncPlayerActionIntent('), end = source.indexOf('  function armSelf(', begin);
  const actions = [];
  const leading = { querySelector: () => null, append: action => actions.push(action) };
  const context = {
    combat: {}, PlayerFluxView: () => null, ElementFluxRules: () => null, dv: entity => entity, inPreparedStance: () => false, SetPlayerFlux: () => {}, SetPlayerAdvanced: () => {}, upcastRanksByCard: new Map(), resolveCombatCard: () => ({ id: 'shieldBash' }), combatProfileFor, kindForCard, selfArm: null,
    RESTING_PLAYER_ACTION: { maneuver: 'ready' },
    playerActionIntent: profile => ({ profile, dataset: {} }), playCard() {}, selectCombatant() {},
    combatEl: { dispatchEvent() {} }, CustomEvent: class { constructor(type) { this.type = type; } },
  };
  const sync = runInNewContext(`${source.slice(begin, end)}\nsyncPlayerActionIntent`, context);
  sync({ querySelector: selector => selector === '.combatant-leading' ? leading : null }, null, null);
  assert.equal(actions.length, 1, 'a glyph is appended with nothing played');
  assert.equal(actions[0].profile.maneuver, 'ready');
  sync({ querySelector: selector => selector === '.combatant-leading' ? leading : null }, null);
  assert.equal(actions.length, 2, 'a turn-start clear (no held kind) still shows the mark');
  const overhead = readFileSync(new URL('../src/ui/components/combatantOverhead.js', import.meta.url), 'utf8');
  assert.match(overhead, /ready: 'prepare'/, 'the resting mark draws the neutral prepare sigil');
  assert.match(overhead, /export const RESTING_PLAYER_ACTION = Object\.freeze\(\{ maneuver: 'ready' \}\);/);
});

// A spell-only card (camp:spell, no maneuver, e.g. Scholar's Insight) shows the
// prepare glyph, both armed and as the held kind after it is confirmed.
const overheadSource = readFileSync(new URL('../src/ui/components/combatantOverhead.js', import.meta.url), 'utf8');
// Owner (2026-11-06): the glyph node draws every glyph once and shows one (the others are `hidden`), so "the icon" a
// profile shows is the one visible glyph.
const overheadBegin = overheadSource.indexOf('const PLAYER_ACTION_ICONS');
const overheadEnd = overheadSource.indexOf('// One centered action row for both combatant roles');
const iconOf = node => node.querySelectorAll('.intent-action').find(group => !group.hidden)?.children[0]?.icon;
function loadPlayerActionIntent() {
  const fakeDocument = { createElement: tag => ({
    tag, type: '', className: '', attrs: {}, dataset: {}, children: [], listeners: {}, hidden: false,
    setAttribute(key, value) { this.attrs[key] = value; },
    getAttribute(key) { return key in this.attrs ? this.attrs[key] : null; },
    append(...nodes) { this.children.push(...nodes); },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    querySelectorAll(selector) {
      const found = [], walk = node => { for (const child of node.children || []) { if (['.intent-action', '.intent-action:not(.player-flux)'].includes(selector) && child.className === 'intent-action') found.push(child); walk(child); } };
      walk(this); return found;
    },
  }) };
  const body = overheadSource.slice(overheadBegin, overheadEnd).replace(/^export /gm, '');
  const setData = (el, key, value) => { el.dataset[key] = String(value); };
  const setAttr = (el, key, value) => { el.attrs[key] = String(value); };
  const onLive = (el, type, fn) => { el.listeners[type] = fn; };
  return runInNewContext(`${body}\nplayerActionIntent`, { document: fakeDocument, intentIcon: id => ({ icon: id }), FluxIcon: () => ({ setAttribute() {} }), FLUX_ELEMENT_SCHOOL: {}, setData, setAttr, onLive, attachTooltip() {}, StanceBenefitTip: () => ({ title: '', body: '' }), esc: text => text });
}
function loadSyncPlayerActionIntent(playerActionIntent, resolved) {
  const source = readFileSync(new URL('../src/ui/screens/combat.js', import.meta.url), 'utf8');
  const begin = source.indexOf('  function syncPlayerActionIntent('), end = source.indexOf('  function armSelf(', begin);
  const actions = [];
  const leading = { querySelector: () => null, append: action => actions.push(action) };
  const context = {
    combat: {}, PlayerFluxView: () => null, ElementFluxRules: () => null, dv: entity => entity, inPreparedStance: () => false, SetPlayerFlux: () => {}, SetPlayerAdvanced: () => {}, upcastRanksByCard: new Map(), resolveCombatCard: () => resolved, combatProfileFor, kindForCard, selfArm: null,
    RESTING_PLAYER_ACTION: { maneuver: 'ready' }, playerActionIntent, playCard() {}, selectCombatant() {},
    combatEl: { dispatchEvent() {} }, CustomEvent: class { constructor(type) { this.type = type; } },
  };
  const sync = runInNewContext(`${source.slice(begin, end)}\nsyncPlayerActionIntent`, context);
  return { actions, sync: (inst, held) => sync({ querySelector: selector => selector === '.combatant-leading' ? leading : null }, inst, held) };
}

test('a spell-only profile shows the prepare glyph, and an untyped one too', () => {
  const playerActionIntent = loadPlayerActionIntent();
  const spellOnly = combatProfileFor({ id: 'scholarsInsight' });
  assert.equal(spellOnly.camp, 'spell');
  assert.equal(spellOnly.maneuver, null);
  const node = playerActionIntent(spellOnly, () => {});
  assert.ok(node, 'a spell-only profile is not dropped');
  assert.equal(node.attrs['aria-label'], 'Selected action: prepare');
  assert.equal(iconOf(node), 'prepare');
  const untyped = playerActionIntent({ camp: 'physical', maneuver: null }, () => {});
  assert.ok(untyped, 'an untyped profile still shows a glyph');
  assert.equal(iconOf(untyped), 'prepare', 'an untyped profile renders the prepare icon');
  assert.equal(playerActionIntent(null, () => {}), null);
});

test('an armed spell-only card wins over the held kind', () => {
  const { actions, sync } = loadSyncPlayerActionIntent(profile => ({ profile, dataset: {} }), { id: 'scholarsInsight' });
  sync({ instanceId: 'x', cardId: 'scholarsInsight' }, kindForCard({ id: 'defend' }));
  assert.equal(actions.at(-1).profile.camp, 'spell', 'the armed spell-only profile is not replaced by the held kind');
  assert.equal(actions.at(-1).profile.maneuver, null);
});

test('after confirming a spell-only card, the held glyph becomes prepare', () => {
  const kinds = createStanceLedger(kindForCard);
  kinds.accept({ type: 'cardPlayed', cardId: 'defend' });
  kinds.accept({ type: 'cardPlayed', cardId: 'scholarsInsight' });
  assert.equal(kinds.get().camp, 'spell', 'the ledger keeps the spell-only profile');
  const { actions, sync } = loadSyncPlayerActionIntent(loadPlayerActionIntent(), null);
  sync(null, kinds.get());
  assert.equal(actions.length, 1, 'the held spell-only kind shows a glyph');
  assert.equal(actions[0].attrs['aria-label'], 'Selected action: prepare');
  assert.equal(iconOf(actions[0]), 'prepare');
});

test('a sweep profile renders the sweep icon, not the attack icon', () => {
  const playerActionIntent = loadPlayerActionIntent();
  const node = playerActionIntent({ camp: 'physical', maneuver: 'sweep' }, () => {});
  assert.equal(iconOf(node), 'sweep');
  assert.equal(node.attrs['aria-label'], 'Selected action: sweep');
});

test('an armed untyped card shows the prepare glyph over a held defend', () => {
  const { actions, sync } = loadSyncPlayerActionIntent(loadPlayerActionIntent(), { id: 'untypedSkill', type: 'skill', cardTags: [] });
  sync({ instanceId: 'x', cardId: 'untypedSkill' }, kindForCard({ id: 'defend' }));
  assert.equal(actions.at(-1).attrs['aria-label'], 'Selected action: prepare', 'the armed profile is always used when present');
  assert.equal(iconOf(actions.at(-1)), 'prepare');
});

test('selection never previews a card stance on the figure sprite; it keeps the held stance (owner 2026-11-06)', () => {
  const source = readFileSync(new URL('../src/ui/screens/combat.js', import.meta.url), 'utf8');
  assert.match(source, /stageFor\(player\?\.querySelector\('\.sprite'\)\)\?\.setStance\?\.\(playerStance\(null\)\);/);
  assert.match(source, /stageFor\(box\)\?\.setStance\?\.\(playerStance\(null\)\);/);
  assert.doesNotMatch(source, /setStance\?\.\(playerStance\((def|activeDef)\)\)/);
});

// Owner (2026-10-12): the glyph and the figure's stance agree, even for a card
// with no authored maneuver — an untagged attack shows attack, not prepare.
test('an untagged attack card reads as attack for both the glyph and the stance', () => {
  const card = { id: 'untaggedStrike', type: 'attack', cardTags: [] };
  assert.equal(stanceForCard(card), 'offensive');
  assert.equal(kindForCard(card).maneuver, 'attack');
  assert.equal(kindForCard({ id: 'untaggedSkill', type: 'skill', cardTags: [] }).maneuver ?? null, null);
});

// Review (2026-10-12): paths that change `selected` and only call render()
// (right-click cancel, flask arm, inspection) must repaint the figure's stance.
test('the player render key tracks the selected card so the stance preview repaints', () => {
  const source = readFileSync(new URL('../src/ui/screens/combat.js', import.meta.url), 'utf8');
  const line = source.split('\n').find(l => l.includes('const renderKey = JSON.stringify([artKey'));
  assert.match(line, /\bselected, selfArm\b/);
});

// Codex review (2026-10-12): a spell with an offensive maneuver is held as
// casting, so its glyph is prepare, not attack/sweep/smash.
test('a spell with an offensive maneuver shows the prepare glyph to match its casting stance', () => {
  for (const m of ['attack', 'smash', 'sweep', 'ranged']) {
    const card = { id: 'spellX', type: 'attack', cardTags: ['camp:spell', `maneuver:${m}`] };
    assert.equal(stanceForCard(card), 'casting', m);
    assert.equal(kindForCard(card).maneuver, null, m);
  }
  assert.equal(kindForCard({ id: 'c', cardTags: ['camp:spell', 'maneuver:counter'] }).maneuver, 'counter');
});

// Owner (2026-10-12): a smash card holds the smash wind-up frame of its class,
// and a swing leaves from and returns to the held stance, not the ready frame.
test('the card stage holds smash on the smash wind-up and swings from the held stance', () => {
  const source = readFileSync(new URL('../src/ui/alternativeCardStage.js', import.meta.url), 'utf8');
  const assembled = alternativeCardAnimationFamily('reaver');
  assert.equal(assembled.heldFrames.smash, assembled.pilotFrames?.smash || assembled.classSmash?.frames.held || assembled.family.frames['smash-load'], 'assembled selected weapon/class owns the actual smash wind-up');
  const maneuver = kindForCard({ id: 'm', cardTags: ['camp:physical', 'maneuver:smash'] }).maneuver;
  const heldPose = previewConfig.heldPrefix + maneuver;
  assert.match(source, /ResolvePlayerBookendPose\(/);
  assert.equal(ResolvePlayerBookendPose(playerPlacementRules.preview.readyPose, { stance: maneuver }).pose, heldPose);
  assert.equal(ResolvePlayerBookendPose(previewConfig.originPose, { originPose: heldPose, stance: maneuver }).pose, heldPose);
  assert.equal(maneuver, 'smash');
});
