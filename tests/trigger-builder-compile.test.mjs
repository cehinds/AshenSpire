import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { ReadTriggerCatalog, SaveTriggerReaction } from '../tools/trigger-builder-store.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';

const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
const COPY_PATHS = [
    'package.json', 'art-manifest.json', 'content', 'engine', 'games', 'src', 'tools',
    'tests/accuracyFixture.mjs',
];
const VISUAL_PATH = 'content/source/combatVisualBindings.json';

test('real owner compilers roundtrip relic, feature status and enemy reactions in isolation', async () =>
{
    const root = await mkdtemp(join(tmpdir(), 'trigger-compile-'));
    await Promise.all(COPY_PATHS.map(async (path) =>
    {
        await mkdir(dirname(join(root, path)), { recursive: true });
        await cp(join(REPOSITORY, path), join(root, path), { recursive: true });
    }));
    let liveRuntime;
    for (const requested of ['relic', 'status', 'enemy', 'stance', 'played', 'endTurnInHand'])
    {
        const lifecycle = ['played', 'endTurnInHand'].includes(requested) ? requested : null;
        const kind = lifecycle ? 'card' : requested;
        const catalog = await ReadTriggerCatalog(root);
        const selected = catalog.owners.find((owner) => owner.kind === kind
            && (!lifecycle || owner.lifecycle === lifecycle)
            && (kind !== 'status' || owner.path.includes('/features/')));
        assert.ok(selected, kind);
        if (requested === 'played')
        {
            liveRuntime = await import(pathToFileURL(
                join(root, 'tools/score-studio/studio/studioCore.js'),
            ).href);
        }
        const previousRuntime = liveRuntime?.CurrentStudioRuntime();
        const result = await SaveTriggerReaction(root, {
            ownerKey: selected.key,
            index: lifecycle ? 0 : selected.rules.length,
            trigger: {
                on: lifecycle === 'played' ? 'cardPlayed'
                    : lifecycle ? 'endTurnInHand' : 'combatStart',
                ...(!lifecycle ? { once: true } : {}),
                do: [{ op: 'block', target: 'self', amount: 1 }],
            },
            source: 'any',
            visuals: [{ kind: 'starbolt', recipient: 'target' }],
            visualEvent: 'blockGained',
            baseHashes: {
                [selected.path]: TextHash(catalog.sources[selected.path]),
                [VISUAL_PATH]: TextHash(catalog.sources[VISUAL_PATH]),
            },
        });
        assert.equal(result.rebuilt.length, lifecycle ? 6 : 3);
        const reread = await ReadTriggerCatalog(root);
        const saved = reread.owners.find((owner) => owner.key === selected.key).rules.at(-1);
        const binding = reread.visuals.find((row) => row.reactionId === saved.reactionId);
        assert.ok(saved.reactionId);
        assert.ok(binding, kind);
        const generated = await import(pathToFileURL(
            join(root, 'src/content/generated/combatVisualBindings.js'),
        ).href + `?${requested}`);
        assert.ok(generated.combatVisualBindings.some((row) => row.reactionId === saved.reactionId));
        if (kind === 'relic')
        {
            const generatedEffects = await readFile(join(root,
                'src/content/generated/propertyRuleEffects.js'), 'utf8');
            assert.ok(generatedEffects.includes(saved.reactionId));
        }
        if (kind === 'status')
        {
            assert.ok(reread.bundle.statuses.some((status) =>
            {
                return status.id === selected.id
                    && status.hooks?.some((hook) => hook.reactionId === saved.reactionId);
            }));
        }
        if (kind === 'enemy')
        {
            const profiles = await readFile(join(root,
                'src/content/generated/gameProfiles.js'), 'utf8');
            assert.ok(profiles.includes(saved.reactionId));
            assert.ok(reread.bundle.enemies.some((enemy) => enemy.id === selected.id
                && enemy.phases?.some((phase) => phase.reactionId === saved.reactionId)));
        }
        if (lifecycle)
        {
            assert.ok(reread.bundle.cards.some((card) => card.id === selected.id
                && card.reactionIds?.[lifecycle] === saved.reactionId));
            const card = JSON.parse(await readFile(join(root, selected.path), 'utf8'))
                .find((row) => row.id === selected.id);
            assert.equal(card.reactionIds[lifecycle], saved.reactionId);
            liveRuntime.InstallStudioRuntime(reread.bundle, reread.profile);
            const current = liveRuntime.CurrentStudioRuntime();
            assert.notEqual(current.gameProfile.hash, previousRuntime.gameProfile.hash);
            assert.equal(current.cards.get(selected.id).reactionIds[lifecycle], saved.reactionId);
            assert.notEqual(previousRuntime.cards.get(selected.id).reactionIds?.[lifecycle],
                saved.reactionId);
        }
    }
});
