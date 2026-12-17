// Core-profile fights with planted start statuses and optional planted prevention rules.
// The Invulnerability and Decoy tests open their fights here.
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../../src/model/gameProfile.js';
import { createRunState } from '../../src/model/state.js';
import { createRng } from '../../src/engine/rng.js';
import { createRunCombat } from '../../src/engine/runCombat.js';

export function CoreRegistries(profileRef)
{
    const profile = resolveGameProfile(profileRef);
    const content = applyGameProfileToContent(contentBundle, profile);
    return bindGameProfileRegistries(createRegistries(content), profile);
}

// Planted start statuses; 0 stacks plants nothing, for a control case.
export function Planted(status, stacks)
{
    return stacks > 0
        ? [
            {
                status,
                stacks,
            },
        ]
        : [];
}

// The run carries its frozen fight rules.
// A planted prevention block or Counter setting replaces only that part.
function withMatchupOverrides(run, { prevention, counter })
{
    if (!prevention && !counter)
    {
        return;
    }
    const rules = run.combatExpansionRules;
    const matchups = rules.matchups;
    run.combatExpansionRules = {
        ...rules,
        matchups: {
            ...matchups,
            prevention: prevention ?? matchups.prevention,
            counter: {
                ...matchups.counter,
                ...counter,
            },
        },
    };
}

/**
 * plant: { classId, seed, unlockedRunIds };
 * fight: { enemyId, enemyStatuses, playerStatuses, prevention, counter }.
 */
export function OpenCoreFight(
    registries,
    plant,
    fight,
)
{
    const run = createRunState({
        registries,
        classId: plant.classId,
        seed: plant.seed,
        profileMeta: {
            gameProfileUnlocks: {
                core: {
                    completedRunIds: plant.unlockedRunIds,
                },
            },
        },
    });
    withMatchupOverrides(run, fight);
    return createRunCombat({
        registries,
        run,
        rng: createRng(plant.seed),
        enemyIds: [fight.enemyId],
        enemyStatuses: fight.enemyStatuses ?? [],
        playerStatuses: fight.playerStatuses ?? [],
    });
}
