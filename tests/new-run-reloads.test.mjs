// A run started today loads back today: every class the profile offers saves, and its own
// attribute mode snapshot accepts the spread it started with. Cases: fixtures/new-run-reloads.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRng } from '../src/engine/rng.js';
import { createMemoryStorage, createSaveManager } from '../src/engine/save.js';
import { LoadSavedRunContext } from '../src/engine/savedRunContext.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { gameProfileClassAvailable } from '../src/model/gameProfileRun.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import CASE from './fixtures/new-run-reloads.json' with { type: 'json' };

const profile = resolveGameProfile(CASE.profileId);

function defaultRegistries()
{
    const authored = applyGameProfileToContent(contentBundle, profile);
    return bindGameProfileRegistries(createRegistries(authored), profile);
}

function startableClassIds(registries)
{
    const subject = { gameProfile: profile };
    return registries.classes.all()
        .map(classDef => classDef.id)
        .filter(classId => gameProfileClassAvailable(subject, {}, classId));
}

function reloaded(registries, classId)
{
    const manager = createSaveManager(createMemoryStorage());
    const run = createRunState({
        registries,
        classId,
        seed: CASE.seed,
        profileMeta: manager.loadMeta(),
    });
    manager.saveRun(run, createRng(CASE.seed), CASE.slot);
    return LoadSavedRunContext(manager, CASE.slot);
}

test(CASE.title, () =>
{
    const registries = defaultRegistries();
    const classIds = startableClassIds(registries);
    assert.ok(classIds.length > 0);
    for (const classId of classIds)
    {
        const context = reloaded(registries, classId);
        assert.ok(context.run, context.reason);
        assert.equal(context.run.class, classId);
    }
});
