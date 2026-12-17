// The single fight played headless from the real Ash n Sword snapshot: the player and the enemy
// come from their sheets, the deck is the project's class deck, a card is played, the enemy acts
// with a deck move, and the fight runs out to a win or a loss that leads back to the title.
// Values are in tests/fixtures/single-fight-play.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cpSync,
    existsSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import {
    fileURLToPath,
    pathToFileURL,
} from 'node:url';
import fixture from './fixtures/single-fight-play.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';
import overlayRegistry from '../tools/score-studio/projects/overlay/overlay.json' with { type: 'json' };
import {
    WithModeSetting,
    WithStartMode,
} from '../engine/core/features/featureEdit.js';
import { WithFeatureSwitched } from '../engine/core/features/featureState.js';
import {
    REGISTRY,
    realGame,
} from './helpers/gameFeaturesFixture.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);

function snapshotPath()
{
    const candidates = [
        process.env[fixture.snapshotEnv],
        ...fixture.snapshotPaths.map((path) => join(ROOT, path)),
    ];

    return candidates.find((path) => path && existsSync(path));
}

function keptGame()
{
    const off = REGISTRY.features
        .filter((feature) => !feature.locked && !fixture.keepOn.includes(feature.id))
        .reduce((current, feature) =>
        {
            return WithFeatureSwitched(REGISTRY, current, feature.id, false);
        }, realGame());
    const started = WithStartMode(REGISTRY, off, fixture.startMode);

    return Object.entries(fixture.fight).reduce((current, [settingId, value]) =>
    {
        return WithModeSetting(REGISTRY, current, fixture.startMode, settingId, value);
    }, started);
}

// The browser sends only the snapshot fields the overlay registry names, so the test does too.
function browserPayload(payload)
{
    const fields = overlayRegistry.payload.value.flatMap((row) => row.fields);

    return Object.fromEntries(
        [...new Set(fields)]
            .filter((field) => payload[field] !== undefined)
            .map((field) => [field, payload[field]]),
    );
}

function copyTree(from, to)
{
    for (const folder of fixture.copyFolders)
    {
        if (existsSync(join(from, folder)))
        {
            cpSync(join(from, folder), join(to, folder), { recursive: true });
        }
    }
}

function builtTree(folders)
{
    const tempDir = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    copyTree(ROOT, tempDir);
    for (const subfolder of fixture.overlaySubfolders)
    {
        copyTree(join(folders.base, subfolder), tempDir);
    }

    return tempDir;
}

async function loadModules(tempDir)
{
    const entries = await Promise.all(Object.entries(fixture.modules).map(async ([name, path]) =>
    {
        return [name, await import(pathToFileURL(join(tempDir, path)).href)];
    }));

    return Object.fromEntries(entries);
}

function openFight(modules)
{
    const profile = modules.profile.resolveGameProfile(fixture.profileId);
    const authored = modules.profile.applyGameProfileToContent(modules.content.contentBundle, profile);
    const registries = modules.profile.bindGameProfileRegistries(
        modules.registries.createRegistries(authored),
        profile,
    );
    const prepared = modules.runBirth.CreatePreparedRun({
        seed: fixture.seed,
        registries,
        gameProfile: profile,
        profileMeta: { settings: {} },
        configSnapshot: {},
        combatExpansionVersion: fixture.combatExpansionVersion,
        classId: fixture.fight.character,
        settings: {},
    });
    const encounter = {
        id: fixture.startMode,
        pool: fixture.encounter.pool,
        [fixture.encounter.scalingKey]: false,
        enemies: [fixture.fight.enemy],
    };
    const combat = modules.runCombat.createRunCombat({
        registries,
        rng: prepared.rng,
        run: prepared.run,
        settings: {},
        enemyIds: encounter.enemies,
        encounter,
        hpMult: 1,
        enemyDamageMult: 1,
        enemyStatuses: [],
        playerStatuses: [],
    });

    return {
        registries,
        run: prepared.run,
        combat,
    };
}

function studioStats(modules, registries, record)
{
    const derived = modules.studioStats.ComputeCharacterDerivedStats(
        {
            ...record,
            classId: fixture.fight.character,
        },
        registries,
    );

    return Object.fromEntries(Object.entries(fixture.stats).map(([name, id]) =>
    {
        return [name, derived.byId[id].total];
    }));
}

function classDeckIds(payload, record)
{
    const deck = payload.customDecks.find((candidate) => candidate.id === record.deck.deckId);

    return deck.cardIds.flatMap((cardId) =>
    {
        return Array(deck.copies?.[cardId] ?? 1).fill(cardId);
    });
}

function checkStart(modules, payload, opened)
{
    const { registries, run, combat } = opened;
    const records = Object.fromEntries(payload.characterOverrides.map((record) =>
    {
        return [record.id, record];
    }));
    const player = studioStats(modules, registries, records[fixture.fight.character]);
    const enemy = studioStats(modules, registries, records[fixture.fight.enemy]);
    assert.equal(combat.player.maxHp, player.hp, fixture.messages.hp);
    assert.equal(combat.player.maxStamina, player.stamina, fixture.messages.stamina);
    assert.equal(combat.player.maxMana, player.mana, fixture.messages.mana);
    assert.equal(combat.piles.hand.length, player.openingHand, fixture.messages.hand);
    assert.equal(combat.enemies[0].maxHp, enemy.hp, fixture.messages.enemyHp);
    checkDeck(payload, records, opened);
    const loadout = records[fixture.fight.character].loadout;
    const studioRelics = [loadout[fixture.relicField], ...loadout.relics].filter(Boolean);
    assert.deepEqual([...run.relics].sort(), studioRelics.sort(), fixture.messages.relics);
    assert.equal(run.relics.length, 1, fixture.messages.relics);
    checkClassCard(modules, opened);
}

function classCardIdOf(registries)
{
    return registries.classes.get(fixture.fight.character)[fixture.classCardField];
}

function checkDeck(payload, records, opened)
{
    const { registries, run } = opened;
    const classCard = classCardIdOf(registries);
    const remaining = run.deck.map((card) => card.cardId);
    const expected = classDeckIds(payload, records[fixture.fight.character])
        .filter((cardId) => cardId !== classCard);
    for (const cardId of expected)
    {
        const at = remaining.indexOf(cardId);
        assert.ok(at >= 0, fixture.messages.deck);
        remaining.splice(at, 1);
    }
    assert.equal(remaining.length, fixture.grantedCardCount, fixture.messages.deck);
    assert.ok(classCard, fixture.messages.classCardAway);
    assert.ok(!remaining.includes(classCard), fixture.messages.classCardAway);
    const piles = Object.values(opened.combat.piles).flat();
    assert.ok(!piles.some((card) => card.cardId === classCard), fixture.messages.classCardAway);
}

function classCardPoint(card)
{
    const direct = card.effects.find((entry) => entry.op === fixture.classCardEffect);
    if (direct)
    {
        return direct;
    }
    return (card.triggers ?? [])
        .filter((trigger) => trigger.on === fixture.classCardPassiveEvent)
        .flatMap((trigger) => trigger.do)
        .find((entry) => entry.op === fixture.classCardModifier);
}

function checkClassCard(modules, opened)
{
    const { registries, run } = opened;
    const card = registries.cards.get(classCardIdOf(registries));
    const effect = classCardPoint(card);
    const held = modules.gear.gameProfileEffectiveAttributes(registries, run);
    const away = modules.gear.gameProfileEffectiveAttributes(
        registries,
        { ...run, [fixture.unequipField]: true },
    );
    assert.equal(held[effect.attribute] - away[effect.attribute], effect.amount, fixture.messages.classCardStat);
    assert.ok(effect.amount !== 0, fixture.messages.classCardGone);
}

function cardNamed(combat, registries, name)
{
    return combat.piles.hand.find((candidate) =>
    {
        return registries.cards.get(candidate.cardId)?.name === name;
    });
}

function playCardOn(send, combat, card)
{
    send({
        type: fixture.commands.play,
        cardInstanceId: card.instanceId,
        targetId: combat.enemies[0].id,
    });
}

function checkDeckMove(registries, events)
{
    const started = events.filter((event) => event.type === fixture.moveStartedEvent);
    assert.ok(started.length > 0, fixture.messages.deckMove);
    const row = registries.enemies.get(fixture.fight.enemy);
    assert.ok(row.moveSources[started[0].moveId]?.cardId, fixture.messages.deckMove);
}

function playOut(send, combat, registries)
{
    for (let turn = 0; turn < fixture.maxTurns && !combat.result; turn += 1)
    {
        const attack = cardNamed(combat, registries, fixture.playCardName);
        if (attack && combat.player.stamina > 0)
        {
            playCardOn(send, combat, attack);
        }
        if (!combat.result)
        {
            send({ type: fixture.commands.end });
        }
    }
}

function checkExit(modules, combat)
{
    assert.ok(combat.result, fixture.messages.ended);
    const game = modules.gameProfiles.gameProfileAuthors.default;
    const registry = modules.featureState.NormalizeRegistry(modules.features.gameFeatures);
    const plan = modules.singleFight.SingleFightPlan(registry, game);
    const scene = modules.singleFight.SingleFightExit(plan, combat.result);
    assert.equal(scene, game[registry.keys.entry], fixture.messages.title);
}

const snapshot = snapshotPath();

test(fixture.title, { skip: snapshot ? false : fixture.skip, timeout: fixture.timeoutMs }, async () =>
{
    globalThis.location ??= fixture.location;
    const payload = JSON.parse(readFileSync(snapshot, fixture.encoding)).snapshot;
    const folders = OverlayFolders(ROOT, fixture.projectId);
    let tempDir = null;
    try
    {
        await BuildProjectOverlay({
            root: ROOT,
            projectId: fixture.projectId,
            payload: {
                ...browserPayload(payload),
                gameContent: {
                    ...payload.gameContent,
                    [fixture.gameFile]: JSON.stringify(keptGame(), null, fixture.jsonIndent)
                        + fixture.trailer,
                },
            },
        });
        tempDir = builtTree(folders);
        const modules = await loadModules(tempDir);
        const opened = openFight(modules);
        const { combat, registries } = opened;
        const send = (command) => modules.combat.dispatch(combat, command);
        checkStart(modules, payload, opened);
        const hpBefore = combat.enemies[0].hp;
        playCardOn(send, combat, cardNamed(combat, registries, fixture.playCardName));
        assert.ok(combat.enemies[0].hp < hpBefore, fixture.messages.cardPlayed);
        checkDeckMove(registries, send({ type: fixture.commands.end }).events);
        playOut(send, combat, registries);
        checkExit(modules, combat);
    }
    finally
    {
        rmSync(folders.base, { recursive: true, force: true });
        rmSync(folders.next, { recursive: true, force: true });
        rmSync(folders.old, { recursive: true, force: true });
        if (tempDir)
        {
            rmSync(tempDir, { recursive: true, force: true });
        }
    }
});
