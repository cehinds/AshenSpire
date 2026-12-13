// The single fight played headless from the real Ash n Sword snapshot under the project's own
// features: Strike and Smash hit Mirror Knight for their card number plus only the sources the
// project's rules and gear give. Values are in tests/fixtures/project-strike-damage.json.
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
import strike from './fixtures/project-strike-damage.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';
import {
    WithModeSetting,
    WithStartMode,
} from '../engine/core/features/featureEdit.js';
import { REGISTRY } from './helpers/gameFeaturesFixture.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);

function snapshotPath()
{
    const candidates = [
        process.env[fixture.snapshotEnv],
        ...fixture.snapshotPaths.map((path) => join(ROOT, path)),
    ];

    return candidates.find((path) => path && existsSync(path));
}

function projectGame(payload)
{
    const authored = JSON.parse(payload.gameContent[fixture.gameFile]);
    const started = WithStartMode(REGISTRY, authored, fixture.startMode);

    return Object.entries(fixture.fight).reduce((current, [settingId, value]) =>
    {
        return WithModeSetting(REGISTRY, current, fixture.startMode, settingId, value);
    }, started);
}

function gameText(payload)
{
    const text = JSON.stringify(projectGame(payload), null, fixture.jsonIndent);

    return text + fixture.trailer;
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
    const modulePaths = {
        ...fixture.modules,
        ...strike.modules,
    };
    const entries = await Promise.all(Object.entries(modulePaths).map(async ([name, path]) =>
    {
        return [name, await import(pathToFileURL(join(tempDir, path)).href)];
    }));

    return Object.fromEntries(entries);
}

function openFight(modules)
{
    const profile = modules.profile.resolveGameProfile(strike.profileId);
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
    const deck = payload.customDecks.find((candidate) => candidate.assignedClassId === record.classId);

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

function handCard(combat, registries, name)
{
    const inHand = cardNamed(combat, registries, name);
    if (inHand)
    {
        return inHand;
    }
    for (const pile of Object.values(combat.piles))
    {
        const at = pile.findIndex((card) => registries.cards.get(card.cardId)?.name === name);
        if (at >= 0)
        {
            const [moved] = pile.splice(at, 1);
            combat.piles.hand.push(moved);

            return moved;
        }
    }

    return null;
}

function playNamed(modules, opened, name)
{
    const { combat, registries } = opened;
    const card = handCard(combat, registries, name);
    const before = combat.enemies[0].hp;
    const result = modules.combat.dispatch(combat, {
        type: fixture.commands.play,
        cardInstanceId: card.instanceId,
        targetId: combat.enemies[0].id,
    });
    const hit = result.events
        .find((event) => event.damageReceipt)
        .damageReceipt.hits[0];

    return {
        hit,
        lost: before - combat.enemies[0].hp,
    };
}

function sourceIds(hit)
{
    return hit.sources.map((source) => source.id);
}

function sourceAmount(hit, id)
{
    return hit.sources.find((source) => source.id === id)?.amount;
}

const snapshot = snapshotPath();
const fightOptions = {
    skip: snapshot ? false : fixture.skip,
    timeout: fixture.timeoutMs,
};

// Each case starts from a fresh parse. Reset only the inputs this experiment controls.
function experimentPayload()
{
    const { snapshot: payload } = JSON.parse(readFileSync(snapshot, fixture.encoding));
    const { baseline, enemyRelic } = strike;
    const rules = JSON.parse(payload.gameContent[baseline.file]);
    rules.combatScaling.damage = baseline.damage;
    rules.rules.stamina = baseline.stamina;
    payload.gameContent[baseline.file] = JSON.stringify(rules);

    const enemy = payload.characterOverrides.find(record => record.id === enemyRelic.enemy);
    const relics = enemy.loadout.relics ?? [];
    enemy.loadout.relics = relics.filter(id => id !== enemyRelic.relic);

    return payload;
}

async function withOpenedFight(run, tweak = (payload) => payload)
{
    globalThis.location ??= fixture.location;
    const payload = tweak(experimentPayload());
    const folders = OverlayFolders(ROOT, strike.projectId);
    let tempDir = null;
    try
    {
        await BuildProjectOverlay({
            root: ROOT,
            projectId: strike.projectId,
            payload: {
                ...payload,
                gameContent: {
                    ...payload.gameContent,
                    [fixture.gameFile]: gameText(payload),
                },
            },
        });
        tempDir = builtTree(folders);
        const modules = await loadModules(tempDir);
        await run(modules, openFight(modules), payload);
    }
    finally
    {
        if (tempDir)
        {
            rmSync(tempDir, { recursive: true, force: true });
        }
    }
}

test(strike.titles.strikeHit, fightOptions, async () =>
{
    await withOpenedFight((modules, opened) =>
    {
        const played = playNamed(modules, opened, strike.strikeCase.card);

        assert.equal(played.lost, strike.strikeCase.damage, strike.messages.strikeTotal);
        assert.deepEqual(
            sourceIds(played.hit),
            strike.strikeCase.sources,
            strike.messages.strikeSources,
        );
        assert.equal(played.hit.blocked, 0, strike.messages.strikeBlock);
    });
});

test(strike.titles.smashHit, fightOptions, async () =>
{
    await withOpenedFight((modules, opened) =>
    {
        const played = playNamed(modules, opened, strike.smashCase.card);
        const expected = strike.smashCase.base + strike.smashCase.swordBonus;

        assert.equal(played.lost, expected, strike.messages.smashTotal);
        assert.deepEqual(sourceIds(played.hit), strike.smashCase.sources, strike.messages.smashSources);
    });
});

test(strike.titles.might, fightOptions, async () =>
{
    await withOpenedFight((modules, opened) =>
    {
        const { combat } = opened;
        const base = { [strike.might.attribute]: 0 };
        const held = modules.entityModifiers.EffectiveEntityAttributes(combat, combat.player, base);

        assert.equal(held[strike.might.attribute], strike.might.amount, strike.messages.might);
    });
});

function planSmash(modules, opened)
{
    const { combat } = opened;
    const spec = strike.enemySmash;
    for (let turn = 0; turn < spec.maxTurns; turn += 1)
    {
        const enemy = combat.enemies[0];
        if (enemy.intent?.moveId === spec.moveId)
        {
            return enemy;
        }
        modules.combat.dispatch(combat, { type: spec.endTurn });
        combat.player.hp = combat.player.maxHp;
    }

    return null;
}

test(strike.titles.enemySmash, fightOptions, async () =>
{
    await withOpenedFight((modules, opened) =>
    {
        const { combat } = opened;
        const enemy = planSmash(modules, opened);
        assert.ok(enemy, strike.messages.enemyNever);
        const expected = strike.smashCase.base + strike.smashCase.swordBonus;
        const shown = modules.intentModel.projectCombatIntent(combat, enemy.id);
        assert.equal(shown.projectedDamage.max, expected, strike.messages.enemyIntent);

        const result = modules.combat.dispatch(combat, { type: strike.enemySmash.endTurn });
        const hit = result.events.find((event) => event.damageReceipt).damageReceipt.hits[0];
        assert.deepEqual(sourceIds(hit), strike.enemySmash.expectedSources, strike.messages.enemyHit);
        assert.equal(sourceAmount(hit, strike.smashCase.sources[0]), strike.smashCase.base, strike.messages.enemyHit);
        assert.equal(
            sourceAmount(hit, strike.enemySmash.passiveSource),
            strike.smashCase.swordBonus,
            strike.messages.enemyHit,
        );
    });
});

function withEnemyRelic(payload)
{
    const spec = strike.enemyRelic;
    const records = payload.characterOverrides.map((record) =>
    {
        if (record.id !== spec.enemy)
        {
            return record;
        }
        const relics = [...record.loadout.relics, spec.relic];
        return { ...record, loadout: { ...record.loadout, relics } };
    });
    const relics = JSON.parse(payload.gameContent[spec.file]).map((relic) =>
    {
        return relic.id === spec.relic
            ? { ...relic, eventTriggers: spec.triggers }
            : relic;
    });

    return {
        ...payload,
        characterOverrides: records,
        gameContent: {
            ...payload.gameContent,
            [spec.file]: JSON.stringify(relics),
        },
    };
}

function enemyRelicReadings(modules, opened)
{
    const { combat } = opened;
    const enemy = combat.enemies[0];
    const base = { [strike.enemyRelic.attribute]: 0 };
    const held = modules.entityModifiers.EffectiveEntityAttributes(combat, enemy, base);

    return {
        stamina: enemy.maxStamina,
        attribute: held[strike.enemyRelic.attribute],
    };
}

test(strike.titles.enemyRelic, fightOptions, async () =>
{
    let bare = null;
    await withOpenedFight((modules, opened) =>
    {
        bare = enemyRelicReadings(modules, opened);
    });
    await withOpenedFight((modules, opened) =>
    {
        const held = enemyRelicReadings(modules, opened);

        assert.equal(held.stamina - bare.stamina, strike.enemyRelic.staminaChange, strike.messages.enemyRelic);
        assert.equal(
            held.attribute - bare.attribute,
            strike.enemyRelic.attributeChange,
            strike.messages.enemyRelic,
        );
    }, withEnemyRelic);
});

function withRows(payload, file, change)
{
    return {
        ...payload,
        gameContent: {
            ...payload.gameContent,
            [file]: JSON.stringify(JSON.parse(payload.gameContent[file]).map(change)),
        },
    };
}

function withEffectivePools(payload)
{
    const spec = strike.effectivePools;
    const withWeapon = withRows(payload, spec.weapon.file, (row) =>
    {
        return row.id === spec.weapon.id
            ? { ...row, triggers: [...row.triggers, ...spec.weapon.triggers] }
            : row;
    });
    const withRelic = withRows(withWeapon, spec.relic.file, (row) =>
    {
        return row.id === spec.relic.id
            ? { ...row, eventTriggers: spec.relic.triggers }
            : row;
    });

    return withRelic;
}

test(strike.titles.effectivePools, fightOptions, async () =>
{
    await withOpenedFight((modules, opened, payload) =>
    {
        const { combat, registries } = opened;
        const records = Object.fromEntries(payload.characterOverrides.map((record) =>
        {
            return [record.id, record];
        }));
        const fighters = [
            [combat.player, records[fixture.fight.character]],
            [combat.enemies[0], records[fixture.fight.enemy]],
        ];
        for (const [fighter, record] of fighters)
        {
            assert.equal(fighter.maxStamina, strike.effectivePools.expectedStamina, strike.messages.effectivePools);
            assert.equal(
                studioStats(modules, registries, record).stamina,
                fighter.maxStamina,
                strike.messages.effectiveParity,
            );
        }
    }, withEffectivePools);
});
