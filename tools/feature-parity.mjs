#!/usr/bin/env node
// Writes what a player reads about statuses and cards in the shipped Core game, so a refactor that
// should change nothing can be compared before and after: node tools/feature-parity.mjs <out.json>.
import { writeFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { fixCoreStatusDefinition } from '../src/model/fixCoreMechanics.js';
import { statusPresentationDefinition } from '../src/model/statusPresentation.js';
import { cardFaceLines } from '../src/model/cardFaceText.js';

const PROFILE_ID = 'default';
const SEED = 511;
const ENEMY_IDS = Object.freeze(['wanderingSoldier']);
const CLASS_IDS = Object.freeze([
    'reaver',
    'rogue',
    'starseer',
    'herald',
]);
const UNLOCKED_META = Object.freeze({
    gameProfileUnlocks: {
        core: {
            completedRunIds: [
                'a',
                'b',
                'c',
            ],
        },
    },
});
const JSON_INDENT = 1;

function coreRegistries()
{
    const profile = resolveGameProfile(PROFILE_ID);
    const content = applyGameProfileToContent(contentBundle, profile);
    return bindGameProfileRegistries(createRegistries(content), profile);
}

function fightFor(registries, classId)
{
    const run = createRunState({
        registries,
        classId,
        seed: SEED,
        profileMeta: UNLOCKED_META,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [...ENEMY_IDS],
    });
}

function statusWords(combat, registries)
{
    const words = {};
    for (const definition of registries.statuses.all())
    {
        const id = definition.id;
        const core = fixCoreStatusDefinition(combat, id, definition, combat.player);
        const shown = statusPresentationDefinition(combat, id, definition, combat.player);
        words[id] = {
            name: shown?.name ?? null,
            tooltip: shown?.tooltip ?? null,
            description: shown?.description ?? null,
            coreTooltip: core?.tooltip ?? null,
            coreDescription: core?.description ?? null,
        };
    }
    return words;
}

function cardFaces(combat, registries)
{
    const faces = {};
    for (const definition of registries.cards.all())
    {
        faces[definition.id] = cardFaceLines(definition, null, registries, combat.fixCoreRules);
    }
    return faces;
}

function snapshot()
{
    const registries = coreRegistries();
    const byClass = {};
    for (const classId of CLASS_IDS)
    {
        const combat = fightFor(registries, classId);
        byClass[classId] = {
            statuses: statusWords(combat, registries),
            cards: cardFaces(combat, registries),
        };
    }
    return byClass;
}

const outPath = process.argv[2];
if (!outPath)
{
    throw new Error('Name the output file: node tools/feature-parity.mjs <out.json>');
}
writeFileSync(outPath, `${JSON.stringify(snapshot(), null, JSON_INDENT)}\n`);
