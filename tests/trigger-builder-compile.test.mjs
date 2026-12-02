import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { ReadTriggerCatalog, SaveTriggerReaction } from '../tools/trigger-builder-store.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';

const REPOSITORY = fileURLToPath(new URL('..', import.meta.url));
const COPY_PATHS = ['package.json', 'art-manifest.json', 'content', 'engine', 'games', 'src', 'tools'];
const VISUAL_PATH = 'content/source/combatVisualBindings.json';

test('real owner compilers roundtrip relic, feature status and enemy reactions in isolation', async () =>
{
    const root = await mkdtemp(join(tmpdir(), 'trigger-compile-'));
    await Promise.all(COPY_PATHS.map((path) => cp(join(REPOSITORY, path), join(root, path), {
        recursive: true,
    })));
    for (const kind of ['relic', 'status', 'enemy'])
    {
        const catalog = await ReadTriggerCatalog(root);
        const selected = catalog.owners.find((owner) => owner.kind === kind
            && (kind !== 'status' || owner.path.includes('/features/')));
        assert.ok(selected, kind);
        const result = await SaveTriggerReaction(root, {
            ownerKey: selected.key,
            index: selected.rules.length,
            trigger: {
                on: 'combatStart',
                once: true,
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
        assert.equal(result.rebuilt.length, 3);
        const reread = await ReadTriggerCatalog(root);
        const saved = reread.owners.find((owner) => owner.key === selected.key).rules.at(-1);
        const binding = reread.visuals.find((row) => row.reactionId === saved.reactionId);
        assert.ok(saved.reactionId);
        assert.ok(binding, kind);
        const generated = await import(pathToFileURL(
            join(root, 'src/content/generated/combatVisualBindings.js'),
        ).href + `?${kind}`);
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
        }
    }
});
