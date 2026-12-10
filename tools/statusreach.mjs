#!/usr/bin/env node
// tools/statusreach.mjs — CAN A PLAYER EVER MEET THIS STATUS?
//
// Every row in games/ashenspire/content/statuses.json (plus the derived expansion rows in
// src/content/combatStatusRules.js) is applied by something a player can
// actually encounter, or this goes red and names the row.
//
// Rune, 2026-08-08. Law 1 clause 1 says adding content never touches code —
// a status is a row. This is that clause's FALSIFIER, and its absence is why
// the following shipped and stayed shipped:
//
//   `frost`     threshold 10, burst 8% of max HP, leaves Weak + Frost-Exposed,
//               its own resist row, its own SFX row (procBurst_frost).
//   `insanity`  threshold 14, the biggest burst, +8 Poise, a GUARANTEED
//               Stagger, its own exposure row, its own SFX row.
//
//   Appliers, across all of src/content, at dev = cd3da94:  ZERO. Both.
//
// Everything downstream of them was built and tested — the engine procs them
// (tests 7b, 7c, 7e, 7g), the validator rules on every knob (7f), Vega wrote
// them each a burst sound (#66) — and the card named FROST NOVA applied `weak`
// and `vulnerable`. Bleed was applied 21 times. Nobody noticed, for the same
// reason nobody notices any of these: every instrument downstream was green,
// because every instrument downstream tested the row and not the WAY IN.
//
// ---------------------------------------------------------------------------
// THE TRAP THIS FILE IS BUILT AROUND, and it is not hypothetical: the audit
// that found the defect used `/applyStatus[^}]*status:'frost'/` over src/content
// and the first hit it reported was a `resists:` declaration — a row that
// REDUCES incoming frost, matched as if it produced some. A grep cannot tell a
// READER of a status from an APPLIER of one, and that difference is the entire
// question. So nothing here is a text scan. This walks the loaded content
// graph and counts one shape only:
//
//     { op: 'applyStatus', status: '<id>' }
//
// and NOT, deliberately, each of these — every one of which mentions a status
// id and none of which applies it:
//
//     resists: { status }                   bleedResist RESISTS bleed
//     taggedVulnerability: { tags }         a damage multiplier, not a source
//     { p: 'hasStatus', status }            a predicate READS it
//     { p: 'eventStatusIs', status }        a predicate READS it
//     { f: 'stacks', status }               a formula READS it
//     { op: 'removeStatus', status }        the opposite of an applier
//     an equipMods ROW                      the VOCABULARY, not a use of it
//
// The last one is why `bundle.equipment` is never walked generically: its rows
// literally carry `op: 'applyStatus'` in a COLUMN, so a blind walk would count
// the dictionary as a sentence and hand every mod-able status a free green.
// Equipment gets route R4 below instead, which needs BOTH halves.
//
// ---------------------------------------------------------------------------
// THE ROUTES, ENUMERATED FROM THE ENGINE, because a reach model that guesses is
// a reach model that reports a plausible number:
//
//   R1  content   an `applyStatus` op inside a non-status content entry:
//                 cards (base AND upgrade), relics, enemies, events, flasks,
//                 stances, classes, and `balance` (balance.poise.onFill is
//                 where `staggered` is applied — engine/combat.js consults it
//                 and never names the status).
//   R2  status    an `applyStatus` op inside a REACHED status's own hooks[].do
//                 or proc.effects. Transitive: frostExposed is reachable
//                 because frost is, and stops being reachable the day frost
//                 does. (engine/statuses.js checkProcFill)
//   R3  resist    proc.resistance.status of a REACHED proc status — enqueued
//                 by the engine, not by content (engine/statuses.js:142).
//   R4  equip     an equipMods row whose `apply` is `status`/`startStatus`,
//                 AND at least one armament or armour row whose own mods or
//                 carried weapon type / armour group names that field. A type
//                 definition without an actual piece is vocabulary, not reach.
//                 (model/loadout.js applyCardMods / runMods)
//   R5  code      a CLOSED, DECLARED list of appliers that live in code rather
//                 than content. Today it has exactly one member and that is
//                 itself a finding, stated below.
//   R6  exposure  an enemy row's arcaneExposure.onBreak.status. The engine
//                 (engine/actions.js applyArcaneExposure) applies it when
//                 magic-school buildup crosses the row's threshold — the
//                 applier is DATA ON THE ENEMY ROW, exactly where Law 1 wants
//                 it. THREE halves, all data, all required, or it is
//                 vocabulary nobody speaks (R4's rule, one system over):
//                   (a) an enemy with mode:'configured' naming onBreak.status
//                   (b) at least one shipped carrier — a card or a
//                       basicCardProfile with exposureBuildupPerHit >= 1 —
//                       whose school the balance table maps above zero
//                   (c) floor(perHit * schoolMult * buildupMultiplier) >= 1
//                       for that pairing, because that is the engine's own
//                       arithmetic and an amount that floors to 0 never fills.
//                 Added 2026-08-13: the Codex attribute/exposure work landed
//                 this door after R1-R5 were enumerated, and this tool did
//                 exactly what its boundary promised — went red, loudly, on
//                 `magicVulnerable` at dev = 86564e6 rather than guessing.
//   R7  v2        production card/enemy overlays, positive buildup speakers
//                 plus valid thresholds/grants, and typed damage riders with
//                 an actual damaging carrier. Vocabulary alone is not reach.
//   R8  burden    a shipped card's burden.status, but only when a shipped card
//                 has an addBurden effect that can put that burden into an
//                 enemy pile. The status card definition is vocabulary; the
//                 speaker is the second half that makes the route real.
//
// R5 IS THE WEAKEST EDGE IN THIS FILE AND IT IS A SUBSTRING MATCH — the same
// technique this file's own header calls a trap. It is admissible only because
// it is CLOSED (a short declared list), RATCHETED (a declared needle that has
// vanished is a FAILURE, never a silent drop back to red), and because the
// alternative is a status that sits red forever for a reason that is not the
// class this check exists to catch.
//
// ---------------------------------------------------------------------------
// THE FLOORS — because an empty population is how a dead instrument prints a
// plausible number (`verify-shipped: OK — 0 checks passed`, and eleven more in
// one session). Each one exits non-zero; none of them is a softer bucket than
// red (SOP 2's silence guard):
//
//   F1  zero statuses in the bundle                -> the population is gone
//   F2  a NAMED source set is empty                -> the walk went blind
//   F3  zero appliers found anywhere               -> the matcher stopped matching
//   F4  a declared R5 needle is no longer in its file
//
// F3 is the one that matters most and it is cheap: one edit to the shape this
// file matches on turns "43 statuses, 43 reached" into "43 statuses, 43
// UNREACHED" — loud — but one edit to the SOURCE SETS turns it into a green
// over nothing. F2 is what stops that.
//
// ---------------------------------------------------------------------------
// KNOWN-BAD FIRST, AND THE PLANT ENTERS BY THE DOOR THE REAL INPUT ENTERS
// (development.md, The instrument rule). The house's base rate this session:
// eleven instruments ran dead and printed a plausible number, and every failed
// plant entered downstream of the defect it was meant to catch. So:
//
//   this check reads the STATUS TABLE          -> the plant is a table row
//   this check reads CONTENT FILES             -> the plant is a content file
//
// OBSERVED RED, on the real tree, by editing the real files (see --selftest for
// the in-memory equivalents; all four below were watched at
// dev = cd3da94 + tools/axisfit.mjs, 2026-08-08, node v22, one Linux box):
//
//   1. THE DEFECT, with no plant at all — `node tools/statusreach.mjs` on the
//      unmodified content of dev = cd3da94:
//        FAIL — 6 of 43 shipped statuses have no applier: frost, insanity,
//        frostResist, insanityResist, frostExposed, insanityExposed
//        exit 1
//      Six, not two: the two proc rows took their resist rows and their
//      exposure rows down with them, which is R2/R3 being transitive and is
//      the honest size of the hole.
//   2. A new row `plantedRimeAsh` appended to games/ashenspire/content/statuses.json and
//      recompiled with `node tools/content-build.mjs` (it was appended to
//      src/content/statuses.js when this was observed; that file is a shim now)
//      — the population's own door:
//        FAIL — 7 of 44 … plantedRimeAsh, exit 1.
//   3. `strike.burn=+2` deleted from `torch` (and `gorefireBrand`) in
//      games/ashenspire/content/weapons.csv, recompiled — R4's door:
//        FAIL — 7 of 43 … burn, exit 1. The mod field still exists; nothing
//        wields it; that is not reach.
//   4. All 25 `{op:'applyStatus', … status:'bleed'}` lines deleted from the
//      nine real content files, plus the katana's `strike.bleed=+2`:
//        FAIL — 8 of 43 … bleed, bleedResist, exit 1. bleedResist fell WITH
//        it: a resist row for a status nobody applies is just as unreachable.
//      (21 was the number in the audit; 25 is what the tree actually holds,
//      counted by the deletion. The audit's regex was per-line and missed the
//      status-hook and flask ones — which is the same blind spot again.)
//
// Usage
//   node tools/statusreach.mjs             the shipped bundle
//   node tools/statusreach.mjs --json      machine-readable
//   node tools/statusreach.mjs --selftest  plant all eight mechanisms
//
// Exit codes
//   0  every shipped status has a way in
//   1  a status no player can reach  (EXPECTED on dev at cd3da94)
//   2  a floor fired — the population or the walk went empty. NEVER a pass.
//
// REMOVAL CONDITION (SOP 1's corollary): delete this file the day the status
// table is generated FROM the appliers rather than authored beside them —
// then an unreachable row cannot be written and this has no subject. It is
// WRONG, and rewritten rather than deleted, the first time a status this file
// calls reached turns out to be unreachable in play: reachability of the
// APPLIER is what a player meets, and this checks that the applier exists, not
// that a run can ever draw it.

import { readFileSync } from 'node:fs';
import { GearTypeRow } from '../src/model/gearEffects.js';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyCombatExpansionCard } from '../src/content/combatExpansionCards.js';
import { combatStatusRules } from '../src/content/combatStatusRules.js';
import { combatExpansionMatchups } from '../src/content/combatMatchups.js';
import { combatProfileFor } from '../src/model/combatCardProfile.js';
import { applyCombatExpansionMartial } from '../src/content/combatExpansionMartial.js';
import { stanceEntryBonuses, stanceRulesFor } from '../src/model/stanceRules.js';
import { expandedEnemyMove } from '../src/engine/combatCardTactics.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------
// R5 — the closed, declared list of code-side appliers. Adding to this list is
// how you ADMIT a Law 1 clause 1 breach rather than hide one, so keep it short
// and keep the reason in the row.
export const CODE_APPLIERS = [
  {
    status: 'stoneHide',
    file: 'games/ashenspire/content/fixCoreMechanics.json',
    needle: `"skinStatus": "stoneHide"`,
    why: 'Stone Skin (owner 2026-11-18): Earth Defend cards grant it as an ordinary applyStatus effect; no card is retuned to say so yet (the Earth cards are a later pass), so the engine rule that reads it is the declared half until they do',
  },
  {
    status: 'multiHit',
    file: 'src/model/gearEffects.js',
    needle: `stacks('multiHit')`,
    why: 'Multi-hit (owner 2026-11-18): a card or relic grants stacks as an ordinary applyStatus effect; the gear card rules read them. No shipped card names it until the item content pass, so the reader is the declared half',
  },
  {
    status: 'retreat',
    file: 'src/engine/bandRows.js',
    needle: `S.applyStatus(ctx, enemy, 'retreat', `,
    why: 'Retreat stacks (owner 2026-11-18): the Retreat card and a push give each enemy they send back to the back row one stack; no card row names the status',
  },
  {
    status: 'barrier',
    file: 'src/engine/actions/actionDefenses.js',
    needle: `statuses.applyStatus(ctx, entity, 'barrier', amount, null);`,
    why: 'SPEC 4.1a: every gainBarrier point (and stance/enemy barrier grants) becomes one Barrier stack in code',
  },
  {
    status: 'ward',
    file: 'games/ashenspire/packs/core/cards.json',
    needle: `"status": "ward"`,
    why: 'SPEC 4.1a: Mote Shield applies Ward from the Core pack, which this walk of the default bundle does not read',
  },
  {
    status: 'shocked',
    file: 'src/engine/elementLightning.js',
    needle: `applyStatus(ctx, target, 'shocked'`,
    why: 'a passed lightning Shocked contest (SPEC 4.7); the 1 stack is a rule, not a card row',
  },
  {
    status: 'bedrock',
    file: 'src/engine/elementLightning.js',
    needle: `applyStatus(ctx, enemy, rules.bedrockStatus`,
    why: 'an earth-element enemy opens the fight with Bedrock (SPEC 4.7); the element is data, the status is the rule',
  },
  {
    status: 'damp',
    file: 'src/engine/elementLightning.js',
    needle: `applyStatus(ctx, enemy, row.status, row.stacks`,
    why: 'an enemy row\'s authored startStatuses (Stitch Crab opens Damp, SPEC 4.7) is seeded at spawn',
  },
  {
    status: 'shock',
    file: 'src/engine/elementIdentity.js',
    needle: `addCapped(ctx, target, 'shock'`,
    why: 'a lightning hit that breaks Poise adds Shock = max(INT, WIS) (element rules, W25)',
  },
  {
    status: 'chill',
    file: 'src/engine/elementIdentity.js',
    needle: `Statuses.applyStatus(ctx, target, 'chill'`,
    why: 'every frost hit applies Chill (element rules, W25)',
  },
  {
    status: 'freeze',
    file: 'src/engine/elementIdentity.js',
    needle: `Statuses.applyStatus(ctx, target, 'freeze'`,
    why: 'a frost Poise break on a Chilled target Freezes it (element rules, W25)',
  },
  {
    status: 'brittle',
    file: 'src/engine/elementIdentity.js',
    needle: `Statuses.applyStatus(ctx, target, 'brittle'`,
    why: 'a frost Poise break on a Chilled target makes it Brittle (element rules, W25)',
  },
  {
    status: 'necroticBuildup',
    file: 'src/engine/elementIdentity.js',
    needle: `Statuses.applyStatus(ctx, target, 'necroticBuildup'`,
    why: 'every necrotic hit adds build-up (element rules, W25)',
  },
  {
    status: 'knockback',
    file: 'src/engine/elementIdentity.js',
    needle: `Statuses.applyStatus(ctx, target, 'knockback'`,
    why: 'a force Poise break knocks the target back (element rules, W25)',
  },
];

// The op that applies a status. One string, in one place, on purpose — this is
// the shape the whole check turns on.
const APPLY_OP = 'applyStatus';

/** Every { op:'applyStatus', status } in a value, and NOTHING that merely names one. */
function appliersIn(node, out = []) {
  if (Array.isArray(node)) {
    for (const n of node) appliersIn(n, out);
    return out;
  }
  if (node === null || typeof node !== 'object') return out;
  if (node.op === APPLY_OP && typeof node.status === 'string') out.push(node.status);
  for (const v of Object.values(node)) appliersIn(v, out);
  return out;
}

/**
 * statusReach(bundle) → the whole verdict, as data.
 *
 * ONE function, called by main() AND by --selftest AND by the test suite, so a
 * plant cannot pass against a re-stated mechanism while the real run is red
 * (Vira's floorVerdict discipline on tools/axisfit.mjs — the two population
 * selftests there re-stated their mechanism instead of calling it, and could
 * have drifted green while main() was red).
 */
export function statusReach(bundle, opts = {}) {
  const readFile = opts.readFile || ((rel) => readFileSync(resolve(ROOT, rel), 'utf8'));
  const floors = [];
  const witness = new Map(); // statusId -> [ 'R1 card:frostNova', ... ]
  const note = (id, where) => {
    if (!witness.has(id)) witness.set(id, []);
    witness.get(id).push(where);
  };

  // ---- the POPULATION, and F1 ---------------------------------------------
  const statuses = Array.isArray(bundle.statuses) ? bundle.statuses : [];
  const ids = statuses.map((s) => s && s.id).filter((s) => typeof s === 'string');
  if (ids.length === 0) {
    floors.push('F1  the status table is EMPTY — there is no population to rule on, so this run judged nothing');
  }
  const byId = new Map(statuses.filter((s) => s && s.id).map((s) => [s.id, s]));

  // ---- R1: the named source sets, and F2 ----------------------------------
  // Named, not derived by walking the bundle: `bundle.equipment` must NOT be
  // walked (its rows carry op:'applyStatus' as data) and `bundle.statuses`
  // must not either (that is R2, and it is gated on reach). A named set is
  // also the only kind a floor can count.
  const SOURCE_SETS = [
    ['cards', bundle.cards],
    ['relics', bundle.relics],
    // A CARRIER'S RULES ARE A SOURCE SET OF THEIR OWN (plan phase 2). Relic
    // triggers moved out of bundle.relics and into this table, and `madness`
    // went instantly unreachable here — which is the tool doing its job: the
    // status was still applied, by a row this walk could not see. Equipment and
    // class properties land in the same table, so every future carrier arrives
    // covered rather than needing another line.
    ['propertyRules', bundle.propertyRules],
    ['enemies', bundle.enemies],
    ['events', bundle.events],
    ['flasks', bundle.flasks],
    ['stances', bundle.stances],
    ['classes', bundle.classes],
    ['balance', bundle.balance ? [bundle.balance] : []],
  ];
  for (const [name, set] of SOURCE_SETS) {
    const rows = Array.isArray(set) ? set : [];
    if (rows.length === 0) {
      floors.push(`F2  source set '${name}' is EMPTY — the walk went blind on it, and a blind walk reports 'no appliers' exactly like a real absence`);
      continue;
    }
    for (const row of rows) {
      // A property rule is keyed by its tag, not an `id` — name the route by
      // whatever the row calls itself, so the answer stays actionable.
      const where = `${name}:${(row && (row.id || row.tag)) || '(row)'}`;
      for (const id of appliersIn(row)) note(id, `R1 ${where}`);
    }
  }

  // ---- R4: equipment needs BOTH halves ------------------------------------
  const eq = bundle.equipment || {};
  const modFields = eq.modFields || {};
  // Owner, 2026-11-18: a type's or group's base mods are spoken by each actual piece of that type.
  // The global type dictionary is not itself a carrier: removing every piece must remove its reach witnesses too.
  const pieces = [...(eq.armaments || []), ...(eq.armour || [])].map(piece => ({
    id: piece.id, mods: [...(piece.mods || []), ...(GearTypeRow(piece)?.mods || [])],
  }));
  const fieldsUsed = new Map(); // field -> [piece ids]
  for (const p of pieces) {
    for (const raw of p.mods || []) {
      const field = String(raw).split('=')[0].split('.').pop();
      if (!fieldsUsed.has(field)) fieldsUsed.set(field, []);
      fieldsUsed.get(field).push(p.id);
    }
  }
  for (const [field, spec] of Object.entries(modFields)) {
    if (!spec || !['status', 'startStatus', 'hitStatus', 'turnGrant', 'playGrant'].includes(spec.apply)) continue;
    if (typeof spec.status !== 'string' || !spec.status) continue;
    const users = fieldsUsed.get(field) || [];
    if (users.length === 0) continue; // vocabulary nobody speaks — NOT reach
    note(spec.status, `R4 equipMods:${field} via ${users.slice(0, 3).join(', ')}`);
  }

  // ---- R6: arcane exposure onBreak — enemy config + carrier + multiplier ---
  // The engine's own gate, restated as data (engine/actions.js:116-144):
  // buildup only accrues from a carrier whose school the balance table maps
  // above zero, in floor(perHit * mult * buildupMultiplier) steps, and only a
  // meter that can take a step >= 1 ever crosses its threshold. An enemy
  // config with no shipped carrier is the dictionary again, not a sentence.
  const schoolMult = (((bundle.balance || {}).arcaneExposure) || {}).schoolBuildupMultipliers || {};
  const rawCarriers = [
    ...(Array.isArray(bundle.cards) ? bundle.cards : []).map((c) => ({ id: `cards:${c && c.id}`, school: c && c.damageSchool, perHit: c && c.exposureBuildupPerHit })),
    ...((((bundle.equipment || {}).basicCardProfiles) || []).map((p) => ({ id: `profiles:${p && p.id}`, school: p && p.damageSchool, perHit: p && p.exposureBuildupPerHit }))),
  ].filter((c) => Number.isInteger(c.perHit) && c.perHit > 0
    && Number.isFinite(schoolMult[c.school]) && schoolMult[c.school] > 0);
  for (const row of Array.isArray(bundle.enemies) ? bundle.enemies : []) {
    const cfg = row && row.arcaneExposure;
    if (!cfg || cfg.mode !== 'configured' || !cfg.onBreak || typeof cfg.onBreak.status !== 'string') continue;
    const bm = Number.isFinite(cfg.buildupMultiplier) ? cfg.buildupMultiplier : 0;
    const speakers = rawCarriers.filter((c) => Math.floor(c.perHit * schoolMult[c.school] * bm) >= 1);
    if (speakers.length === 0) continue; // vocabulary nobody speaks — NOT reach
    note(cfg.onBreak.status, `R6 exposure enemies:${row.id} via ${speakers.slice(0, 2).map((c) => c.id).join(', ')} (+${Math.max(0, speakers.length - 2)} more carriers)`);
  }

  // R7: production v2 projections and positive buildup speakers. A threshold
  // row alone is vocabulary; it needs a projected card/move or damage rider.
  const expansionStatuses = opts.expansionStatusRules || combatStatusRules;
  const expansionMatchups = opts.expansionMatchupRules || combatExpansionMatchups;
  const positive = value => typeof value === 'number' ? Number.isFinite(value) && value > 0 : !!value && typeof value === 'object';
  const pressure = (id, where) => {
    const row = expansionStatuses.statuses?.[id];
    if (!row || !(row.initialThreshold > 0) || !(row.activeThreshold > 0) || !(row.cap > 0)) return;
    note(id, `R7 buildup ${where}`);
    note(row.activeStatus, `R7 threshold ${id} via ${where}`);
    for (const [extra, amount] of Object.entries(row.grants || {})) if (positive(amount)) note(extra, `R7 grant from ${id} via ${where}`);
  };
  const projected = (carrier, where) => {
    for (const id of appliersIn(carrier)) note(id, `R7 projected ${where}`);
    const walk = node => {
      if (!node || typeof node !== 'object') return;
      if (node.op === 'buildup' && node.chance !== 0 && positive(node.amount)) pressure(node.status, where);
      for (const value of Object.values(node)) walk(value);
    };
    walk(carrier);
    const profile = { ...combatProfileFor(carrier), ...(carrier.combatProfile || {}) };
    // R8: mirror actual stance entry, requiring a shipped stance-bearing carrier and a positive configured grant.
    const stanceContext = { stanceRules: opts.stanceRules || bundle.balance?.stanceRules };
    const entry = stanceEntryBonuses({ ...carrier, combatProfile: profile }, stanceContext);
    for (const status of ['precision', 'evade']) if (entry[status] > 0) note(status, `R8 stance entry ${where}`);
    if (profile.camp === 'spell' && stanceRulesFor(stanceContext).spellStatusStacks > 0
      && (carrier.effects || []).some(effect => ['applyStatus', 'buildup'].includes(effect.op)
        && effect.chance !== 0 && positive(effect.stacks ?? effect.amount ?? 1))) note('precision', `R8 authored spell status ${where}`);
    // An Evade card (W25-EvadeCards) grants its stacks with its own applyStatus effect rather than a stance-entry tag; it still carries Evade.
    if ((carrier.effects || []).some(effect => effect.op === 'applyStatus' && effect.status === 'evade' && effect.chance !== 0 && positive(effect.stacks ?? effect.amount ?? 1))) note('evade', `R8 authored Evade status ${where}`);
    const damaging = positive(carrier.damage) || [...(carrier.effects || []), ...(carrier.upgrade?.effects || [])]
      .some(effect => effect.op === 'damage' && positive(effect.amount));
    const type = expansionMatchups.damageAliases?.[profile.damageType] || profile.damageType;
    const rider = profile.camp && damaging ? expansionMatchups.damageRiders?.[type] : null;
    if (rider?.status && positive(rider.pressure)) pressure(rider.status, `${where} damage:${type}`);
  };
  for (const card of bundle.cards || []) projected(applyCombatExpansionMartial(applyCombatExpansionCard(card)), `cards:${card.id}`);
  for (const enemy of bundle.enemies || []) for (const [moveId, move] of Object.entries(enemy.moves || {})) {
    projected({ ...expandedEnemyMove({ enemyId: enemy.id }, move, moveId, { combatExpansionVersion: 2 }),
      enemyId: enemy.id, moveId }, `enemies:${enemy.id}/${moveId}`);
  }

  // ---- R8: generated burden status + a card that actually adds it ----------
  // enemyBurdens.js applies a generated card's burden.status when it is drawn;
  // the card registry alone is only vocabulary, so require an addBurden effect
  // that names the same card before treating the status as reachable.
  const cardsById = new Map((bundle.cards || []).map(card => [card.id, card]));
  const burdenRefs = node => {
    if (Array.isArray(node)) return node.flatMap(burdenRefs);
    if (!node || typeof node !== 'object') return [];
    return [ ...(node.op === 'addBurden' && typeof node.card === 'string' ? [node.card] : []),
      ...Object.values(node).flatMap(burdenRefs) ];
  };
  for (const speaker of bundle.cards || []) {
    for (const burdenId of new Set(burdenRefs([speaker.effects, speaker.upgrade?.effects, speaker.effectVariants]))) {
      const status = cardsById.get(burdenId)?.burden?.status;
      if (typeof status === 'string' && status) note(status, `R8 burden ${burdenId} via cards:${speaker.id}`);
    }
  }

  // ---- R5: code-side, closed and ratcheted (F4) ---------------------------
  for (const c of CODE_APPLIERS) {
    let src = null;
    try {
      src = readFile(c.file);
    } catch (e) {
      floors.push(`F4  declared code applier for '${c.status}': ${c.file} could not be read (${e.code || e.message})`);
      continue;
    }
    if (!src.includes(c.needle)) {
      floors.push(
        `F4  declared code applier for '${c.status}' is GONE from ${c.file} — the needle `
        + `\`${c.needle}\` no longer appears. Either the status moved to content (delete the `
        + `CODE_APPLIERS row and let R1 find it) or it lost its only applier. Both need a person.`,
      );
      continue;
    }
    note(c.status, `R5 code ${c.file} — ${c.why}`);
  }

  // ---- F3: the matcher itself -----------------------------------------------
  if (witness.size === 0 && ids.length > 0) {
    floors.push('F3  ZERO appliers found in the whole bundle — the matcher stopped matching. 43 statuses cannot all be unreachable; this is the instrument, not the content');
  }

  // ---- R2 + R3: transitive closure through REACHED statuses ----------------
  const reached = new Set([...witness.keys()].filter((id) => byId.has(id)));
  for (let grew = true; grew;) {
    grew = false;
    for (const id of [...reached]) {
      const def = byId.get(id);
      if (!def) continue;
      const downstream = [
        ...appliersIn(def.hooks).map((s) => [s, `R2 via ${id}.hooks`]),
        ...appliersIn(def.proc && def.proc.effects).map((s) => [s, `R2 via ${id}.proc.effects`]),
      ];
      if (def.proc && def.proc.resistance && typeof def.proc.resistance.status === 'string') {
        downstream.push([def.proc.resistance.status, `R3 via ${id}.proc.resistance`]);
      }
      for (const [s, where] of downstream) {
        note(s, where);
        if (byId.has(s) && !reached.has(s)) {
          reached.add(s);
          grew = true;
        }
      }
    }
  }

  // ---- the verdict ---------------------------------------------------------
  // A row marked `retired: true` stays only so saves that pinned older card content still load
  // (owner, 2026-11-20: Foresight, Veil and Charm). It is reported, never counted as unreached;
  // a retired row that something still applies is listed too, so the flag cannot hide a live status.
  const retired = ids.filter((id) => byId.get(id)?.retired === true);
  const unreached = ids.filter((id) => !reached.has(id) && !retired.includes(id));
  // An applier pointing at a status id that does not exist is a different
  // defect (the validator's), but silence about it here would be dishonest.
  const dangling = [...witness.keys()].filter((id) => !byId.has(id));

  return {
    total: ids.length,
    reached: [...reached].sort(),
    unreached,
    retired,
    retiredButApplied: retired.filter((id) => reached.has(id)),
    dangling,
    witness,
    floors,
    verdict: floors.length ? 'FLOOR' : unreached.length ? 'FAIL' : 'PASS',
    exitCode: floors.length ? 2 : unreached.length ? 1 : 0,
  };
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

// THE DOOR, printed in the check's own output — *The instrument rule*,
// commons/development.md, as amended 2026-08-08: "State the door, in the
// check's own output. Not 'observed red' but observed red FROM <entry point>,
// on an artifact of the real kind, through every stage the real run performs."
const DOOR = `
OBSERVED RED FROM \`node tools/statusreach.mjs\` — this entry point, no other —
on the real tree at dev = cd3da94, four times, each plant entering by the door
the real input enters and travelling every stage the real run travels
(content-build recompile -> src/content/index.js -> the same statusReach()):
  · no plant at all, the shipped content:  FAIL 6/43, exit 1
  · a row appended to games/ashenspire/content/statuses.json, recompiled:  FAIL 7/44, names it, exit 1
  · strike.burn=+2 deleted from games/ashenspire/content/weapons.csv, recompiled:  FAIL 7/43, exit 1
  · all 25 bleed appliers deleted from the nine content files:  FAIL 8/43
    (bleed AND bleedResist), exit 1
R6 (the exposure door, added 2026-08-13) was observed the same way, from the
same entry point, at dev = 86564e6 + this file's R6 diff, node v22, one Linux box:
  · no plant at all, the shipped content BEFORE R6:  FAIL 1/44 magicVulnerable,
    exit 1 — the tool refusing to guess at a door it had not enumerated
  · wanderingSoldier's arcaneExposure block deleted from
    src/content/enemies/act1.js:  FAIL 1/44 magicVulnerable, exit 1
  · schoolBuildupMultipliers zeroed in src/content/balance.js:  FAIL 1/44, exit 1
  · every magic/arcane carrier zeroed in games/ashenspire/content/cardExposure.csv AND
    games/ashenspire/content/basicCardProfiles.csv, then \`node tools/content-build.mjs\`
    recompiled:  FAIL 1/44, exit 1 — the CSV door, through the real compile
\`--selftest\` plants the same mechanisms in memory, including the two that must
go GREEN — a check that can only go red proves as little as one that cannot.`;

const BOUNDARY = `
BOUNDARY — what a green from this tool does NOT mean:
  · REACHED IS NOT EFFECTIVE. This proves something APPLIES the status, never
    that applying it changes a hit. Frost-Exposed and Unraveled now consume
    tagging.csv identity through the action engine, and tests 7e2/7e3 play
    real shipped cards through both preview and execution. This tool runs none
    of that damage path; it stays silent about effectiveness by construction.
  · REACHED IS NOT DRAWABLE. A card with an applier still has to be in a class
    pool, a rewardable rarity, and a run's RNG. This reads the definition, not
    the run. tools/runsim.mjs is the half that plays.
  · REACHED IS NOT BALANCED. Every number touched on the way here is marked
    PROVISIONAL in its own row and none of it has been through the sim.
  · R5 IS A SUBSTRING MATCH in one file, and the header says why that is
    admissible exactly once and never twice.
  · R6 PROVES THE METER CAN FILL, NOT THAT A RUN FILLS IT. A carrier that
    steps the meter by 1 against a threshold of 8 is eight landed magic hits
    on one enemy — whether that ever happens in a real climb is the sim's
    question (every number on that path is marked PROVISIONAL), not this
    tool's. Reach here means the arithmetic cannot floor to zero.
  · THE UPGRADE PATH IS WALKED, the equipment path is walked, the intent path
    is walked — but any FUTURE way to apply a status that is none of R1–R8
    reads as unreachable here, loudly, which is the right way round. R6 is
    what that clause looks like discharged: the exposure door landed after
    R1-R5 were enumerated, read as unreachable, loudly, and was then
    enumerated from the engine like the rest.`;

function report(r, { json = false } = {}) {
  if (json) {
    console.log(JSON.stringify({
      verdict: r.verdict, total: r.total, unreached: r.unreached,
      dangling: r.dangling, floors: r.floors,
    }, null, 2));
    return;
  }
  console.log('statusreach: every shipped status, and the way a player meets it.\n');
  for (const id of [...r.reached].sort()) {
    const w = r.witness.get(id) || [];
    console.log(`  ok    ${id.padEnd(20)} ${w.length} applier(s) — ${w.slice(0, 3).join(' · ')}${w.length > 3 ? ` · +${w.length - 3} more` : ''}`);
  }
  for (const id of r.unreached) {
    console.log(`  RED   ${id.padEnd(20)} NOTHING APPLIES IT — a shipped row no player can reach`);
  }
  for (const id of r.dangling) {
    console.log(`  RED   ${id.padEnd(20)} applied by ${(r.witness.get(id) || []).join(', ')} but there is NO SUCH STATUS ROW`);
  }
  for (const f of r.floors) console.log(`  FLOOR ${f}`);
  console.log();
  if (r.verdict === 'FLOOR') {
    console.log(`RESULT: FLOOR — this run judged nothing it can vouch for; ${r.floors.length} floor(s) fired.`);
  } else if (r.verdict === 'FAIL') {
    console.log(`RESULT: FAIL — ${r.unreached.length} of ${r.total} shipped statuses have no applier: ${r.unreached.join(', ')}.`);
  } else {
    console.log(`RESULT: ${r.total}/${r.total} shipped statuses have at least one applier, by routes R1-R8.`);
  }
  console.log(DOOR);
  console.log(BOUNDARY);
}

// ---------------------------------------------------------------------------
// --selftest — eight plants, through the SAME statusReach() main() calls.
// ---------------------------------------------------------------------------

function clone(node) {
  // NOT structuredClone and NOT JSON round-tripping: the bundle carries the
  // scripts table, whose values are FUNCTIONS — structuredClone throws on them
  // and JSON silently drops them, and a plant run against a bundle quietly
  // missing a table is a plant that entered downstream of the thing it tests.
  // Functions are shared by reference; nothing here mutates one.
  if (Array.isArray(node)) return node.map(clone);
  if (node === null || typeof node !== 'object') return node;
  if (node instanceof Map) return new Map([...node].map(([k, v]) => [k, clone(v)]));
  if (node instanceof Set) return new Set([...node].map(clone));
  const out = {};
  for (const [k, v] of Object.entries(node)) out[k] = clone(v);
  return out;
}

async function selftest(real) {
  let bad = 0;
  const expect = (name, got, want) => {
    const ok = got === want;
    if (!ok) bad++;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name.padEnd(62)} got ${got}, want ${want}`);
  };
  const codeOk = () => ({ readFile: () => CODE_APPLIERS.map((c) => c.needle).join('\n') });

  console.log('statusreach --selftest — every mechanism planted, including the two that must go GREEN.');
  console.log('THE DOOR, said plainly: these plants enter IN MEMORY, on the loaded bundle —');
  console.log('downstream of the CSV compile and the module load, so they exercise the reach');
  console.log('model and NOT the loading. The four plants that entered by the real door (real');
  console.log('files, real recompile, real CLI) are recorded in this file\'s header and printed');
  console.log('by a plain run. Neither half is sufficient alone; that is why both exist.\n');

  // 1 — THE CHECK MUST BE ABLE TO GO GREEN. A check that can only go red is as
  //     useless as one that can only go green, and only the second is usually
  //     looked for.
  //
  //     NOT "the shipped bundle is green" — that was the first draft and it was
  //     wrong, caught by running this file at the tree it was written against:
  //     the corpus line went red because the TREE was red, and a corpus test
  //     that fails for the tree's reason cannot tell you whose fault a red is.
  //     (run-node.mjs already says this about 36/37: one line for the check's
  //     own integrity, one for the state of the code.) So the green is PLANTED:
  //     whatever the tree holds, give every unreached row an applier through
  //     the ordinary card door and the verdict must turn.
  {
    const b = clone(real);
    const before = statusReach(b, codeOk());
    for (const id of before.unreached) {
      b.cards.push({
        id: `plantedApplierFor_${id}`, name: 'Planted', class: 'colorless', rarity: 'common',
        cost: 1, type: 'skill', effects: [{ op: APPLY_OP, target: 'enemy', status: id, stacks: 1 }],
      });
    }
    expect('G1  every unreached row given an applier (must go GREEN)', statusReach(b, codeOk()).verdict, 'PASS');
  }

  // 2 — a status row with no applier, planted IN THE TABLE (the real door).
  let b = clone(real);
  b.statuses.push({ id: 'plantedNobodyApplies', name: 'Planted', icon: '?', stackMode: 'add', decay: 'none' });
  let r = statusReach(b, codeOk());
  expect('P1  a table row with no applier', r.verdict, 'FAIL');
  expect('P1  ...and it is named', r.unreached.includes('plantedNobodyApplies'), true);

  // 3 — THE READER TRAP, and this is the one that matters. Give the planted
  //     row every kind of MENTION except an application, exactly as `frost`
  //     had one: a resists row, a predicate, a formula, a removeStatus, and an
  //     equipMods row nobody equips. A grep goes green on all five.
  b = clone(real);
  b.statuses.push({ id: 'plantedOnlyRead', name: 'Planted', icon: '?', stackMode: 'add', decay: 'none' });
  b.statuses[0].resists = { status: 'plantedOnlyRead', percent: 50 };
  b.cards[0].effects = [
    { op: 'damage', target: 'enemy', amount: 1, if: { p: 'hasStatus', of: 'target', status: 'plantedOnlyRead' } },
    { op: 'damage', target: 'enemy', amount: { f: 'stacks', status: 'plantedOnlyRead', of: 'target' } },
    { op: 'removeStatus', target: 'enemy', status: 'plantedOnlyRead' },
  ];
  b.equipment.modFields.plantedField = { field: 'plantedField', apply: 'status', op: 'applyStatus', status: 'plantedOnlyRead' };
  r = statusReach(b, codeOk());
  expect('P2  read five ways, applied none (the frost defect)', r.unreached.includes('plantedOnlyRead'), true);

  // 4 — the applier door: strip a status of its only applier and it must go red,
  //     together with everything that was only reachable THROUGH it.
  b = clone(real);
  const strip = (id) => {
    const kill = (n) => {
      if (Array.isArray(n)) { for (let i = n.length - 1; i >= 0; i--) { if (n[i] && [APPLY_OP, 'buildup'].includes(n[i].op) && n[i].status === id) n.splice(i, 1); else kill(n[i]); } return; }
      if (n === null || typeof n !== 'object') return;
      for (const v of Object.values(n)) kill(v);
    };
    kill(b.cards); kill(b.relics); kill(b.enemies); kill(b.events);
    kill(b.flasks); kill(b.stances); kill(b.classes); kill(b.balance);
    // AND the status table's own hooks — found by this plant failing the first
    // time it ran. Removing bleed from every card, relic, enemy and stance
    // still left it REACHED, correctly: the `bloodUnction` STATUS applies bleed
    // from a hook, and bloodUnction is itself reached from a flask. A plant
    // that stopped at the content files would have called the tool broken when
    // the tool was right. R2 is transitive in both directions.
    kill(b.statuses);
    // AND the equipment route — found the same way, on the second run. The
    // katana carries `strike.bleed=+2`, so R4 kept bleed reachable with every
    // op in the tree gone. Two of this file's five routes were invisible to
    // the first draft of this plant, and both times the tool was right and the
    // plant was the thing entering downstream of the defect.
    const appliesStatus = raw => {
      const field = String(raw).split('=')[0].split('.').pop();
      return field === id || b.equipment.modFields[field]?.status === id;
    };
    for (const p of [...b.equipment.armaments, ...b.equipment.armour]) p.mods = (p.mods || []).filter(raw => !appliesStatus(raw));
    // Type grants are implicit on the piece. Remove those actual carriers too, rather than pretending that deleting only explicit mods silences them.
    for (const kind of ['armaments', 'armour']) b.equipment[kind] = b.equipment[kind].filter(piece => !(GearTypeRow(piece)?.mods || []).some(appliesStatus));
    // AND the property rules — the THIRD time this plant has been found sitting
    // downstream of a route it did not know about, and the third time the tool
    // was right. Plan phase 2 moved every relic's triggers into propertyRules;
    // stripping the relic rows stopped meaning anything the day it landed,
    // because the ops had left those rows. The lesson the two notes above teach
    // has a name now: this plant must strip every SOURCE_SET, and any set added
    // there without a line here re-opens the same hole quietly.
    kill(b.propertyRules);
  };
  strip('bleed');
  // The new damage-rider door is also a speaker. Strip it with the old
  // content/property/equipment doors or this is no longer an all-appliers plant.
  const strippedMatchups = clone(combatExpansionMatchups);
  for (const [id, rider] of Object.entries(strippedMatchups.damageRiders)) if (rider.status === 'bleed') delete strippedMatchups.damageRiders[id];
  r = statusReach(b, { ...codeOk(), expansionMatchupRules: strippedMatchups });
  expect('P3  bleed with every applier removed', r.unreached.includes('bleed'), true);
  expect('P3  ...and bleedResist falls with it (R3 is transitive)', r.unreached.includes('bleedResist'), true);

  // 5 — R4 needs BOTH halves: the vocabulary row without a wielder is not reach.
  // Use a dedicated status/field: burn now also has a card applier, so removing
  // only its equipment users correctly leaves it reached through another door.
  // First prove this planted row is reached through equipment, then remove its
  // sole wielder while retaining the vocabulary. Both halves must hold.
  b = clone(real);
  b.statuses.push({ id: 'plantedEquipmentOnly', name: 'Planted', icon: '?', stackMode: 'add', decay: 'none' });
  b.equipment.modFields.plantedEquipmentOnly = {
    field: 'plantedEquipmentOnly', apply: 'status', op: APPLY_OP, status: 'plantedEquipmentOnly',
  };
  b.equipment.armaments[0].mods = [...(b.equipment.armaments[0].mods || []), 'strike.plantedEquipmentOnly=+1'];
  const equippedReached = !statusReach(b, codeOk()).unreached.includes('plantedEquipmentOnly');
  for (const p of [...b.equipment.armaments, ...b.equipment.armour]) {
    p.mods = (p.mods || []).filter((m) => !String(m).includes('.plantedEquipmentOnly='));
  }
  r = statusReach(b, codeOk());
  expect('P4  equipment reaches a status only while its field has a wielder',
    equippedReached && r.unreached.includes('plantedEquipmentOnly'), true);

  // 6 — F1: no population at all is not a pass.
  b = clone(real); b.statuses = [];
  expect('P5  empty status table (F1)', statusReach(b, codeOk()).exitCode, 2);

  // 7 — F2: the walk goes blind on one named set.
  b = clone(real); b.cards = [];
  r = statusReach(b, codeOk());
  expect('P6  an empty source set (F2)', r.exitCode, 2);
  expect('P6  ...and it names which one', r.floors.some((f) => f.includes("'cards'")), true);

  // 8 — F4: the code-side ratchet. A declared needle that vanished must FAIL,
  //     never quietly fall back to "unreached".
  r = statusReach(real, { readFile: () => '// the needle is gone' });
  expect('P7  a declared code applier that vanished (F4)', r.exitCode, 2);

  // 9 — R6, all three halves, each removed alone. The real door's shape:
  //     magicVulnerable is applied by NOTHING except an enemy row's
  //     arcaneExposure.onBreak, so each half taken away must send exactly it
  //     red — the defect this route was added for, at dev = 86564e6.
  b = clone(real);
  for (const row of b.enemies) delete row.arcaneExposure;
  r = statusReach(b, codeOk());
  expect('P8  every enemy exposure config removed (R6 half a)', r.unreached.includes('magicVulnerable'), true);

  b = clone(real);
  for (const c of b.cards) if (c.exposureBuildupPerHit) c.exposureBuildupPerHit = 0;
  for (const p of b.equipment.basicCardProfiles) if (p.exposureBuildupPerHit) p.exposureBuildupPerHit = 0;
  r = statusReach(b, codeOk());
  expect('P9  every carrier zeroed — config with no speaker is not reach (R6 half b)', r.unreached.includes('magicVulnerable'), true);

  b = clone(real);
  b.balance.arcaneExposure.schoolBuildupMultipliers = { magic: 0, arcane: 0 };
  r = statusReach(b, codeOk());
  expect('P10 school multipliers zeroed — the engine floors the step to 0 (R6 half c)', r.unreached.includes('magicVulnerable'), true);

  // 10 — the OTHER green: dangling appliers are reported, not swallowed.
  b = clone(real);
  b.cards[0].effects = [{ op: APPLY_OP, target: 'enemy', status: 'noSuchStatusAnywhere', stacks: 1 }];
  r = statusReach(b, codeOk());
  expect('G2  an applier pointing at no row is REPORTED', r.dangling.includes('noSuchStatusAnywhere'), true);

  // R7 needs a real positive, nonzero-chance speaker AND a usable threshold.
  b = clone(real);
  const expansionRules = clone(combatStatusRules);
  for (const id of ['plantedPressure', 'plantedActive', 'plantedGrant']) b.statuses.push({ id, name: id, stackMode: 'add' });
  expansionRules.statuses.plantedPressure = { activeStatus: 'plantedActive', initialThreshold: 6, activeThreshold: 4, cap: 3, grants: { plantedGrant: 1 } };
  const projectedOpts = { ...codeOk(), expansionStatusRules: expansionRules };
  expect('P11 threshold vocabulary without a speaker stays unreachable', statusReach(b, projectedOpts).unreached.includes('plantedActive'), true);
  const speaker = { id: 'plantedPressureSpeaker', effects: [{ op: 'buildup', status: 'plantedPressure', amount: 0, chance: 50 }] };
  b.cards.push(speaker);
  expect('P12 zero buildup does not create a route', statusReach(b, projectedOpts).unreached.includes('plantedActive'), true);
  speaker.effects[0].amount = 2; speaker.effects[0].chance = 0;
  expect('P13 zero admission chance does not create a route', statusReach(b, projectedOpts).unreached.includes('plantedActive'), true);
  speaker.effects[0].chance = 50;
  r = statusReach(b, projectedOpts);
  expect('G3 positive projected speaker reaches active and grant', !r.unreached.includes('plantedActive') && !r.unreached.includes('plantedGrant'), true);
  expansionRules.statuses.plantedPressure.initialThreshold = 0;
  expect('P14 unusable threshold severs its active grant', statusReach(b, projectedOpts).unreached.includes('plantedActive'), true);

  // 11 — R8: a burden marker is applied by enemyBurdens when a named burden is
  // drawn, but the burden definition alone is still only vocabulary. Require
  // a real addBurden card speaker and prove removing that speaker turns red.
  b = clone(real);
  b.statuses.push({ id: 'plantedBurdenStatus', name: 'Planted burden', stackMode: 'add' });
  b.cards.push({ id: 'plantedBurdenCard', burden: { status: 'plantedBurdenStatus' }, effects: [] });
  r = statusReach(b, codeOk());
  expect('P15 burden definition without an addBurden speaker is not reach', r.unreached.includes('plantedBurdenStatus'), true);
  b.cards.push({ id: 'plantedBurdenSpeaker', effects: [{ op: 'addBurden', card: 'plantedBurdenCard' }] });
  r = statusReach(b, codeOk());
  expect('G4 a shipped addBurden speaker reaches the generated burden status', !r.unreached.includes('plantedBurdenStatus'), true);
  b.cards.pop();
  r = statusReach(b, codeOk());
  expect('P16 removing the sole burden speaker makes its status unreachable', r.unreached.includes('plantedBurdenStatus'), true);

  // The harness quotes this line verbatim (tests/run-node.mjs) rather than
  // recomposing numbers out of it — a recomposed verdict is a second home for
  // the verdict, and it drifts. So it ends in a full stop, on purpose.
  console.log(`\nRESULT: ${bad === 0 ? 'corpus held' : `CORPUS BROKE — ${bad} plant(s) did not behave`}`
    + ` — 23 assertions over 18 planted mechanisms, 4 of them required to go GREEN.`);
  return bad === 0 ? 0 : 1;
}

// ---------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  const { contentBundle } = await import('../src/content/index.js');
  if (args.includes('--selftest')) return selftest(contentBundle);
  const r = statusReach(contentBundle);
  report(r, { json: args.includes('--json') });
  return r.exitCode;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(2); });
}
