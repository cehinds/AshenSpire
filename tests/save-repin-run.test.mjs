// An old run moves onto today's game profile when it loads, unless it holds a saved fight,
// was made on an imported or retired profile, or comes from a newer build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gameDigest } from '../engine/kernel/gameConfig.js';
import { contentBundle } from '../src/content/index.js';
import { serializeCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { buildGameProfileActMap } from '../src/engine/actmap.js';
import { createRng } from '../src/engine/rng.js';
import { blacksmithVisitStock } from '../src/engine/shopKinds.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { createMemoryStorage, createSaveManager, runKey } from '../src/engine/save.js';
import { LoadSavedRunContext } from '../src/engine/savedRunContext.js';
import { CreateSaveTransfer } from '../src/engine/saveTransfer.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    projectGameCard,
    resolveGameProfile,
    validateGameProfileSnapshot,
} from '../src/model/gameProfile.js';
import { createRegistries } from '../src/model/registries.js';
import { beginGameProfileRest } from '../src/model/gameProfileRest.js';
import { gameProfileRewardOffers, gameProfileShopStock } from '../src/model/gameProfileRewards.js';
import { seatAtTier } from '../src/model/seats.js';
import { createRunState, RUN_SCHEMA_VERSION } from '../src/model/state.js';

const SLOT = 1;
const SEED = 611;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const STRIKE_ID = 'core.strike';
const OLD_STRIKE_STEP = 3;
const OLD_RIGHT_HAND = 'straightSword';
const DROPPED_CARD_ID = 'core.oldStrike';
const REST_NODE_TYPE = 'shrine';
const SHOP_NODE_TYPE = 'merchant';
const FIGHT_NODE_TYPE = 'monster';
const COMBAT_OFFER_ID = 'combat:repin';
const CLASS_TRACK = `class:${CLASS_ID}`;
const OLD_FEAT_LEVEL = 2;
// A class milestone earned under an older cadence that also granted a feat at level 2.
const OLD_CADENCE_MILESTONE = {
    classId: CLASS_ID,
    level: OLD_FEAT_LEVEL,
    veteran: true,
    skillXpPaid: false,
    grants: {
        cards: {
            id: `${CLASS_TRACK}:${OLD_FEAT_LEVEL}:cards`,
            state: 'pending',
        },
        feat: {
            id: `${CLASS_TRACK}:${OLD_FEAT_LEVEL}:feat`,
            state: 'pending',
        },
    },
};
const RELOADS = [
    'second load',
    'third load',
];
const FIGHT_NODE = {
    nodeId: 'n1_4',
    encounterId: 'patrol',
};
const RUN_RULE_FIELDS = [
    'rangePolicy',
    'reactionRulesVersion',
    'reactionRules',
    'combatExpansionRules',
    'derivedStatRuleSnapshot',
    'equipmentProfileRuleSnapshot',
];
// Rule copies an older build gave the run; a re-pin replaces each with today's.
const OLD_RULE_VALUES = [
    {
        path: ['rangePolicy', 'advanceSpPerBand'],
        value: 2,
    },
    {
        path: ['reactionRules', 'counterstrike', 'pct'],
        value: 0.4,
    },
    {
        path: ['combatExpansionRules', 'matchups', 'counter', 'incomingMultiplier'],
        value: 0.6,
    },
];
const CUSTOM_DAMAGE_MULTIPLIER = 1.5;
const CUSTOM_AUTHOR = {
    formatVersion: 1,
    core: 'ashen.core@2.0.0',
    modules: {
        effects: {
            physicalDamageMultiplier: CUSTOM_DAMAGE_MULTIPLIER,
        },
    },
};
const GONE_MODULE_AUTHOR = {
    formatVersion: 1,
    core: 'ashen.core@2.0.0',
    modules: {
        goneModule: {
            mode: 'configured',
        },
    },
};
const current = resolveGameProfile('default');

function registriesFor(profile)
{
    const authored = applyGameProfileToContent(contentBundle, profile);
    return bindGameProfileRegistries(createRegistries(authored), profile);
}

function redigested(profile)
{
    delete profile.hash;
    profile.hash = gameDigest(profile);
    return profile;
}

function strikeDamage(subject)
{
    return projectGameCard(subject, STRIKE_ID).effects[0].amount;
}

// The profile an older build resolved: today's, with a harder Strike and any other edit.
function oldCatalogProfile(edit = () => {}, base = current)
{
    const profile = structuredClone(base);
    const strike = profile.content.cards.find((card) => card.id === STRIKE_ID);
    strike.effects[0].amount += OLD_STRIKE_STEP;
    edit(profile);
    return validateGameProfileSnapshot(redigested(profile));
}

function withOldRightHand(profile)
{
    profile.content.classes.find((row) => row.id === CLASS_ID).loadout.rightHand = OLD_RIGHT_HAND;
}

function withDroppedCard(profile)
{
    const strike = profile.content.cards.find((card) => card.id === STRIKE_ID);
    profile.content.cards.push({
        ...structuredClone(strike),
        id: DROPPED_CARD_ID,
    });
}

function setPath(holder, path, value)
{
    const parent = path.slice(0, -1).reduce((node, key) => node[key], holder);
    parent[path[path.length - 1]] = value;
}

function savedSlot(profile, { withFight = false, oldRules = false, editRun = () => {} } = {})
{
    const storage = createMemoryStorage();
    const manager = createSaveManager(storage);
    const registries = registriesFor(profile);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
    });
    editRun(run);
    if (oldRules)
    {
        for (const { path, value } of OLD_RULE_VALUES)
        {
            setPath(run, path, value);
        }
    }
    if (withFight)
    {
        const combat = createRunCombat({
            registries,
            run,
            rng: createRng(SEED),
            enemyIds: [ENEMY_ID],
        });
        run.combatEntered = {
            ...FIGHT_NODE,
            snapshot: serializeCombatSnapshot(combat),
        };
    }
    manager.saveRun(run, createRng(SEED), SLOT);
    return {
        storage,
        manager,
    };
}

function nextFight(context)
{
    return createRunCombat({
        registries: context.registries,
        run: context.run,
        rng: createRng(SEED),
        enemyIds: [ENEMY_ID],
    });
}

function assertRepinned(context, manager, oldProfile, today = current)
{
    assert.ok(context.run, context.reason);
    assert.equal(context.gameProfile.hash, today.hash);
    assert.equal(context.run.gameProfile.hash, today.hash);
    const entries = manager.runStatus().ledger?.entries ?? [];
    const repin = entries.find((entry) => entry.field === 'gameProfile');
    assert.equal(repin?.was, oldProfile.hash);
    assert.equal(repin?.now, today.hash);
}

function assertKeptOwnPin(storage, manager, profile)
{
    const bytes = storage.getItem(runKey(SLOT));
    const context = LoadSavedRunContext(manager, SLOT);
    assert.ok(context.run, context.reason);
    assert.equal(context.gameProfile.hash, profile.hash);
    assert.equal(context.run.gameProfile.hash, profile.hash);
    assert.equal(storage.getItem(runKey(SLOT)), bytes);
    return context;
}

test('a fight-free run on an older catalog profile loads on today\'s rules', () =>
{
    const oldProfile = oldCatalogProfile();
    assert.notEqual(strikeDamage(oldProfile), strikeDamage(current));
    const { storage, manager } = savedSlot(oldProfile, { oldRules: true });
    const saved = JSON.parse(storage.getItem(runKey(SLOT)));
    const context = LoadSavedRunContext(manager, SLOT);
    assertRepinned(context, manager, oldProfile);
    const fresh = createRunState({
        registries: registriesFor(current),
        classId: CLASS_ID,
        seed: SEED,
        profileMeta: manager.loadMeta(),
    });
    for (const field of RUN_RULE_FIELDS)
    {
        assert.deepEqual(context.run[field], fresh[field], field);
    }
    for (const { path } of OLD_RULE_VALUES)
    {
        const freshValue = path.reduce((node, key) => node[key], fresh);
        assert.notEqual(path.reduce((node, key) => node[key], saved), freshValue, path.join('.'));
    }
    assert.equal(context.run.hp, saved.hp);
    assert.deepEqual(context.run.deck, saved.deck);
    const combat = nextFight(context);
    assert.equal(combat.gameProfile.hash, current.hash);
    assert.equal(strikeDamage(combat), strikeDamage(current));
});

test('a run with a saved fight finishes it on its own rules and re-pins on the next load', () =>
{
    const oldProfile = oldCatalogProfile();
    const { storage, manager } = savedSlot(oldProfile, { withFight: true });
    const context = assertKeptOwnPin(storage, manager, oldProfile);
    const fight = restoreCombatSnapshot({
        registries: context.registries,
        snapshot: context.run.combatEntered.snapshot,
        rng: createRng(context.run.seed, context.run.streamCounters),
        expectedGameProfile: context.gameProfile,
    });
    assert.equal(strikeDamage(fight), strikeDamage(oldProfile));

    context.run.combatEntered = null;
    manager.saveRun(context.run, fight.rng, SLOT);
    const afterFight = LoadSavedRunContext(manager, SLOT);
    assertRepinned(afterFight, manager, oldProfile);
    assert.equal(strikeDamage(nextFight(afterFight)), strikeDamage(current));
});

test("a custom-author run re-pins to today's values and keeps its own override", () =>
{
    const today = resolveGameProfile(CUSTOM_AUTHOR);
    const oldProfile = oldCatalogProfile(() => {}, today);
    const { manager } = savedSlot(oldProfile);
    const context = LoadSavedRunContext(manager, SLOT);
    assertRepinned(context, manager, oldProfile, today);
    const effects = context.run.gameProfile.modules.effects;
    assert.equal(effects.physicalDamageMultiplier, CUSTOM_DAMAGE_MULTIPLIER);
    assert.equal(strikeDamage(nextFight(context)), strikeDamage(current));
});

test('a run whose author no longer resolves keeps its own pin', () =>
{
    const stranded = oldCatalogProfile((profile) =>
    {
        profile.author = structuredClone(GONE_MODULE_AUTHOR);
    });
    assert.throws(() => resolveGameProfile(GONE_MODULE_AUTHOR), /unknown module/);
    const { storage, manager } = savedSlot(stranded);
    assertKeptOwnPin(storage, manager, stranded);
});

test('a retired profile is still refused with its bytes kept', () =>
{
    const retired = structuredClone(current);
    retired.foundation.mode = 'legacy';
    redigested(retired);
    const { storage, manager } = savedSlot(current);
    const save = JSON.parse(storage.getItem(runKey(SLOT)));
    delete save.gameProfileRef;
    save.gameProfile = retired;
    const bytes = JSON.stringify(save);
    storage.setItem(runKey(SLOT), bytes);
    const context = LoadSavedRunContext(manager, SLOT);
    assert.equal(context.run, null);
    assert.match(String(context.retiredReason), /legacy-foundation/);
    assert.equal(storage.getItem(runKey(SLOT)), bytes);
});

test('a newer-schema save on an old catalog profile is refused and kept, not re-pinned', () =>
{
    const { storage, manager } = savedSlot(oldCatalogProfile());
    const save = JSON.parse(storage.getItem(runKey(SLOT)));
    save.schemaVersion = RUN_SCHEMA_VERSION + 1;
    const bytes = JSON.stringify(save);
    storage.setItem(runKey(SLOT), bytes);
    const context = LoadSavedRunContext(manager, SLOT);
    assert.equal(context.run, null);
    assert.equal(manager.runStatus().state, 'newer');
    assert.equal(storage.getItem(runKey(SLOT)), bytes);
});

test('a saved profile whose digest no longer matches is refused as before', () =>
{
    const { storage, manager } = savedSlot(oldCatalogProfile());
    const save = JSON.parse(storage.getItem(runKey(SLOT)));
    save.gameProfile.modules.cards.handBase += 1;
    const bytes = JSON.stringify(save);
    storage.setItem(runKey(SLOT), bytes);
    assert.throws(() => LoadSavedRunContext(manager, SLOT), /digest mismatch/);
    assert.equal(storage.getItem(runKey(SLOT)), bytes);
});

test('a re-pinned run keeps the kit it was born with when the class loadout moved', () =>
{
    const oldProfile = oldCatalogProfile(withOldRightHand);
    const { manager } = savedSlot(oldProfile);
    const context = LoadSavedRunContext(manager, SLOT);
    assertRepinned(context, manager, oldProfile);
    assert.equal(context.run.startingKitSnapshot.rightHand, OLD_RIGHT_HAND);
    assert.equal(context.run.startingKitProfileHash, oldProfile.hash);
    let reloaded = context;
    for (const load of RELOADS)
    {
        manager.saveRun(reloaded.run, createRng(SEED), SLOT);
        reloaded = LoadSavedRunContext(manager, SLOT);
        assert.ok(reloaded.run, `${load}: ${reloaded.reason}`);
        assert.equal(reloaded.run.startingKitSnapshot.rightHand, OLD_RIGHT_HAND);
    }
    assert.equal(nextFight(reloaded).gameProfile.hash, current.hash);
});

function droppedCardSlot()
{
    const oldProfile = oldCatalogProfile(withDroppedCard);
    const slot = savedSlot(oldProfile, {
        editRun: (run) =>
        {
            run.deck.push({
                ...structuredClone(run.deck[0]),
                instanceId: `${run.deck[0].instanceId}-dropped`,
                cardId: DROPPED_CARD_ID,
            });
        },
    });
    return {
        ...slot,
        oldProfile,
    };
}

test('a re-pin that cannot load keeps the run on its own pin, nothing archived', () =>
{
    const { storage, manager, oldProfile } = droppedCardSlot();
    const context = assertKeptOwnPin(storage, manager, oldProfile);
    assert.match(String(context.repinRefused), /dangling id/);
    assert.equal(manager.listArchives().length, 0);
    assert.ok(context.run.deck.some((card) => card.cardId === DROPPED_CARD_ID));
});

test('a save import with a run the re-pin cannot load is accepted on its own pin', () =>
{
    const { storage } = droppedCardSlot();
    const backup = CreateSaveTransfer(storage).CreateBackup();
    const target = createMemoryStorage();
    assert.deepEqual(CreateSaveTransfer(target).Restore(backup), { ok: true });
    const context = LoadSavedRunContext(createSaveManager(target), SLOT);
    assert.ok(context.run, context.reason);
    assert.match(String(context.repinRefused), /dangling id/);
});

function nodeOfType(mapGraph, type)
{
    return Object.values(mapGraph.nodes).find((node) => node.type === type);
}

// A run part-way up the map: standing at a rest site, with a reward offer, trader stock and a
// blacksmith shelf rolled on the profile it was saved on.
function midClimbRun(run, registries)
{
    const rng = createRng(SEED);
    const seat = seatAtTier(run.seatOrder, run.actNumber);
    run.mapGraph = buildGameProfileActMap(registries, rng, seat, run.actNumber);
    const rest = nodeOfType(run.mapGraph, REST_NODE_TYPE);
    run.mapNodeId = rest.id;
    run.path = [rest.id];
    run.floor = rest.floor;
    beginGameProfileRest(run);
    gameProfileRewardOffers(registries, run, rng, { offerId: COMBAT_OFFER_ID });
    const shop = nodeOfType(run.mapGraph, SHOP_NODE_TYPE);
    gameProfileShopStock(registries, run, rng, { shopId: shop.id });
    run.shopStock = blacksmithVisitStock(registries, rng, run);
}

test('a re-pinned run part-way up the map saves, reloads and plays its next node', () =>
{
    const oldProfile = oldCatalogProfile();
    const { manager } = savedSlot(oldProfile, {
        editRun: (run) => midClimbRun(run, registriesFor(oldProfile)),
    });
    let context = LoadSavedRunContext(manager, SLOT);
    assertRepinned(context, manager, oldProfile);
    assert.equal(context.repinRefused, undefined);
    for (const load of RELOADS)
    {
        manager.saveRun(context.run, createRng(SEED), SLOT);
        context = LoadSavedRunContext(manager, SLOT);
        assert.ok(context.run, `${load}: ${context.reason}`);
        assert.ok(context.run.gameProfileRewardOffers[COMBAT_OFFER_ID], load);
        assert.ok(context.run.gameProfileRestVisitId, load);
    }
    const fight = nodeOfType(context.run.mapGraph, FIGHT_NODE_TYPE);
    context.run.mapNodeId = fight.id;
    context.run.path.push(fight.id);
    context.run.floor = fight.floor;
    context.run.shopStock = null;
    const combat = nextFight(context);
    assert.equal(combat.gameProfile.hash, current.hash);
    manager.saveRun(context.run, combat.rng, SLOT);
    const afterTravel = LoadSavedRunContext(manager, SLOT);
    assert.ok(afterTravel.run, afterTravel.reason);
    assert.equal(afterTravel.run.mapNodeId, fight.id);
});

function withOldCadenceMilestone(run)
{
    const cadence = run.progressionRuleSnapshot.cadence;
    const featLevels = new Set([...cadence.feat, OLD_FEAT_LEVEL]);
    cadence.feat = [...featLevels].sort((left, right) => left - right);
    run.skills[CLASS_TRACK] = {
        xp: 0,
        level: OLD_FEAT_LEVEL,
        pendingDrafts: 0,
    };
    const milestoneId = `${CLASS_TRACK}:${OLD_FEAT_LEVEL}`;
    run.classMilestones[milestoneId] = structuredClone(OLD_CADENCE_MILESTONE);
}

test('a re-pinned run keeps the milestones it earned under an older cadence across reloads', () =>
{
    const oldProfile = oldCatalogProfile();
    const { manager } = savedSlot(oldProfile, { editRun: withOldCadenceMilestone });
    let context = LoadSavedRunContext(manager, SLOT);
    assertRepinned(context, manager, oldProfile);
    assert.equal(context.repinRefused, undefined);
    for (const load of RELOADS)
    {
        manager.saveRun(context.run, createRng(SEED), SLOT);
        context = LoadSavedRunContext(manager, SLOT);
        assert.ok(context.run, `${load}: ${context.reason}`);
        assert.equal(context.run.gameProfile.hash, current.hash, load);
        assert.ok(context.run.classMilestones[`${CLASS_TRACK}:${OLD_FEAT_LEVEL}`], load);
    }
    assert.equal(nextFight(context).gameProfile.hash, current.hash);
});

test("a re-pin is refused when an unclaimed offer names a card today's profile dropped", () =>
{
    const oldProfile = oldCatalogProfile(withDroppedCard);
    const { storage, manager } = savedSlot(oldProfile, {
        editRun: (run) =>
        {
            run.gameProfileRewardOffers = {
                [COMBAT_OFFER_ID]: {
                    id: COMBAT_OFFER_ID,
                    source: 'combat',
                    options: [
                        {
                            kind: 'combatCards',
                            id: DROPPED_CARD_ID,
                        },
                    ],
                    takeCount: 1,
                    taken: [],
                    claimed: null,
                },
            };
        },
    });
    const context = assertKeptOwnPin(storage, manager, oldProfile);
    assert.ok(String(context.repinRefused).includes(DROPPED_CARD_ID), context.repinRefused);
    assert.equal(manager.listArchives().length, 0);
});
