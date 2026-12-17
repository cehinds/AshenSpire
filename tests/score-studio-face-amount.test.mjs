// Owner rule: the Studio number is the card's own number, with no hidden multiplier.
// A Necrotic card's box takes no element stage and every typed number round-trips.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { staticCardTokens } from '../src/model/playingCard.js';
import { fixCoreRules } from '../src/model/fixCoreRulesCache.js';
import { WithFixCoreFactors } from './helpers/mech-c.mjs';
import {
    StudioOwnTokens,
    FaceAmountFor,
    AuthoredAmountForFace,
} from '../tools/score-studio/faceAmount.js';

const PROFILE_ID = 'default';
const CLASS_ID = 'starseer';
const SEED = 31;
const NECROTIC_CARD_ID = 'blightTouch';
const NECROTIC_FACTOR_GROUP = 'necrotic';
const DAMAGE_OP = 'damage';
const TYPED_AMOUNTS = [
    1,
    2,
    3,
    4,
    5,
    6,
    7,
];
const UNLOCKED_RUNS = [
    'a',
    'b',
    'c',
    'd',
    'e',
    'f',
];

const profile = Profile.resolveGameProfile(PROFILE_ID);
const content = Profile.applyGameProfileToContent(contentBundle, profile);
const registries = Profile.bindGameProfileRegistries(createRegistries(content), profile);

function OwnFaceRules()
{
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        profileMeta: {
            gameProfileUnlocks: {
                [profile.id]: { completedRunIds: UNLOCKED_RUNS },
            },
        },
    });
    // Shipped Necrotic reads x1; the face takes the fixture's stage so the box can differ from it.
    const elementRules = WithFixCoreFactors(fixCoreRules(run), NECROTIC_FACTOR_GROUP);
    return {
        ...run,
        faceAttributes: {},
        gearRules: [],
        fixCoreRules: elementRules,
    };
}

const rules = OwnFaceRules();
const readTokens = def => StudioOwnTokens(def, registries, rules);
const card = structuredClone(registries.cards.get(NECROTIC_CARD_ID));
const damageIndex = card.effects.findIndex(effect => effect.op === DAMAGE_OP);

test('a Necrotic card box shows its own amount, without the element stage', () =>
{
    const box = FaceAmountFor(card, damageIndex, readTokens);
    const face = staticCardTokens(card, registries, rules).damage;
    assert.ok(Number.isFinite(box), 'the box has a number');
    assert.ok(box > face, `the face takes Necrotic x0.7 (${face}); the box (${box}) does not`);
});

test('every typed Necrotic amount round-trips through the stored authored amount', () =>
{
    for (const typed of TYPED_AMOUNTS)
    {
        const stored = structuredClone(card);
        const authored = AuthoredAmountForFace(card, damageIndex, typed, readTokens);
        stored.effects[damageIndex].amount = authored;
        assert.equal(FaceAmountFor(stored, damageIndex, readTokens), typed, `typed ${typed}`);
    }
});
