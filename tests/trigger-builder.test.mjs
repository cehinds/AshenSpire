import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { SaveTriggerReaction } from '../tools/trigger-builder-store.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import {
    ReactionAt,
    ReactionProblems,
    MoveReactionEffect,
    ReactionSelectionIndex,
    ReactionDropIndex,
} from '../tools/score-studio/studio/triggerBuilderModel.js';
import { CardReactionOwners } from '../tools/score-studio/studio/triggerCardOwners.js';

const fixture = JSON.parse(await readFile(
    new URL('./fixtures/trigger-builder.json', import.meta.url),
    'utf8',
));
const VISUAL_PATH = 'content/source/combatVisualBindings.json';

async function put(root, path, text)
{
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
}

async function setup(entry)
{
    const root = await mkdtemp(join(tmpdir(), 'trigger-builder-'));
    await put(root, entry.path, entry.source);
    await put(root, VISUAL_PATH, '[]\n');
    const readCatalog = async () =>
    {
        const sources = {
            [entry.path]: await readFile(join(root, entry.path), 'utf8'),
            [VISUAL_PATH]: await readFile(join(root, VISUAL_PATH), 'utf8'),
        };
        const owner = {
            ...entry,
            key: 'fixtureOwner',
            rules: ReactionAt(JSON.parse(sources[entry.path]), entry.pointer) || [],
        };
        return {
            bundle: fixture.bundle,
            sources,
            visuals: JSON.parse(sources[VISUAL_PATH]),
            owners: [owner],
            references: {},
        };
    };
    const draft = {
        ownerKey: 'fixtureOwner',
        index: 0,
        trigger: structuredClone(fixture.trigger),
        source: 'any',
        visuals: fixture.visuals,
        visualEvent: 'blockGained',
        baseHashes: {
            [entry.path]: TextHash(entry.source),
            [VISUAL_PATH]: TextHash('[]\n'),
        },
    };
    return { root, draft, options: { readCatalog, rebuild: async () => ['fixture compiler'] } };
}

test('canonical owner adapters save both lists and retain unrelated bytes and provenance', async () =>
{
    for (const entry of fixture.cases)
    {
        const { root, draft, options } = await setup(entry);
        await SaveTriggerReaction(root, draft, options);
        const saved = await readFile(join(root, entry.path), 'utf8');
        assert.ok(saved.includes(entry.untouched), entry.kind);
        const trigger = ReactionAt(JSON.parse(saved), entry.pointer)[0];
        assert.deepEqual(trigger.do, fixture.trigger.do);
        assert.ok(trigger.reactionId);
        const bindings = JSON.parse(await readFile(join(root, VISUAL_PATH), 'utf8'));
        assert.equal(bindings[0].reactionId, trigger.reactionId);
        assert.deepEqual(bindings[0].origin, { kind: entry.kind, id: entry.id });
        draft.baseHashes[entry.path] = TextHash(saved);
        draft.baseHashes[VISUAL_PATH] = TextHash(await readFile(join(root, VISUAL_PATH), 'utf8'));
        draft.trigger.do.reverse();
        await SaveTriggerReaction(root, draft, options);
        const again = JSON.parse(await readFile(join(root, entry.path), 'utf8'));
        assert.equal(ReactionAt(again, entry.pointer)[0].reactionId, trigger.reactionId);
        draft.baseHashes[entry.path] = TextHash(await readFile(join(root, entry.path), 'utf8'));
        draft.baseHashes[VISUAL_PATH] = TextHash(await readFile(join(root, VISUAL_PATH), 'utf8'));
        draft.remove = true;
        await SaveTriggerReaction(root, draft, options);
        const removed = JSON.parse(await readFile(join(root, entry.path), 'utf8'));
        assert.equal(ReactionAt(removed, entry.pointer), undefined);
        assert.deepEqual(JSON.parse(await readFile(join(root, VISUAL_PATH), 'utf8')), []);
    }
});

test('owner transaction refuses conflicting visual file before gameplay changes', async () =>
{
    const entry = fixture.cases[0];
    const { root, draft, options } = await setup(entry);
    draft.baseHashes[VISUAL_PATH] = 'stale';
    await assert.rejects(SaveTriggerReaction(root, draft, options), { stale: true });
    assert.equal(await readFile(join(root, entry.path), 'utf8'), entry.source);
});

test('known self feedback requires a finite gate and effect movement preserves payloads', () =>
{
    const trigger = { on: 'blockGained', do: [{ op: 'block', target: 'self', amount: 1 }] };
    assert.ok(ReactionProblems({ kind: 'relic' }, trigger, 'any', {}).length);
    assert.deepEqual(ReactionProblems({ kind: 'relic' }, { ...trigger, once: true }, 'any', {}), []);
    const effects = [{ op: 'block', note: 'keep' }, { op: 'heal', amount: 2 }];
    assert.deepEqual(MoveReactionEffect(effects, 0, 1), [effects[1], effects[0]]);
    assert.deepEqual(effects[0], { op: 'block', note: 'keep' });
});

test('reload retains stable reaction selection across reorder and never selects its replacement', () =>
{
    const owner = { kind: 'status', rules: [
        { reactionId: 'second' }, { reactionId: 'first' },
    ] };
    assert.equal(ReactionSelectionIndex(owner, 0, 'first'), 1);
    assert.equal(ReactionSelectionIndex(owner, 1, 'deleted'), owner.rules.length);
    assert.equal(ReactionSelectionIndex(owner, 0), 0);
});

test('effect drag accepts only the active row in the same rendered list', () =>
{
    const scope = { listId: 4, kind: 'gameplay', activeIndex: 1, length: 3 };
    const payload = { listId: 4, kind: 'gameplay', index: 1 };
    assert.equal(ReactionDropIndex(JSON.stringify(payload), scope), 1);
    for (const text of [
        '', '1', '{}', 'null', 'not-json',
        JSON.stringify({ ...payload, listId: 5 }),
        JSON.stringify({ ...payload, kind: 'visual' }),
        JSON.stringify({ ...payload, index: 0 }),
        JSON.stringify({ ...payload, index: 3 }),
        JSON.stringify({ ...payload, index: 0.5 }),
    ])
    {
        assert.equal(ReactionDropIndex(text, scope), null, text);
    }
    assert.equal(ReactionDropIndex(JSON.stringify(payload), { ...scope, activeIndex: null }), null);
});

test('card lifecycle save uses direct effects and preserves the other lifecycle and unknown data', async () =>
{
    const root = await mkdtemp(join(tmpdir(), 'trigger-card-'));
    const path = 'games/ashenspire/packs/core/cards.json';
    const cards = [{
        id: 'fixtureCard',
        name: 'Fixture',
        extra: { untouched: true },
        effects: [{ op: 'block', target: 'self', amount: 1 }],
        onTurnEndInHand: [{ op: 'heal', target: 'self', amount: 1 }],
        reactionIds: { endTurnInHand: 'existing-held' },
    }];
    await put(root, path, JSON.stringify(cards, null, 2));
    await put(root, VISUAL_PATH, '[]\n');
    const readCatalog = async () =>
    {
        const sources = {
            [path]: await readFile(join(root, path), 'utf8'),
            [VISUAL_PATH]: await readFile(join(root, VISUAL_PATH), 'utf8'),
        };
        const current = JSON.parse(sources[path]);
        return {
            owners: CardReactionOwners(current),
            sources,
            bundle: { cards: current },
            visuals: JSON.parse(sources[VISUAL_PATH]),
            references: {},
        };
    };
    const catalog = await readCatalog();
    await SaveTriggerReaction(root, {
        ownerKey: catalog.owners[0].key,
        index: 0,
        source: 'any',
        trigger: { on: 'cardPlayed', do: fixture.trigger.do },
        visuals: fixture.visuals,
        visualEvent: 'blockGained',
        baseHashes: {
            [path]: TextHash(catalog.sources[path]),
            [VISUAL_PATH]: TextHash(catalog.sources[VISUAL_PATH]),
        },
    }, { readCatalog, rebuild: async () => ['fixture card compiler'] });
    const changed = JSON.parse(await readFile(join(root, path), 'utf8'))[0];
    assert.deepEqual(changed.effects, fixture.trigger.do);
    assert.deepEqual(changed.onTurnEndInHand, cards[0].onTurnEndInHand);
    assert.equal(changed.reactionIds.endTurnInHand, 'existing-held');
    assert.ok(changed.reactionIds.played);
    assert.deepEqual(changed.extra, cards[0].extra);
    assert.equal(changed.hooks, undefined);
});
