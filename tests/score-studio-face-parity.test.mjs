// Owner rule: the number in a card's Studio amount box is the number its Studio face prints.
// Both read CardOwnFaceRules, so every core card's box, face and JSON amount agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { staticCardTokens } from '../src/model/playingCard.js';
import { computeTokenBindings } from '../src/model/validate.js';
import {
    CardOwnFaceRules,
    FaceAmountFor,
    StudioOwnTokens,
} from '../tools/score-studio/faceAmount.js';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-face-parity.json', import.meta.url));
const ROOT_PATH = fileURLToPath(new URL('../', import.meta.url));
const AMOUNT_FIELD = 'amount';

const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const profile = Profile.resolveGameProfile(fixture.profileId);
const content = Profile.applyGameProfileToContent(contentBundle, profile);
const registries = Profile.bindGameProfileRegistries(createRegistries(content), profile);
const packCards = JSON.parse(readFileSync(join(ROOT_PATH, fixture.cardsFile), 'utf8'));

function OwnRulesFor(classId)
{
    const run = createRunState({
        registries,
        classId,
        seed: fixture.seed,
        profileMeta: {
            gameProfileUnlocks: {
                [profile.id]: { completedRunIds: fixture.unlockedRuns },
            },
        },
    });
    return CardOwnFaceRules(run);
}

const rulesByClass = new Map(fixture.classes.map(classId => [classId, OwnRulesFor(classId)]));

function RulesFor(definition)
{
    return rulesByClass.get(definition.class) ?? rulesByClass.get(fixture.fallbackClass);
}

// The box of a stack-count op shows its stacks, not the printed number, as the Studio does.
function AmountBindings(definition)
{
    const effects = definition.effects || [];
    return computeTokenBindings(effects)
        .filter(binding => binding.field === AMOUNT_FIELD)
        .filter(binding => !fixture.stackCountOps.includes(effects[binding.index].op));
}

// A formula amount has no single authored number to compare.
function SameAsAuthored(row)
{
    return !Number.isFinite(row.authored) || row.box === row.authored;
}

function Mismatches(definition)
{
    const rules = RulesFor(definition);
    const readTokens = card => StudioOwnTokens(card, registries, rules);
    const face = staticCardTokens(definition, registries, rules);
    return AmountBindings(definition)
        .map(binding => ({
            id: definition.id,
            token: binding.token,
            box: FaceAmountFor(definition, binding.index, readTokens),
            face: face[binding.token],
            authored: definition.effects[binding.index].amount,
        }))
        .filter(row => Number.isFinite(row.box))
        .filter(row => row.box !== row.face || !SameAsAuthored(row));
}

test('every core card prints its authored number in the Studio box and face', () =>
{
    const live = packCards
        .filter(card => registries.cards.has(card.id))
        .map(card => structuredClone(registries.cards.get(card.id)));
    assert.ok(live.length > 0, 'the core pack has cards');
    const mismatches = live.flatMap(Mismatches);
    assert.deepEqual(mismatches, [], JSON.stringify(mismatches.slice(0, 5)));
});
