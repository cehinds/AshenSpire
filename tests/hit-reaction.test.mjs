// Composable hit reactions: the rules and the resolver (src/model/hitReaction.js).
// Every title, hit and expected value comes from tests/fixtures/hit-reaction-parity.json,
// recorded from the fixed hit-feel keys before they became rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { uiConfig } from '../src/config/generated/ui.js';
import {
  BodyKeyframes,
  ReactionEvent,
  ResolveReaction,
  SampleBodyTrack,
  WithoutGatedKinds,
} from '../src/model/hitReaction.js';
import { ParticleOffsets } from '../src/model/hitParticles.js';
import { HitFloaterLook, HitSoundCues } from '../src/model/authoredHitReactions.js';
import { ResizeBox } from '../src/content/hitFx.js';
import { ReactionsFromLegacy } from '../tools/hit-reaction-legacy.mjs';
import fixture from './fixtures/hit-reaction-parity.json' with { type: 'json' };
import authored from '../games/ashenspire/content/combatFeel.json' with { type: 'json' };

const { titles, semantics } = fixture;
const catalog = uiConfig.presentation.hitReactionBlocks.components;
const migrated = ReactionsFromLegacy(fixture.legacy);
const hitEvent = (fields) => ReactionEvent({ event: fixture.eventName, ...fields });
const pxOf = (resolved) => resolved.blocks.shake?.px ?? 0;
const holdOf = (resolved) => resolved.blocks.hitStop?.holdMs ?? 0;

const migratedIds = new Set(migrated.map((rule) => rule.id));
const paletteRules = authored.reactions.filter((rule) => rule.when?.palette);
const [firstHit] = fixture.events;

test(titles.rules, () => {
  const kept = authored.reactions.filter((rule) => migratedIds.has(rule.id));
  assert.deepEqual(kept, migrated);
});

test(titles.unpaletted, () =>
{
  for (const row of fixture.events)
  {
    const event = hitEvent(row);
    const resolved = ResolveReaction(event, authored.reactions, catalog);
    assert.deepEqual(resolved, ResolveReaction(event, migrated, catalog), JSON.stringify(row));
  }
});

test(titles.paletteRules, () =>
{
  for (const rule of paletteRules)
  {
    const event = hitEvent({
      ...firstHit,
      palette: rule.when.palette,
    });
    const resolved = ResolveReaction(event, authored.reactions, catalog);
    assert.equal(resolved.ms, rule.ms ?? catalog.defaults.ms, rule.id);
    for (const block of rule.blocks)
    {
      assert.ok(block.kind in resolved.blocks, JSON.stringify([rule.id, block.kind]));
    }
  }
});

test(titles.parity, () => {
  for (const row of fixture.events)
  {
    const resolved = ResolveReaction(hitEvent(row), migrated, catalog);
    const label = JSON.stringify(row);
    assert.equal(resolved.ms, row.expect.ms, label);
    assert.equal(pxOf(resolved), row.expect.shakePx, label);
    assert.equal(holdOf(resolved), row.expect.holdMs, label);
    assert.equal(resolved.blocks.offset.dx, row.expect.dx, label);
  }
});

test(titles.track, () => {
  for (const row of fixture.track)
  {
    const probe = hitEvent({
      side: fixture.events.find((event) => event.side === row.side).side,
      hp: row.hp,
      maxHp: row.maxHp,
      crit: false,
    });
    const track = SampleBodyTrack(ResolveReaction(probe, migrated, catalog), row.progress);
    assert.ok(track.dx === row.dx, JSON.stringify(row));
    assert.deepEqual(ResizeBox(fixture.box, track), row.squashBox, JSON.stringify(row));
    assert.equal(track.tint !== null, row.tintActive, JSON.stringify(row));
    assert.ok(track.tint === null || track.tint === fixture.maskColor);
    assert.equal(track.opacity, row.tintActive ? fixture.maskOpacity : 0);
  }
});

test(titles.semantics, () => {
  for (const row of semantics.cases)
  {
    const resolved = ResolveReaction(hitEvent(row.event), semantics.reactions, catalog);
    const { blocks } = resolved;
    assert.equal(resolved.ms, row.ms, row.label);
    assert.deepEqual((blocks.particles ?? []).map((block) => block.count), row.particles, row.label);
    assert.equal(blocks.flash?.color ?? null, row.flashColor, row.label);
    assert.equal(blocks.floater?.size ?? null, row.floater, row.label);
    assert.deepEqual((blocks.sound ?? []).map((block) => block.cue), row.sounds, row.label);
  }
});

test(titles.unknown, () => {
  const resolved = ResolveReaction(hitEvent(semantics.cases.at(-1).event), semantics.reactions, catalog);
  assert.equal(Object.keys(resolved.blocks).includes(semantics.unknownKind), false);
});

test(titles.gates, () => {
  const resolved = ResolveReaction(hitEvent(semantics.cases[0].event), semantics.gatedReactions, catalog);
  const gated = WithoutGatedKinds(resolved, catalog, (name) => semantics.gatesOn.includes(name));
  assert.deepEqual(Object.keys(gated.blocks).sort(), [...semantics.gatedKept].sort());
  for (const kind of semantics.gatedRemoved)
  {
    assert.equal(kind in gated.blocks, false);
  }
});

test(titles.catalog, () => {
  const combines = Object.values(catalog.vocab.combine);
  for (const kind of Object.values(catalog.kinds))
  {
    assert.ok(combines.includes(kind.combine));
    assert.ok(catalog.phases.includes(kind.phase));
    for (const param of Object.values(kind.params))
    {
      assert.ok(Object.hasOwn(param, fixture.defaultKey));
    }
    for (const gate of kind.gates)
    {
      assert.ok(gate in catalog.gates);
    }
  }
});

test(titles.bodyFrames, () => {
  for (const row of fixture.bodyFrames)
  {
    const resolved = ResolveReaction(hitEvent(row.event), authored.reactions, catalog);
    assert.deepEqual(BodyKeyframes(resolved), row.stops, JSON.stringify(row.event));
  }
});

test(titles.floaterLook, () => {
  for (const row of fixture.floaterLook)
  {
    assert.deepEqual(HitFloaterLook({ blocks: row.blocks }), row.expect);
  }
});

test(titles.soundCues, () => {
  for (const row of fixture.soundCues)
  {
    assert.deepEqual(HitSoundCues({ blocks: row.blocks }), row.expect);
  }
});

test(titles.particles, () => {
  const { rounding, randomValue } = fixture.particles;
  const round = (value) => Math.round(value * rounding) / rounding + 0;
  for (const row of fixture.particles.cases)
  {
    const offsets = ParticleOffsets(row.block, row.enemy, catalog, () => randomValue);
    assert.equal(offsets.length, row.count, row.name);
    assert.equal(round(offsets[0].dx), row.dx, row.name);
    assert.equal(round(offsets[0].dy), row.dy, row.name);
  }
});
