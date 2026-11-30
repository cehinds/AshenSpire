// Owner ask 2026-10-31: the Core Blacksmith economy — rank-up, cinder prices, tiered armament stock, tier reach.
import { FillUpgradeSlots } from './helpers/rank-up-ready.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { itemCombatPower } from '../src/content/generated/combatPower.js';
import { shops as shippedShops } from '../src/content/shops.js';
import { createRegistries } from '../src/model/registries.js';
import { configuredContentBundle } from '../src/model/advancedConfig.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { buildBlacksmithStock, blacksmithVisitStock } from '../src/engine/shopKinds.js';
import { blacksmithUpgradePlan, commitBlacksmithUpgrade } from '../src/model/blacksmith.js';
import {
    coreArmamentPlan,
    commitCoreArmament,
    coreWeaponArtPlan,
    commitCoreWeaponArt,
    rollTier,
} from '../src/model/blacksmithStock.js';
import { addPurchasedCardToDeck, shopCardDeckRefusal } from '../src/model/gameProfileRewards.js';
import { beginGameProfileRest, commitGameProfileRest } from '../src/model/gameProfileRest.js';
import { smithingPlan } from '../src/model/smithing.js';
import { buildActMap } from '../src/engine/actmap.js';
import { cardUpgradeModel } from '../src/ui/models/CardUpgradeModel.js';
import { upgradeArtPlan, commitUpgradeArt } from '../src/model/blacksmith.js';
import {
    validateRunShape,
    serializeRun,
    deserializeRun,
    RUN_SCHEMA_VERSION,
} from '../src/model/state.js';
import { createSaveManager, createMemoryStorage, RUN_KEY } from '../src/engine/save.js';
import { shopStockProblems } from '../src/model/shopKinds.js';
import { pruneUnknownAdditionOffers } from '../src/model/marketStock.js';
import {
    rankUpPlan,
    commitRankUp,
    rankUpCards,
    serviceCandidates,
} from '../src/model/blacksmith.js';
import '../src/engine/runCombat.js';

const profile = resolveGameProfile(
    JSON.parse(readFileSync(new URL('../games/ashenspire/game.json', import.meta.url))),
);
const OUT_ROWS = Object.fromEntries(
    shippedShops.blacksmith.offerings.map((
        row,
    ) => [`gameConfig.shops.blacksmith.${row.id}.chance`, 100]),
);
const coreOut = bindGameProfileRegistries(
    createRegistries(
        configuredContentBundle(applyGameProfileToContent(contentBundle, profile), OUT_ROWS),
    ),
    profile,
);

const UNPAYABLE_ART = JSON.parse(
    readFileSync(
        new URL('./fixtures/mechanics/blacksmith-unpayable-art.json', import.meta.url),
        'utf8',
    ),
);

// The shipped bundle with one learnable art given a mana cost the Reaver cannot pay.
function unpayableArtRegistries()
{
    const bundle = configuredContentBundle(
        applyGameProfileToContent(contentBundle, profile),
        OUT_ROWS,
    );
    const cards = bundle.cards.map(card =>
    {
        return card.id === UNPAYABLE_ART.cardId
            ? { ...card, manaCost: UNPAYABLE_ART.manaCost }
            : card;
    });
    return bindGameProfileRegistries(createRegistries({ ...bundle, cards }), profile);
}

function smithRun(registries, { stones = 3, cinders = 2000, seed = 31 } = {})
{
    const run = createRunState({ seed, classId: 'reaver', registries, runId: 'bs-economy' });
    run.smithingStones = stones;
    run.cinders = cinders;
    run.seenEvents = [];
    run.shopStock = buildBlacksmithStock(registries, createRng(seed), run);
    return run;
}
const strike = (run) => run.deck.find((c) => c.cardId === 'core.strike');

test('rank-up: plan names 240 cinders and 1 stone (owner 2026-11-23: doubled); commit raises the rank by one and bumps the revision', () =>
{
    const run = smithRun(coreOut);
    const card = strike(run);
    FillUpgradeSlots(run, [card]); // rank-up needs a fully upgraded card (owner 2026-11-23)
    const plan = rankUpPlan(coreOut, run, card.instanceId);
    assert.equal(plan.ok, true, plan.reason);
    assert.deepEqual([plan.cost, plan.stones, plan.from, plan.to], [240, 1, 0, 1]);
    const receipt = commitRankUp(coreOut, run, plan);
    assert.deepEqual([receipt.rank, run.smithingStones, run.cinders, card.rank], [1, 2, 1760, 1]);
    assert.equal(rankUpPlan(coreOut, run, card.instanceId).revision, plan.revision + 1);
    FillUpgradeSlots(run, [card]);
    commitRankUp(coreOut, run, rankUpPlan(coreOut, run, card.instanceId));
    assert.equal(card.rank, 2, 'ranks stack (an unranked card rose to Rank 1, then 2)');
    FillUpgradeSlots(run, [card]);
    assert.equal(
        rankUpPlan(coreOut, run, card.instanceId).cost,
        720,
        'Rank 3 costs the rank-up price three times (owner 2026-11-23)',
    );
});

test('rank-up: a stale quote is refused and spends nothing', () =>
{
    const run = smithRun(coreOut);
    const card = strike(run);
    FillUpgradeSlots(run, [card]);
    const plan = rankUpPlan(coreOut, run, card.instanceId);
    commitRankUp(coreOut, run, plan);
    FillUpgradeSlots(run, [card]); // so the quote is refused for being stale, not for the full-upgrade rule
    const before = [run.smithingStones, run.cinders, card.rank];
    assert.throws(() => commitRankUp(coreOut, run, plan), /changed|stale|again/i);
    assert.deepEqual([run.smithingStones, run.cinders, card.rank], before);
});

test('rank-up: refuses without cinders or or without a stone', () =>
{
    const poor = smithRun(coreOut, { cinders: 119 });
    FillUpgradeSlots(poor, [strike(poor)]);
    const refused = rankUpPlan(coreOut, poor, strike(poor).instanceId);
    assert.equal(refused.ok, false);
    assert.match(refused.reason, /cinders/i);
    assert.throws(() => commitRankUp(coreOut, poor, refused));
    assert.equal(poor.cinders, 119);
    const dry = smithRun(coreOut, { stones: 0 });
    FillUpgradeSlots(dry, [strike(dry)]);
    assert.match(rankUpPlan(coreOut, dry, strike(dry).instanceId).reason, /Smithing Stone/);
});

test('rank-up: the rank ceiling refuses; the card list excludes equipment-bound cards', () =>
{
    const run = smithRun(coreOut);
    const card = strike(run);
    card.rank = 99;
    const plan = rankUpPlan(coreOut, run, card.instanceId);
    assert.equal(plan.ok, false);
    assert.ok(!rankUpCards(coreOut, run).some((c) => c.instanceId === card.instanceId));
    const bound = run.deck.find((c) => c.sourceArmamentId || c.equipmentRole);
    if (bound)
    {
        assert.ok(!rankUpCards(coreOut, run).some((c) => c.instanceId === bound.instanceId));
    }
    run.shopStock.offerings = run.shopStock.offerings.filter((id) => id !== 'rankUp');
    assert.equal(
        rankUpPlan(coreOut, run, strike(run).instanceId).ok,
        false,
        'a visit that did not lay it out refuses',
    );
    // A fresh card is held back by the full-upgrade rule until its slots are used (owner 2026-11-23).
    const ready = smithRun(coreOut);
    FillUpgradeSlots(ready, [strike(ready)]);
    assert.ok(serviceCandidates(coreOut, ready, 'rankUp').length > 0);
});

const coreReg = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);
const RARITY_RANGE = { common: [60, 75], uncommon: [90, 113], rare: [150, 180] };
const MULT = [1, 1.4, 1.8, 2.3];

test('stock: four to six distinct armaments (owner 2026-11-20: the rack size varies per visit), tiers within the authored weights, prices scale with the tier', () =>
{
    const tally = [0, 0, 0, 0];
    const sizes = new Set();
    let n = 0, ranked = 0;
    for (let seed = 1; seed <= 120; seed++)
    {
        const run = smithRun(coreOut, { seed });
        const rack = run.shopStock.armaments;
        assert.ok(rack.length >= 4 && rack.length <= 6, `seed ${seed}: ${rack.length} armaments`);
        sizes.add(rack.length);
        assert.equal(new Set(rack.map((row) => row.id)).size, rack.length, 'distinct pieces');
        for (const row of rack)
        {
            assert.ok(
                Number.isInteger(row.tier) && row.tier >= 0 && row.tier <= 3,
                `tier ${row.tier}`,
            );
            tally[row.tier]++;
            n++;
            const rarity = coreOut.equipment.armaments.find((piece) => piece.id === row.id).rarity;
            const [lo, hi] = RARITY_RANGE[rarity] || RARITY_RANGE.common;
            const rank = itemCombatPower[`weapon:${row.id}`]?.rank ?? 0;
            if (rank > 0)
            {
                ranked++;
            }
            const [min, max] = [lo, hi].map((price) =>
                Math.round(Math.round(price * (1 + 0.25 * rank)) * MULT[row.tier])
            );
            assert.ok(
                row.cost >= min && row.cost <= max,
                `${row.id} rank ${rank} tier ${row.tier}: ${row.cost} outside ${min}–${max}`,
            );
        }
    }
    assert.ok(sizes.size > 1, 'racks differ in size between visits');
    assert.ok(ranked > 0, 'the pricing check exercises ranked weapons');
    // 20/40/30/10 with about 600 draws: each tier within 8 points of its weight, and "usually higher than default".
    [0.2, 0.4, 0.3, 0.1].forEach((share, tier) =>
        assert.ok(Math.abs(tally[tier] / n - share) < 0.08, `tier ${tier}: ${tally[tier] / n}`)
    );
    assert.ok(1 - tally[0] / n > 0.7, 'most pieces are above the default tier');
    // The same seed rolls the same rack.
    assert.deepEqual(
        smithRun(coreOut, { seed: 9 }).shopStock,
        smithRun(coreOut, { seed: 9 }).shopStock,
    );
});

test("rollTier never exceeds an item's ceiling", () =>
{
    const rng = createRng(5);
    for (let i = 0; i < 200; i++)
    {
        assert.ok(rollTier({ 0: 20, 1: 40, 2: 30, 3: 10 }, rng, 1) <= 1);
    }
    assert.equal(rollTier({ 0: 20, 1: 40 }, rng, 0), 0);
});

test('armament purchase: lands in storage, writes the tier, charges the price, leaves the rack, never lowers a tier', () =>
{
    const run = smithRun(coreOut);
    const row = run.shopStock.armaments.find((r) => r.tier >= 1) || (() =>
    {
        run.shopStock.armaments[0].tier = 2;
        return run.shopStock.armaments[0];
    })();
    const ref = `armament/${row.id}`;
    const plan = coreArmamentPlan(coreOut, run, row.id);
    assert.equal(plan.ok, true, plan.reason);
    assert.equal(plan.cost, row.cost);
    const before = run.cinders;
    const receipt = commitCoreArmament(coreOut, run, plan);
    assert.equal(receipt.tier, row.tier);
    assert.ok(run.loadout.storage.includes(row.id));
    assert.equal(run.itemUpgradeLevels[ref], row.tier);
    assert.equal(run.cinders, before - row.cost);
    assert.ok(!run.shopStock.armaments.some((r) => r.id === row.id));
    // A second copy at a lower tier never lowers the record.
    run.itemUpgradeLevels[ref] = 3;
    run.loadout.storage = run.loadout.storage.filter((id) => id !== row.id);
    run.shopStock.armaments.push({ id: row.id, tier: 1, cost: 70 });
    commitCoreArmament(coreOut, run, coreArmamentPlan(coreOut, run, row.id));
    assert.equal(run.itemUpgradeLevels[ref], 3);
    // A tier 0 piece writes no record.
    const plain = smithRun(coreOut);
    const zero = plain.shopStock.armaments[0];
    zero.tier = 0;
    commitCoreArmament(coreOut, plain, coreArmamentPlan(coreOut, plain, zero.id));
    assert.equal(plain.itemUpgradeLevels?.[`armament/${zero.id}`], undefined);
});

test('armament purchase: refuses without cinders or room, and a stale quote spends nothing', () =>
{
    const poor = smithRun(coreOut, { cinders: 10 });
    const id = poor.shopStock.armaments[0].id;
    const refused = coreArmamentPlan(coreOut, poor, id);
    assert.equal(refused.ok, false);
    assert.match(refused.reason, /cinders/i);
    assert.throws(() => commitCoreArmament(coreOut, poor, refused));
    assert.equal(poor.cinders, 10);
    const run = smithRun(coreOut);
    const quote = coreArmamentPlan(coreOut, run, run.shopStock.armaments[0].id);
    commitCoreArmament(coreOut, run, coreArmamentPlan(coreOut, run, run.shopStock.armaments[1].id));
    const cinders = run.cinders;
    assert.throws(() => commitCoreArmament(coreOut, run, quote), /changed/);
    assert.equal(run.cinders, cinders);
    const full = smithRun(coreOut);
    full.loadout.storage = Array.from({ length: 8 }, (_, i) => `filler-${i}`);
    assert.match(
        coreArmamentPlan(coreOut, full, full.shopStock.armaments[0].id).reason,
        /storage/i,
    );
});

test('weapon-art shelf: the Core art is sold at the weaponArt price, once, into the sideboard', () =>
{
    const artOut = unpayableArtRegistries();
    const run = smithRun(artOut);
    // The shelf is the carried greatsword's learnable arts; playableOnly leaves out the fixture's unpayable one.
    assert.deepEqual(run.shopStock.weaponArts.map((row) => row.id).sort(), UNPAYABLE_ART.shelf);
    const row = run.shopStock.weaponArts[0];
    assert.ok(row.cost >= 68 && row.cost <= 90);
    const before = run.cinders;
    const receipt = commitCoreWeaponArt(artOut, run, coreWeaponArtPlan(artOut, run, row.id));
    assert.equal(run.cinders, before - row.cost);
    assert.ok(
        run.sideboard.some((card) =>
            card.instanceId === receipt.instance.instanceId && card.cardId === row.id
        ),
    );
    assert.equal(run.shopStock.weaponArts.length, 0, 'the only art on the shelf is sold once');
    assert.equal(coreWeaponArtPlan(artOut, run, row.id).ok, false);
    const poor = smithRun(artOut, { cinders: 1 });
    assert.match(
        coreWeaponArtPlan(artOut, poor, poor.shopStock.weaponArts[0].id).reason,
        /cinders/i,
    );
});

test('blacksmith upgrade: insufficient cinders refuses and keeps both purses; stale quote refuses', () =>
{
    const run = smithRun(coreOut, { stones: 5, cinders: 24 }); // the first item upgrade costs 150 cinders (owner 2026-11-23)
    const plan = blacksmithUpgradePlan(coreOut, run, 'armament/greatsword');
    assert.equal(plan.ok, false);
    assert.match(plan.reason, /cinders/i);
    assert.throws(() => commitBlacksmithUpgrade(coreOut, run, plan));
    assert.deepEqual(
        [run.smithingStones, run.cinders, run.itemUpgradeLevels?.['armament/greatsword']],
        [5, 24, undefined],
    );
    run.cinders = 500;
    const quote = blacksmithUpgradePlan(coreOut, run, 'armament/greatsword');
    commitBlacksmithUpgrade(coreOut, run, quote);
    assert.throws(
        () => commitBlacksmithUpgrade(coreOut, run, quote),
        /changed/,
        'the same quote commits once',
    );
});

test('tier reach: a real fixed tier stops at rest tier 2; Core Blacksmith can still sell upgrade 3', () =>
{
    const atShrine = registries =>
    {
        const run = createRunState({ seed: 73, classId: 'reaver', registries, runId: 'reach' });
        run.itemUpgradeLevels = { 'armament/greatsword': 2 };
        run.mapGraph = buildActMap(registries, createRng(73), run.seatOrder[0], 1);
        run.mapNodeId = Object.values(run.mapGraph.nodes).find((n) => n.type === 'shrine').id;
        beginGameProfileRest(run, `1:${run.mapNodeId}`);
        return run;
    };
    const itemRef = 'armament/greatsword';
    const current = atShrine(coreReg);
    const beforeRefusal = structuredClone(current);
    assert.equal(profile.modules.gear.statPoints.perRank, 0);
    assert.throws(
        () => commitGameProfileRest(coreReg, current, 'smith', { itemRef }),
        /not an eligible Smithing candidate/,
    );
    assert.deepEqual(
        current,
        beforeRefusal,
        'an empty tier does not spend the visit or move the item',
    );

    // Make the tier confer an actual benefit to isolate the rest-specific cap.
    const tierProfile = resolveGameProfile({
        formatVersion: 1,
        core: 'ashen.core@2.0.0',
        modules: {
            gear: { statPoints: { ...profile.modules.gear.statPoints, perRank: 1 } },
        },
    });
    const tierRegistries = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, tierProfile)),
        tierProfile,
    );
    const run = atShrine(tierRegistries);
    assert.throws(
        () => commitGameProfileRest(tierRegistries, run, 'smith', { itemRef }),
        /Needs a Blacksmith|needs a Blacksmith/,
    );
    assert.equal(run.itemUpgradeLevels[itemRef], 2);
    run.itemUpgradeLevels = { [itemRef]: 1 };
    assert.ok(commitGameProfileRest(tierRegistries, run, 'smith', { itemRef }));
    assert.equal(run.itemUpgradeLevels[itemRef], 2);
    // W25: the Blacksmith's work is a pick of rolled options, priced by the item's upgrade number (2 fixed tiers held,
    // so this is upgrade 3: 1 stone and 360 cinders, owner 2026-11-17, tripled 2026-11-23), and it leaves the fixed tier ladder alone.
    const smith = smithRun(coreOut, { stones: 4, cinders: 400 });
    smith.itemUpgradeLevels = { 'armament/greatsword': 2 };
    const plan = blacksmithUpgradePlan(coreOut, smith, 'armament/greatsword');
    assert.deepEqual([plan.ok, plan.stones, plan.cost], [true, 1, 360]);
    commitBlacksmithUpgrade(coreOut, smith, plan);
    assert.equal(smith.itemUpgradeLevels['armament/greatsword'], 2);
    assert.equal(smith.itemUpgradePicks['armament/greatsword'].length, 1);
});

// Owner, 2026-11-17, tripled 2026-11-23: a Blacksmith card upgrade costs 150 + 105 per earlier upgrade + 75 per rank above 1 (this Strike, rank 2): 225, then 330, then 435.
test('picker: a card past its free upgrade is enabled with 0 stones at the Blacksmith, and confirm commits for 330 cinders', () =>
{
    const run = smithRun(coreOut, { stones: 0, cinders: 575 });
    const card = strike(run);
    card.rank = 2; // card slots: rank 2 + 1
    commitUpgradeArt(coreOut, run, upgradeArtPlan(coreOut, run, card.instanceId));
    assert.equal(run.cinders, 350);
    // Rest pricing disables the row (1 stone, none held); the Blacksmith's quote enables it.
    const restRow = cardUpgradeModel(coreOut, run).rows.find((r) =>
        r.instanceId === card.instanceId
    );
    assert.equal(restRow.disabled, true);
    const quote = (id) =>
    {
        const p = upgradeArtPlan(coreOut, run, id);
        return { ok: p.ok, cost: p.stones, reason: p.reason, cinders: p.cost };
    };
    const model = cardUpgradeModel(coreOut, run, card.instanceId, { quote });
    const row = model.rows.find((r) => r.instanceId === card.instanceId);
    assert.deepEqual([row.disabled, row.cost, row.costLabel], [false, 0, '330 cinders']);
    assert.equal(model.canConfirm, true);
    // The modal's confirm hands the row's plan to the screen, which commits it.
    const receipt = commitUpgradeArt(coreOut, run, {
        ...upgradeArtPlan(coreOut, run, card.instanceId),
        cardQuote: model.selected.plan,
    });
    assert.deepEqual(
        [receipt.n, receipt.spentStones, run.smithingStones, run.cinders],
        [2, 0, 0, 20],
    );
    // 20 cinders cannot pay the third upgrade's 435: the row is disabled with the cinder reason.
    const poor = cardUpgradeModel(coreOut, run, card.instanceId, { quote }).rows.find((r) =>
        r.instanceId === card.instanceId
    );
    assert.equal(poor.disabled, true);
    assert.match(poor.blockedReason, /cinders/i);
});

test('save: a Core Blacksmith stock passes validateRunShape and survives a JSON save/load and the load-door prune', () =>
{
    const run = smithRun(coreOut);
    assert.deepEqual(validateRunShape(run), []);
    assert.deepEqual(shopStockProblems(run.shopStock), []);
    // The real save door: serializeRun -> deserializeRun refuses a malformed run.
    const restored = deserializeRun(serializeRun(run));
    assert.deepEqual(restored.shopStock, run.shopStock);
    const loaded = JSON.parse(JSON.stringify(run));
    assert.deepEqual(validateRunShape(loaded), []);
    assert.deepEqual(loaded.shopStock, run.shopStock);
    assert.ok(
        loaded.shopStock.armaments.every((row) =>
            Number.isSafeInteger(row.cost) && row.cost > 0 && Number.isInteger(row.tier)
        ),
    );
    assert.deepEqual(
        pruneUnknownAdditionOffers(loaded.shopStock, {
            sigilKnown: () => true,
            armourKnown: () => true,
        }),
        [],
    );
    // A dropped weapon art or armament is pruned, never an archive.
    const removed = pruneUnknownAdditionOffers(loaded.shopStock, {
        sigilKnown: () => true,
        armourKnown: () => true,
        cardKnown: () => false,
        armamentKnown: (id) => id !== loaded.shopStock.armaments[0].id,
    });
    assert.ok(
        removed.some((r) => r.shelf === 'weaponArts')
            && removed.some((r) => r.shelf === 'armaments'),
    );
    assert.ok(!loaded.shopStock.offerings.includes('weaponArts'));
    assert.deepEqual(validateRunShape(loaded), []);
    // A bad cost or tier is still refused by name.
    const bad = structuredClone(run);
    bad.shopStock.armaments[0].tier = -1;
    bad.shopStock.weaponArts[0].cost = 0;
    assert.ok(
        validateRunShape(bad).some((p) => /tier/.test(p))
            && validateRunShape(bad).some((p) => /weaponArts/.test(p)),
    );
});

test('price multiplier 2 scales each shelf price once (visit door), and a purchase charges exactly the shelf price', () =>
{
    const base = smithRun(coreOut, { seed: 14 });
    const run = smithRun(coreOut, { seed: 14 });
    run.shopStock = blacksmithVisitStock(coreOut, createRng(14), run, { priceMult: 2 });
    run.shopStock = JSON.parse(JSON.stringify(run.shopStock));
    base.shopStock.armaments.forEach((row, i) =>
        assert.equal(run.shopStock.armaments[i].cost, row.cost * 2)
    );
    const row = run.shopStock.armaments[0];
    const plan = coreArmamentPlan(coreOut, run, row.id);
    assert.equal(
        plan.cost,
        row.cost,
        'the plan reads the scaled shelf cost, never scales it again',
    );
    const before = run.cinders;
    commitCoreArmament(coreOut, run, plan);
    assert.equal(before - run.cinders, row.cost);
    const art = run.shopStock.weaponArts[0];
    assert.equal(coreWeaponArtPlan(coreOut, run, art.id).cost, art.cost);
    assert.equal(art.cost, base.shopStock.weaponArts[0].cost * 2);
    // Services still scale at the quote.
    assert.equal(rankUpPlan(coreOut, run, strike(run).instanceId, { priceMult: 2 }).cost, 480);
});

test('armament purchase: a rack piece the run has since acquired is refused and charges nothing', () =>
{
    const run = smithRun(coreOut);
    const row = run.shopStock.armaments[0];
    run.loadout.storage = [...run.loadout.storage, row.id];
    const plan = coreArmamentPlan(coreOut, run, row.id);
    assert.equal(plan.ok, false);
    assert.match(plan.reason, /already own/i);
    const cinders = run.cinders, storage = [...run.loadout.storage];
    assert.throws(() => commitCoreArmament(coreOut, run, plan), /already own/i);
    assert.deepEqual([run.cinders, run.loadout.storage], [cinders, storage]);
    assert.ok(run.shopStock.armaments.some((r) => r.id === row.id), 'the piece stays on the rack');
    // An equipped piece counts too.
    const other = run.shopStock.armaments[1];
    run.loadout.sets = { ...run.loadout.sets, extra: [other.id] };
    assert.equal(coreArmamentPlan(coreOut, run, other.id).ok, false);
});

test('picker: under a cinder quote the selected row, confirm and blockers read cinders, never "0 stones" or a stone shortfall', () =>
{
    // The second Blacksmith upgrade of this Strike costs 255 cinders (150 + 105 per earlier upgrade, owner 2026-11-17, tripled 2026-11-23).
    const run = smithRun(coreOut, { stones: 0, cinders: 500 });
    const card = strike(run);
    card.rank = 1; // card slots: rank 1 + 1
    commitUpgradeArt(coreOut, run, upgradeArtPlan(coreOut, run, card.instanceId));
    const quote = (id) =>
    {
        const p = upgradeArtPlan(coreOut, run, id);
        return { ok: p.ok, cost: p.stones, reason: p.reason, cinders: p.cost };
    };
    // The card is past its free allowance and no stones are held: the service's own code is 'stones', the Blacksmith's verdict is ok.
    const model = cardUpgradeModel(coreOut, run, card.instanceId, { quote });
    assert.equal(model.selected.plan.code, 'stones');
    assert.deepEqual(
        [
            model.selected.cinders,
            model.selected.cost,
            model.selected.shortStones,
            model.selected.ok,
        ],
        [255, 0, false, true],
    );
    assert.deepEqual([model.canConfirm, model.blockedReasons.length], [true, 0]);
    // Cinders short: blocked with the cinder reason, and the stone purse is not named as the blocker.
    run.cinders = 10;
    const poor = cardUpgradeModel(coreOut, run, card.instanceId, { quote });
    assert.deepEqual(
        [poor.canConfirm, poor.selected.shortStones, poor.selected.cinders],
        [false, false, 255],
    );
    assert.match(poor.blockedReasons[0], /cinders/i);
    // Rest path unchanged: no quote, the stone code decides, no cinders.
    const rest = cardUpgradeModel(coreOut, run, card.instanceId);
    assert.deepEqual([rest.selected.cinders, rest.selected.shortStones], [0, true]);
});

test('weapon-art receipt names the sideboard instance, and Add to deck moves exactly that card', () =>
{
    const run = smithRun(coreOut);
    const receipt = commitCoreWeaponArt(
        coreOut,
        run,
        coreWeaponArtPlan(coreOut, run, run.shopStock.weaponArts[0].id),
    );
    assert.equal(receipt.instanceId, receipt.instance.instanceId);
    assert.ok(run.sideboard.some((card) => card.instanceId === receipt.instanceId));
    const deck = run.deck.length;
    assert.equal(addPurchasedCardToDeck(coreOut, run, receipt.instanceId), true);
    assert.equal(run.deck.length, deck + 1);
    assert.equal(run.deck.at(-1).instanceId, receipt.instanceId);
    assert.ok(!run.sideboard.some((card) => card.instanceId === receipt.instanceId));
});

test('a full deck refuses Add to deck for a bought weapon art and leaves the run untouched', () =>
{
    const run = smithRun(coreOut);
    const receipt = commitCoreWeaponArt(
        coreOut,
        run,
        coreWeaponArtPlan(coreOut, run, run.shopStock.weaponArts[0].id),
    );
    const settings = { deckMaxSize: run.deck.length, deckMaxUnlimited: false };
    const before = JSON.stringify(run);
    assert.equal(shopCardDeckRefusal(coreOut, run, receipt.instanceId, settings), 'full');
    assert.throws(
        () => addPurchasedCardToDeck(coreOut, run, receipt.instanceId, settings),
        (error) => error.code === 'full',
    );
    assert.equal(JSON.stringify(run), before);
});

test('a schema-16 save from the migration corpus loads through the save manager', () =>
{
    const corpus = JSON.parse(
        readFileSync(new URL('./fixtures/run-save-schema-versions.json', import.meta.url), 'utf8'),
    );
    const v16 = JSON.parse(corpus.versions['16'].bytes);
    assert.equal(v16.schemaVersion, 16, 'the schema-16 entry is untouched');
    const storage = createMemoryStorage();
    storage.setItem(RUN_KEY, JSON.stringify(v16));
    const run = createSaveManager(storage).loadRun(createRegistries(contentBundle));
    assert.ok(run, 'the save loads');
    assert.equal(run.schemaVersion, RUN_SCHEMA_VERSION);
    assert.deepEqual(run.sigilSlots, v16.sigilSlots);
});

test('a malformed Core Blacksmith stock is refused by name; an unknown unsold armament is pruned at the load door', () =>
{
    const run = smithRun(coreOut);
    const cases = [
        [{ armaments: {} }, /shopStock\.armaments/],
        [{ tradeRevision: -1 }, /shopStock\.tradeRevision/],
    ];
    for (const [patch, pattern] of cases)
    {
        const bad = { ...run, shopStock: { ...run.shopStock, ...patch } };
        assert.ok(
            validateRunShape(bad).some((problem) => pattern.test(problem)),
            `${JSON.stringify(patch)} refused`,
        );
    }
    assert.ok(run.shopStock.armaments.length > 0, 'the Core stock lays out armaments');
    run.shopStock.armaments = [...run.shopStock.armaments, { id: 'retiredBlade', cost: 90 }];
    const storage = createMemoryStorage();
    createSaveManager(storage).saveRun(run, createRng(31));
    const back = createSaveManager(storage).loadRun(coreOut);
    assert.ok(back, 'the save loads');
    assert.equal(
        back.shopStock.armaments.some((item) => item.id === 'retiredBlade'),
        false,
        'pruned, not rerolled',
    );
    assert.equal(back.shopStock.kind, 'blacksmith');
});

// QA 2026-11-23: the Rank shelf said "9 ready" when one card could rank up. Only cards past the full-upgrade rule count.
test('rank-up: the shelf counts only cards that may rank up now; held-back cards stay listed', async () =>
{
    const { RankUpBlock } = await import('../src/model/rankUpService.js');
    const run = smithRun(coreOut);
    for (const card of rankUpCards(coreOut, run))
    {
        delete card.upgradeSteps;
        card.upgraded = false;
    }
    const listed = rankUpCards(coreOut, run);
    assert.ok(listed.length > 1);
    assert.equal(serviceCandidates(coreOut, run, 'rankUp').length, 0, 'none full: none ready');
    FillUpgradeSlots(run, [strike(run)]);
    assert.equal(RankUpBlock(run, strike(run)), '');
    assert.deepEqual(serviceCandidates(coreOut, run, 'rankUp').map((c) => c.instanceId), [
        strike(run).instanceId,
    ], 'one full card: 1 ready');
    assert.equal(rankUpCards(coreOut, run).length, listed.length, 'the others are still listed');
});
