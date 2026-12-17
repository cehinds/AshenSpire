import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { GlowsForCard, HandGlowLook, HighlightTriggers } from '../src/engine/handGlow.js';
import { LoadFixture, PlayFixtureCard, StartFixtureFight } from './combatRulesHarness.mjs';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/play-chain.json', import.meta.url));
const fixture = LoadFixture(FIXTURE_PATH);
const { powerId, smashId, guardId } = fixture.glow;
const NONE = 0;

function cardDefinition(cardId)
{
    return fixture.cards.find((card) => card.id === cardId);
}

function fightWithGlowPower()
{
    const combat = StartFixtureFight(fixture, []);
    combat.piles.hand = [];
    PlayFixtureCard(combat, fixture, powerId, fixture.firstCard);
    return combat;
}

test('a highlighted power trigger is found once the power is in play', () =>
{
    const combat = StartFixtureFight(fixture, []);
    assert.equal(HighlightTriggers(combat, combat.player).length, NONE);
    const played = fightWithGlowPower();
    assert.equal(HighlightTriggers(played, played.player).length, 1);
});

test('only the cards that would continue the chain glow', () =>
{
    const combat = fightWithGlowPower();
    assert.equal(GlowsForCard(combat, combat.player, cardDefinition(smashId)), true);
    assert.equal(GlowsForCard(combat, combat.player, cardDefinition(guardId)), false);
});

test('nothing glows before a card has been played', () =>
{
    const combat = StartFixtureFight(fixture, []);
    assert.equal(GlowsForCard(combat, combat.player, cardDefinition(smashId)), false);
});

test('the glow class and colour come from the rules', () =>
{
    const combat = StartFixtureFight(fixture, []);
    const look = HandGlowLook(combat.registries);
    assert.ok(look.className);
    assert.ok(look.colorVar.startsWith('--'));
    assert.ok(look.color);
});
