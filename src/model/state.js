import { ValidLevelRewardRules } from './classLevelBonus.js';
import { gameProfileEffectiveAttributes } from './gameProfileGear.js';
import { validateVerifiedProfile as validateResolvedGameProfile } from './verifiedProfiles.js';
import * as GameConfig from '../../engine/kernel/gameConfig.js';
import { gameModule, gameContent } from './gameProfile.js';
import { upgradeStepsProblems } from './cardUpgrade.js';
import { compactRun, expandStoredRun } from './runStorage.js';
import { recordCollectedCards, collectedCardProblems } from './collectedCards.js';
import {
    isConfiguredRun,
    gameProfileAttributes,
    gameProfileClassAvailable,
    gameProfileStatOptions,
    initializeGameProfileRun,
} from './gameProfileRun.js';
import { startingAbilityRefs } from './startingAbilities.js';
import { abilityDraftClaimProblems } from './abilityDraftReceipts.js';
import { classMilestoneProblems } from './classMilestones.js';
import { retiredAttackSlots } from './cardRemoval.js';
import { advancedConfigSnapshot, coreAdvancedConfigSnapshot } from './advancedConfig.js';
import { reactionRulesProblems } from '../content/combatCardTraits.js';
import { rangePolicyProblems, RANGE_POLICY_DEFAULTS } from './combatEngagement.js';
import { featureCatalog } from '../content/generated/featureCatalog.js';
import { MigrateRunFeatures, StampFeatureModelVersions } from './features/featureMigrations.js';
import {
    ConfiguredReactionRulesVersion,
    HasReactionRulesVersion,
    PROGRESSION_RULES_VERSION,
    RunCombatExpansionRules,
    RunGameProfile,
    RunLevelRewardRules,
    RunProgressionRules,
    RunRangePolicy,
    RunReactionRules,
} from './runRuleCopies.js';

// src/model/state.js — run/combat state factories + (de)serialization (SPEC §3.3, §3.12)
//
// State stores INSTANCE data referencing definitions by id only:
//   deck card  = { instanceId, cardId, upgraded }
//   enemy      = { instanceId→id, enemyId, hp, block, statuses{}, poiseMeter, movesHistory[] }
//   player     = { …pools…, poiseMeter? — max from the equipment threshold
//                  receipt, value 0 with NO writer (see createPlayerCombatEntity) }
// Saves serialize instances + RNG counters, never definitions.
//
// Headless: no document/window/localStorage/timers.

import { bindTurnStamina } from './turnStamina.js';
// The classic loader can reach state while the loadout facade is initializing.
// Read its exports when a run is created/restored, after that cycle settles.
import * as Loadout from './loadout.js';
import { chargeKindForFlask, createFlaskCharges, flaskCapacity } from './gracerefill.js';
import { syncFlaskGrowth } from './flaskgrowth.js';
import {
    classAttributePreset,
    creationModeSnapshot,
    defaultCreationModeId,
    normalizeRunAttributes,
} from './attributes.js';
import {
    createDerivedStatRuleSnapshot,
    restoreDerivedStatRuleSnapshot,
    resolveDerivedStatRules,
    deriveStat,
    ruleTierSize,
} from './derivedStats.js';
import { resolveStartingKit, startingKitSnapshot, resolveStartingArmour } from './startingKits.js';
import { resolveCreationHands, resolveCreationRelic } from './characterCreation.js';
import { DAMAGE_SCHOOLS } from './schemas.js';
import { resolveRelicModifiers } from './relicModifiers.js';
// The run door's witness. Recording only; nothing here changes a number.
// One home for the mechanic: src/model/healLedger.js.
import { openLedger, closeLedger, note } from './healLedger.js';
import { WORN_ZONE_SLOTS, WORN_SLOT_IDS, HAND_SLOT_IDS, projectZones } from './zones.js';
import { skillsProblems } from './skills.js';
import { snapshotEnemyKnowledgeRules } from './enemyKnowledgeRules.js';
import { weaknessDiscoveryProblems } from './weaknessDiscovery.js';
import { openRunEnemyKnowledge, enemyKnowledgeRunProblems } from './enemyKnowledgeRun.js';
import { coreTagsProblems } from './classTree.js';
import { classLibraryProblems } from './classLibraryState.js';
import { combatSnapshotProblems, bringStancesForward } from './combatSnapshot.js';
import {
    createAshenBlightState,
    ashenBlightProblems,
    effectiveAshenBlightAttributes,
    ashenBlightBonuses,
} from './ashenBlight.js';
import { ensureExpandedStarterCoverage } from './combatExpansionStarter.js';
import {
    bringCombatExpansionRulesForward,
    combatExpansionRulesProblems,
    backfillCombatStatusRuleRows,
} from './combatExpansionRules.js';
import { bringRangesForward } from './combatRanges.js';
import { defaultSeatOrder, seatOrderProblems } from './seats.js';
import { bringShopStockForward, shopStockProblems } from './shopKinds.js';
import { OfferKeyProblems } from './upgradeOffer.js';
import { boughtArmourProblems, consumablesProblems, companionsProblems } from './marketStock.js';
import { sigilInventoryProblems, attunedSigilProblems } from './sigils.js';

// The structural ceiling on a card's rank (SPEC §13.4o). The configured
// balance.skill.rankMax (validated to stay at or under it) caps what a draft
// rolls; this bound only refuses a save no setting could have produced.
export const MAX_CARD_RANK = 99;

// v3 (2026-08-14): flaskCharges carries its capacity ledger — base, grown,
// granted — and capacity must derive from the three (validateRunShape). v2
// saves lack the ledger and are attributed once at the load door
// (initializeRunFlaskCharges); v1 additionally predates starting kits.
// 7 (plan phase 3a): `zones` and `collection` ride the save. They are a
// PROJECTION of the fields that own the truth today — `class`, `loadout`,
// `relics`, `deck` — written at every door (createRunState, serializeRun,
// migrateRunSchema) by syncZones and shape-checked by validateRunShape. The
// legacy fields stay authoritative until phase 3b flips the readers and
// writers; until then a save whose zones disagree with its legacy fields is
// re-projected at the load door with a ledger note, never refused.
// 12 (SPEC §15.1): a pending reward may carry `levelCards` rows (keyed
// `levelCard:<n>`, picks in `chosenDraftCardIds`) and `cardMissed`. The bump
// is what makes an OLDER build refuse-and-keep such a save rather than read
// it and drop the rows; an 11 save has no level-card rows, so 11 → 12 is a
// no-op at the migration door.
// 13 (SPEC §15.3): `smithingStonesRefined`, the refined-stone purse, rides
// the save. A v12-or-older save is filled with 0 at migrateRunSchema, so an
// older build can never be the one to write the field away.
// 14 (SPEC §14.2): a shop stock carries its kind and the offerings its visit
// laid out (`shopStock.kind`, `shopStock.offerings`, and the same on an atlas
// shop point's persisted stock). A v13-or-older stock is read as `market`
// offering today's shelves, filled at migrateRunSchema with nothing rerolled.
// 15 (SPEC §14.3, §14.6 step 5a): `sigils` (owned, uninstalled sigil ids) and
// `sigilSlots` (the slots cut into items, keyed like itemMounts) ride the
// save, and a loadout may carry `boughtArmour`, the armour sets bought at a
// market. A v14-or-older save is filled with [] and {} at migrateRunSchema;
// `boughtArmour` is optional (absent means none bought).
// 16 (SPEC §14.3, §14.6 step 5b): `consumables` ({ [id]: count }, skill books
// and revive tokens) and `companions` ([{ id, combatsLeft }]) ride the save. A
// v15-or-older save is filled with {} and [] at migrateRunSchema.
// 17 (SPEC §14.4, §14.6 step 6): a `blacksmith` stock can sit on `shopStock`
// and on an atlas smith point's `serviceStates[pointId].stock` (rolled on
// first entry). The bump is what makes an OLDER build refuse-and-keep such a
// save rather than open a kind it has no screen for; a v16 save has no
// blacksmith stock, so 16 → 17 fills nothing at the migration door.
// 18 (SPEC §14.5, §14.6 step 7): `trainingPool`, the XP a wise master's
// respec refunded and redistribute spends, rides the save; and a `master`
// stock can sit on `shopStock` and on an atlas master point's
// `serviceStates[pointId].stock`, which an older build must refuse and keep.
// A v17-or-older save is filled with a pool of 0 at migrateRunSchema.
// 19 (SPEC §15.4, §15.5 step 5): `attunedSigils`, the legendary sigils the run
// holds attuned (a subset of `sigils`), rides the save. A v18-or-older save is
// filled with [] at migrateRunSchema and its `sigils` are left untouched.
// 21: optional durable mastery run receipt and owner unlock snapshot. Older
// runs keep their previous class curve and pools; migration never opts them in.
// 23: new runs carry enemy knowledge rules and their exact learning receipts.
// Migration preserves absence on historical runs.
// 24 (SPEC §6): a pending reward may carry `relicChoices` (a boss victory's
// up-to-three relics to pick ONE from) and its checkpoint `chosenRelicId`. The
// bump is what makes an OLDER build refuse-and-keep such a save rather than
// read it and drop the choice; a 23 save has no relic choices, so 23 → 24 is a
// no-op at the migration door.
// 25: pinned game profile, durable run ID and configured service receipts.
// 26: the stored form may carry `gameProfileRef` instead of the pinned profile
// (model/runStorage.js); a 25 save loads unchanged, an older build keeps a 26 one.
// 27: a run owns only the armour it acquired. A 26-or-older save is given, at
// the load door, the unworn sets the old rule let it own (engine/save.js).
export const RUN_SCHEMA_VERSION = 28;

// Schema versions named for the version that FIRST carries each field. A run is
// "pre-X" when its schemaVersion is below RUN_SCHEMA_X (migrateRunSchema).
// The oldest schema version this build reads.
const RUN_SCHEMA_FIRST = 1;
// v1 is the only legacy schema.
const RUN_SCHEMA_LEGACY_END = 2;
// The flask capacity ledger (flaskCharges) first appears in v3.
const RUN_SCHEMA_FLASK_LEDGER = 3;
// Versions below 4 predate the HP ledger.
const RUN_SCHEMA_HP_LEDGER = 4;
// Versions below 5 predate the equipment pools.
const RUN_SCHEMA_EQUIPMENT_POOLS = 5;
// seatOrder first appears in v6.
const RUN_SCHEMA_SEATS = 6;
// zones first appear in v7.
const RUN_SCHEMA_ZONES = 7;
// The skill ledger first appears in v8.
const RUN_SCHEMA_SKILLS = 8;
// Class tree picks (coreTags) first appear in v9.
const RUN_SCHEMA_CORE_TAGS = 9;
// XP levels first appear in v10.
const RUN_SCHEMA_XP_LEVELS = 10;
// The sideboard first appears in v11.
const RUN_SCHEMA_SIDEBOARD = 11;
// The refined-stone purse first appears in v13.
const RUN_SCHEMA_REFINED_STONES = 13;
// A shop stock kind first appears in v14.
const RUN_SCHEMA_SHOP_KINDS = 14;
// The sigil inventory first appears in v15.
const RUN_SCHEMA_SIGILS = 15;
// Consumables and companions first appear in v16.
const RUN_SCHEMA_CONSUMABLES = 16;
// The training pool first appears in v18.
const RUN_SCHEMA_TRAINING_POOL = 18;
// Attuned sigils first appear in v19.
const RUN_SCHEMA_ATTUNED_SIGILS = 19;
// The stored form may carry gameProfileRef (model/runStorage.js) first in v26.
export const RUN_SCHEMA_PROFILE_REF = 26;
// Armour owned by acquisition only (shared sets included) first applies in v27.
export const RUN_SCHEMA_ACQUIRED_ARMOUR = 27;

/** Deterministic instance-id generator ('p1', 'p2', ... for prefix 'p'). */
export function createIdGen(prefix = 'i')
{
    let n = 0;
    return () => `${prefix}${++n}`;
}

export function createCardInstance(cardId, upgraded = false, idGen)
{
    return {
        instanceId: idGen ? idGen() : `c_${cardId}_${Math.floor(Math.random() * 1e9)}`,
        cardId,
        upgraded: !!upgraded,
    };
}

/** Build a deck of card instances from an array of card ids. */
export function createDeck(cardIds, idGen = createIdGen('d'))
{
    return cardIds.map((cardId) => createCardInstance(cardId, false, idGen));
}

// ---------------------------------------------------------------------------
// Run state (SPEC §3.12 save shape)
// ---------------------------------------------------------------------------

/**
 * createRunState({ seed, classId, registries }) → new run at floor 0, act 1.
 * Starting deck/relic/HP come from the class def; cinders from
 * balance.startingCinders (default 20).
 */
export function createRunState({
    seed,
    classId,
    registries,
    gameProfile = registries.gameProfile,
    runId = undefined,
    combatExpansionVersion = 2,
    enemyKnowledgeVersion = 1,
    reactionRulesVersion = combatExpansionVersion === 2 ? 2 : null,
    attributeMode = undefined,
    attributes: requestedAttributes = undefined,
    derivedStatOptions = {},
    derivedStatRuleSnapshot = undefined,
    startingKitId = undefined,
    startingHands = undefined,
    startingArmourId = undefined,
    startingRelicId = undefined,
    startingAbilityIds = undefined,
    profileMeta = {},
    // Read-only reference runs may keep a deep-frozen canonical profile uncopied.
    shareFrozenProfile = false,
})
{
    if (![1, 2].includes(combatExpansionVersion))
    {
        throw new Error('combatExpansionVersion must be 1 or 2');
    }
    if (![null, 1].includes(enemyKnowledgeVersion))
    {
        throw new Error('enemyKnowledgeVersion must be 1 or null');
    }
    if (
        ![null, 1, 2].includes(reactionRulesVersion)
        || (reactionRulesVersion >= 1 && combatExpansionVersion !== 2)
    )
    {
        throw new Error('Reaction rules require an expanded run');
    }
    const profileSubject = { gameProfile };
    const configured = isConfiguredRun(profileSubject);
    const levelRewardRules = RunLevelRewardRules(registries, gameProfile);
    // A configured profile (Core 2) fights expanded combat with the profile's own
    // reaction rules whatever the caller asked — engine/combat.js createCombat
    // forces the same — so the run and every checkpoint its fights write agree.
    // A run born v1 against a v2 fight failed validation at the load door and
    // was archived (tools/slot-load-door.mjs, 2026-11-07).
    if (configured)
    {
        combatExpansionVersion = 2;
        reactionRulesVersion = ConfiguredReactionRulesVersion(gameProfile);
    }
    if (configured)
    {
        enemyKnowledgeVersion = null;
    }
    if (!gameProfileClassAvailable(profileSubject, profileMeta, classId))
    {
        throw new Error(`Class '${classId}' is locked in this profile`);
    }
    const fixedAttributes = gameModule(profileSubject, 'class-selection')?.mode === 'configured'
        ? gameProfileAttributes(profileSubject, classId)
        : null;
    if (gameModule(profileSubject, 'class-selection')?.mode === 'configured' && !fixedAttributes)
    {
        throw new Error(`Configured class '${classId}' has no attributes`);
    }
    if (
        fixedAttributes && requestedAttributes
        && Object.entries(fixedAttributes).some(([key, value]) =>
            requestedAttributes[key] !== value
        )
    )
    {
        throw new Error('Configured creation uses fixed attributes');
    }
    derivedStatOptions = gameProfileStatOptions(profileSubject, derivedStatOptions, classId);
    const classDef = registries.classes.get(classId);
    const selectedAttributeMode = attributeMode === undefined
        ? defaultCreationModeId(registries)
        : attributeMode;
    const attributes = fixedAttributes
        ? structuredClone(fixedAttributes)
        : requestedAttributes === undefined
        ? classAttributePreset(registries, classId, selectedAttributeMode)
        : normalizeRunAttributes({
            class: classId,
            attributeMode: selectedAttributeMode,
            attributes: requestedAttributes,
        }, registries).attributes;
    const attributeModeSnapshot = creationModeSnapshot(registries, selectedAttributeMode);
    if (fixedAttributes)
    {
        Object.assign(attributeModeSnapshot, {
            baseline: 1,
            bonusPool: Object.values(fixedAttributes).reduce((a, b) => a + b, 0) - 5,
            minimum: 1,
            maximum: Math.max(...Object.values(fixedAttributes)),
        });
    }
    const idGen = createIdGen('rc');
    const baseStartingKit = resolveStartingKit(registries, classId, startingKitId, profileMeta);
    const hands = resolveCreationHands(
        registries,
        classId,
        configured ? undefined : startingHands,
        baseStartingKit,
        profileMeta,
    );
    const fixedHands = fixedAttributes
        ? gameContent(profileSubject, 'classes')?.find(row => row.id === classId)?.loadout
        : null;
    const startingKit = {
        ...baseStartingKit,
        ...hands,
        ...(startingHands ? { customized: true } : {}),
        ...(fixedHands || {}),
    };
    const startingRelic = resolveCreationRelic(registries, classId, startingRelicId, profileMeta);
    // E5 (#250): the set the run begins wearing. Resolved against the same
    // profile meta the kit above is — absent, the class's free set, which is
    // what createLoadout always chose. The loadout row is the persisted home;
    // no new run field, because run.loadout.sets.armor[0] already IS the record.
    const startingArmour = resolveStartingArmour(
        registries,
        classId,
        startingArmourId,
        profileMeta,
    );
    const loadout = Loadout.createLoadout(registries, classId, startingKit, startingArmour);
    // A class's baseline kit is part of its birth contract, not an equipment
    // choice made after creation. Alternate kits still pass the requirement
    // gate; the baseline remains usable when a save-safe mode retunes attributes.
    for (
        const [slotId, itemId] of startingKit.baseline
            ? []
            : Object.entries({ rightHand: startingKit.rightHand, leftHand: startingKit.leftHand })
    )
    {
        if (!itemId)
        {
            continue;
        }
        const piece = (registries.equipment.armaments || []).find((row) => row.id === itemId);
        const receipt = Loadout.equipmentRequirementReceipt(registries, piece, attributes);
        if (!receipt.ok)
        {
            const failed = receipt.failures[0];
            throw new Error(
                `${startingKit.id}.${slotId}: ${itemId} requires ${failed.attributeId} ${failed.required} (got ${failed.actual})`,
            );
        }
    }
    // Equipment can carry pool bonuses, so the active set is resolved before the
    // run fills HP, Mana, and Stamina at the derived-stat door below.
    const startingRunMods = Loadout.runMods(registries, loadout, classId);
    const equipmentPoolBonuses = Object.fromEntries(
        Loadout.EQUIPMENT_POOL_FIELDS.map((field) => [field, startingRunMods[field]]),
    );
    const oldMaxHp = classDef.maxHp + equipmentPoolBonuses.maxHp;
    const rangePolicy = RunRangePolicy(
        gameProfile,
        combatExpansionVersion,
        profileMeta.settings || {},
    );
    const reactionRules = RunReactionRules(reactionRulesVersion);
    const progressionRules = RunProgressionRules(registries);
    const run = {
        ...(gameProfile
            ? {
                gameProfile: RunGameProfile(gameProfile, shareFrozenProfile),
                runId: runId || globalThis.crypto.randomUUID(),
            }
            : {}),
        combatExpansionVersion,
        ...(rangePolicy
            ? { rangePolicy }
            : {}),
        ...(HasReactionRulesVersion(reactionRulesVersion)
            ? {
                reactionRulesVersion,
                ...(reactionRules
                    ? { reactionRules }
                    : {}),
            }
            : {}),
        ...(combatExpansionVersion === 2
            ? {
                ashenBlight: createAshenBlightState(),
                combatExpansionRules: RunCombatExpansionRules(combatExpansionVersion),
            }
            : {}),
        advancedConfigSnapshot: {
            ...(configured ? coreAdvancedConfigSnapshot : advancedConfigSnapshot)(
                profileMeta.settings || {},
            ),
            breakMeterVersion: combatExpansionVersion === 2 ? 2 : 1,
        },
        schemaVersion: RUN_SCHEMA_VERSION,
        contentVersion: registries.contentVersion,
        seed: seed >>> 0,
        streamCounters: {},
        class: classId,
        startingKitId: startingKit.id,
        startingKitSnapshot: startingKitSnapshot(startingKit),
        attributeMode: selectedAttributeMode,
        attributeModeSnapshot,
        attributes,
        // LEVELS BOUGHT AT SHRINES, per run — Constantine: "players should have the
        // option to level up their character (per run) by trading cinders". It is a
        // COUNT and not a copy of anything: the points themselves live in
        // `attributes` (where every reader already looks, so a level is worth
        // exactly what the derived-stat table says a point is worth), and this
        // number is what the COST RAMP indexes on. `model/levelup.js`.
        levelUps: 0,
        // THE CHARACTER LEVEL (plan phase 6): earned XP, the level it has bought,
        // and the attribute points waiting to be assigned at a shrine. Written
        // only by model/levelup.js. A fresh run is level 1 with nothing waiting.
        level: { xp: 0, level: 1, unspentPoints: 0 },
        ...(levelRewardRules
            ? { levelRewardRuleSnapshot: levelRewardRules }
            : {}),
        // THE SKILL LEDGER (plan phase 4a): { [trackId]: { xp, level, pendingDrafts } },
        // written only by model/skills.js awardSkillXp. Empty until a hit lands.
        skills: {},
        ...(progressionRules
            ? {
                progressionRulesVersion: PROGRESSION_RULES_VERSION,
                progressionRuleSnapshot: progressionRules,
                classMilestones: {},
            }
            : {}),
        // Last claimed class level whose separate feat/technique offer was issued.
        classRewardLevels: {},
        // The class tree's picks (plan phase 5b): the core zone's own tagging rows.
        coreTags: [],
        // THE POINTS THOSE LEVELS GRANTED, and not a copy of the count above: the
        // two are one number only while the level value is one number. Constantine
        // made it a dial on 2026-08-17 ("leave the level up value configurable"),
        // so six levels at 1 point and three at 2 are the same nine points and a
        // different number of purchases. The ramp indexes on purchases, the load
        // door checks points, and neither derives from the other once the dial has
        // moved mid-run. This is what makes a dial change unable to refuse a save.
        levelPoints: 0,
        floor: 0,
        actNumber: 1,
        // The DEFAULT order — seats by authored baseline — so a run made here is
        // byte-for-byte the run this function always made. The orchestrator draws
        // the seeded order on the `seats` stream right after (drawSeatOrder,
        // engine/actmap.js); a test or tool that never does gets the old climb.
        seatOrder: defaultSeatOrder(registries),
        mapNodeId: null,
        hp: oldMaxHp,
        maxHp: oldMaxHp,
        maxHpAdjustment: 0,
        equipmentPoolBonuses,
        equipmentPoolDeficits: { hp: 0, mana: 0, stamina: 0 },
        cinders: registries.balance.startingCinders || 0,
        smithingStones: 0,
        smithingStonesRefined: 0, // refined Smithing Stones (SPEC §15.3)
        itemUpgradeLevels: {},
        smithingRewardClaims: [],
        deck: configured
            ? []
            : Loadout.startingDeckRefs(registries, loadout, classId).map((ref) => ({
                ...createCardInstance(ref.cardId, false, idGen),
                ...ref,
            })),
        sideboard: [], // owned cards the deck editor took out of the deck (SPEC §14.1)
        // SPEC §14.3: owned sigils not installed anywhere, and the sigil slots cut
        // into items ({ [itemRef]: (sigilId|null)[] }, keyed like itemMounts).
        sigils: [],
        sigilSlots: {},
        // SPEC §14.5: the XP a wise master's respec refunded, spent on any track
        // through his redistribute.
        trainingPool: 0,
        // SPEC §15.4 (schema 19): the legendary sigils attuned, a subset of `sigils`.
        attunedSigils: [],
        // SPEC §14.3 (schema 16): skill books and revive tokens carried, and the
        // companions travelling with the run.
        consumables: {},
        companions: [],
        loadout,
        // THE BIRTH QUOTA, WRITTEN DOWN. How many attack slots this run was composed
        // with is a fact about the run, not something to re-derive from whatever
        // cards happen to be in hand — four review rounds went into deriving it, and
        // the derivation was still inert on the path that mattered, because combat's
        // swap builds a synthetic run with `deck: []` and there was nothing to
        // derive it from. So it is recorded here, once, and carried like the
        // profile snapshot beside it.
        equipmentAttackSlotCount: null, // filled in below, from the deck just built
        // The starting relic, and the class kit's relic beside it (plan phase 5a).
        relics: [
            startingRelic.id,
            ...(classDef.kitRelic && classDef.kitRelic !== startingRelic.id
                ? [classDef.kitRelic]
                : []),
        ],
        damageBySchoolAdd: Object.fromEntries(DAMAGE_SCHOOLS.map((school) => [school, 0])),
        flasks: [], // [{ flaskId }] — max slots from balance.flaskSlots
        flaskCharges: createFlaskCharges(registries.balance, classDef.startingFlaskAllocation),
        seedString: null, // set by the orchestrator right after creation (display/replay)
        mapGraph: null,
        combatEntered: null,
        history: [],
        modifiers: [], // ascension-style seam (SPEC §10); always empty in v1
    };
    if (enemyKnowledgeVersion === 1)
    {
        run.enemyKnowledgeRules = snapshotEnemyKnowledgeRules(registries);
        openRunEnemyKnowledge(run);
    }
    // The quota, from the deck that was just composed — before anything else can
    // touch it. Recorded even when it is zero, because zero is a quota.
    run.equipmentAttackSlotCount =
        run.deck.filter((card) => card && card.equipmentRole === 'attack').length;
    // THE DOOR OPENS HERE. Everything below this line writes to a run that
    // already exists, and until today none of it said so. `hp`/`maxHp` above are
    // the FIRST of three writers; initializeRunDerivedStats is the second and
    // reconcileRunLoadoutHp (via stampDeck) is the third and last. Sten's planted
    // double-count was swallowed by that last writer and his instrument went
    // green on it. Now each writer states what it computed and what it replaced.
    openLedger(run, 'createRunState', RUN_SCHEMA_VERSION);
    note(run, {
        kind: 'write',
        site: 'state.js:createRunState',
        field: 'maxHp',
        was: undefined,
        now: oldMaxHp,
        why: 'classDef.maxHp + runMods equipment bonus, set before the derived rules are resolved — the first of three writers',
    });
    // "and each character should start with those" — Constantine, 2026-08-08, the
    // FOURTH clause of the flask parenthesis, and it is here because it was very
    // nearly lost. His sentence was quoted to me tonight with this clause missing
    // from the quote; the ledger (`commons/decisions/directions.md` D10) has it.
    //
    // The table remains authoritative at both doors. Each class starts with its
    // class-authored HP/Mana split within the fixed three-charge capacity.
    // Crimson/Azure start full in that allocation. Utility
    // consumables remain in run.flasks and are never synthesized here.
    // Stamp the starting deck with whatever the loadout says. Bare-handed this
    // is a no-op; in an armour set with `defend.block=+2` it is already true of
    // the very first Defend you draw.
    initializeRunDerivedStats(run, registries, {
        snapshot: derivedStatRuleSnapshot,
        derivedStatOptions,
        preserveDeficits: false,
    });
    // Starting choices must see package and weapon grants, because those cards
    // count toward copy limits and distinct-family eligibility.
    Loadout.reconcileGrantedCards(registries, run);
    // Starter families keep their weak action-only face even when their reward
    // catalogue defaults to an advanced Mana-costing profile.
    if (run.progressionRulesVersion === 1)
    {
        for (const inst of run.deck)
        {
            if (registries.cards.get(inst.cardId).gradeProfiles)
            {
                inst.abilityRank = 0;
            }
        }
    }
    for (
        const ref of configured
            ? []
            : startingAbilityRefs(registries, run, startingAbilityIds, profileMeta.settings || {})
    )
    {
        run.deck.push({ ...createCardInstance(ref.cardId, false, idGen), ...ref });
    }
    // Stamp only after every opening card exists. Starting ability grades own
    // their carrier fields too; adding them after this door left the initial
    // instance on its legacy buildup until a later restamp changed its rules.
    Loadout.stampDeck(registries, run);
    // ORDERED ONCE, HERE. stampDeck has just reconciled the package grants and
    // weapon arts onto the deck, so this is the first moment the whole opening
    // deck exists — and "bound cards are dealt first, in sourceOrder" is a
    // statement about the deck a run BEGINS with, not about later arrivals.
    Loadout.orderStartingDeck(registries, run);
    if (!configured)
    {
        ensureExpandedStarterCoverage(registries, run);
    }
    initializeGameProfileRun(registries, run, { profileMeta });
    // Core: the authored deck exists now; add what the worn gear's grantedCards lend (owner 2026-10-19).
    if (configured)
    {
        Loadout.reconcileGrantedCards(registries, run);
        const starterArtRank = gameContent(run, 'starterDeck')?.weaponArtRank;
        if (starterArtRank === 1 && gameModule(run, 'progression')?.cardRanks === true)
        {
            for (const card of run.deck)
            {
                if (
                    card.equipmentRole === 'weaponArt'
                    && registries.cards.get(card.cardId).rarity === 'rare'
                )
                {
                    card.rank = starterArtRank;
                }
            }
        }
    }
    // The growth chain binds from birth: a starting relic carrying a
    // balance.flaskGrowth row grows the maximum before the first node.
    syncFlaskGrowth(registries, run);
    // The cards the run BEGAN with (the deck editor never tags these REWARD; owner, 2026-11-18). A card id, not an instance,
    // so a later copy of a starter stays a starter.
    run.starterCardIds = [
        ...new Set(
            run.deck.filter((card) => !card.grantedBy && !card.equipmentRole).map((card) =>
                card.cardId
            ),
        ),
    ];
    // The projection, LAST: stampDeck and orderStartingDeck have just composed
    // the opening deck, and the collection is a copy of that deck.
    syncZones(run);
    StampFeatureModelVersions(run, featureCatalog);
    closeLedger(run);
    return run;
}

function derivedOptions(registries, extra = {})
{
    const statLayer = (layer) =>
    {
        if (!layer || typeof layer !== 'object')
        {
            return layer;
        }
        const { equipmentProfiles, ...stats } = layer;
        return stats;
    };
    return {
        ...extra,
        modeModifiers: statLayer(extra.modeModifiers),
        runModifiers: Array.isArray(extra.runModifiers)
            ? extra.runModifiers.map(statLayer)
            : statLayer(extra.runModifiers),
        explicitOverride: statLayer(extra.explicitOverride),
        authority: 'host',
        attributeIds: registries.attributes.ids(),
        classFields: ['maxHp', 'maxMana'],
        damageSchools: DAMAGE_SCHOOLS,
    };
}

/**
 * Resolve the host-owned rule snapshot into the run's authoritative outputs.
 * Existing current pools preserve their deficit during the one legacy
 * migration. Once a snapshot exists, restores validate and trust the persisted
 * outputs so a later content edit cannot rewrite a climb in progress.
 */
/** The character level a run's pools are derived at (plan phase 6): 1 for a run whose ledger is absent. */
export function characterLevelOf(run)
{
    const row = run && run.level;
    return row && Number.isInteger(row.level) && row.level >= 1 ? row.level : 1;
}

/** Phase: the inputs every initializeRunDerivedStats phase reads (and the run's equipment-profile snapshot). */
function derivedStatContext(run, registries, snapshot, derivedStatOptions)
{
    const modeProfiles = run.attributeModeSnapshot && run.attributeModeSnapshot.equipmentProfiles;
    const effectiveAttributes = gameProfileEffectiveAttributes(
        registries,
        run,
        effectiveAshenBlightAttributes(run),
    );
    const blightStaminaPenalty = run.combatExpansionVersion === 2
        ? ashenBlightBonuses(run).maxStaminaPenalty
        : 0;
    // THE CREATION SCALE NO LONGER TOUCHES A DERIVED ROW (owner, 2026-09-21).
    // A smaller starting pool used to multiply every `pointsPerTier` by the
    // ratio, which is the same as handing each formula an inflated attribute:
    // 12 points on the authored 35-point scale meant CON 1 bought the HP of CON
    // 2.92. The row now reads the attribute the sheet shows — `base +
    // gainPerTier × floor(attribute ÷ pointsPerTier)` — and a pool worth fewer
    // points buys fewer pools, which is what a smaller pool means. Runs already
    // carrying a scaled snapshot keep it: a climb is priced by the rules it was
    // born under, and `existing` below is still the authority.
    const modeModifiers = modeProfiles
        ? { ...(derivedStatOptions.modeModifiers || {}), equipmentProfiles: modeProfiles }
        : derivedStatOptions.modeModifiers;
    const effectiveDerivedStatOptions = { ...derivedStatOptions, modeModifiers };
    const existing = snapshot || run.derivedStatRuleSnapshot;
    const classDef = registries.classes.get(run.class);
    const liveEquipmentMods = run.loadout
        ? Loadout.runMods(registries, run.loadout, run.class, run)
        : null;
    run.equipmentProfileRuleSnapshot = run.equipmentProfileRuleSnapshot
        ? Loadout.restoreEquipmentProfileRuleSnapshot(run.equipmentProfileRuleSnapshot, registries)
        : Loadout.createEquipmentProfileRuleSnapshot(registries, effectiveDerivedStatOptions);
    const currentRuleset = registries.derivedStatRules.rulesetVersion;
    // Ruleset 3 was the first fully persisted, host-owned snapshot. Preserve it
    // exactly across later balance tables; versions 1/2 remain migration inputs.
    const existingIsCurrent = existing && existing.rulesetVersion >= 3
        && existing.rulesetVersion <= currentRuleset;
    let restoredExisting = null;
    if (existing)
    {
        restoredExisting = restoreDerivedStatRuleSnapshot(
            existing,
            derivedOptions(registries, effectiveDerivedStatOptions),
        );
    }
    return {
        effectiveAttributes,
        blightStaminaPenalty,
        effectiveDerivedStatOptions,
        existingIsCurrent,
        restoredExisting,
        classDef,
        liveEquipmentMods,
    };
}

/** Phase: equipment pool bonuses and deficits, inferred once for saves that predate them. */
function inferEquipmentPools(run, ctx)
{
    const { effectiveAttributes, classDef, restoredExisting, liveEquipmentMods } = ctx;
    // Schema v4 and older persisted the resulting pools but not the equipment
    // contribution that produced them. Infer that contribution once from the
    // run's own immutable rule snapshot. A later content edit therefore cannot
    // rebalance or archive a climb merely because its active piece gained a mod.
    if (!run.equipmentPoolBonuses)
    {
        const inferred = Object.fromEntries(
            Loadout.EQUIPMENT_POOL_FIELDS.map((
                field,
            ) => [field, liveEquipmentMods ? liveEquipmentMods[field] : 0]),
        );
        if (restoredExisting)
        {
            const statFor = { maxHp: 'hp', maxMana: 'mana', maxStamina: 'stamina' };
            for (const maxField of Loadout.EQUIPMENT_POOL_FIELDS)
            {
                const persistedMax = run[maxField];
                const adjustment = maxField === 'maxHp' ? run.maxHpAdjustment : 0;
                if (!Number.isFinite(persistedMax) || !Number.isInteger(adjustment))
                {
                    continue;
                }
                const derived = deriveStat(restoredExisting.rules, statFor[maxField], {
                    attributes: effectiveAttributes,
                    classDef,
                    level: characterLevelOf(run),
                }).value;
                inferred[maxField] = persistedMax - derived - adjustment;
            }
        }
        run.equipmentPoolBonuses = inferred;
        note(run, {
            kind: 'heal',
            site: 'state.js:initializeRunDerivedStats',
            field: 'equipmentPoolBonuses',
            was: undefined,
            now: { ...inferred },
            why: 'absent in the save: inferred once from persisted maxima and the run-owned derived-stat snapshot, so live equipment content cannot rewrite the climb',
        });
    }
    for (const field of Loadout.EQUIPMENT_POOL_FIELDS)
    {
        if (!Number.isInteger(run.equipmentPoolBonuses[field]))
        {
            throw new Error(`Persisted equipmentPoolBonuses.${field} must be an integer`);
        }
    }
    const hpEquipmentBonus = run.equipmentPoolBonuses.maxHp;
    const equipmentDeficitsAbsent = !run.equipmentPoolDeficits;
    if (equipmentDeficitsAbsent)
    {
        run.equipmentPoolDeficits = {
            hp: Number.isFinite(run.maxHp) && Number.isFinite(run.hp)
                ? Math.max(0, run.maxHp - run.hp)
                : 0,
            mana: Number.isFinite(run.maxMana) && Number.isFinite(run.mana)
                ? Math.max(0, run.maxMana - run.mana)
                : 0,
            stamina: Number.isFinite(run.maxStamina) && Number.isFinite(run.stamina)
                ? Math.max(0, run.maxStamina - run.stamina)
                : 0,
        };
        note(run, {
            kind: 'heal',
            site: 'state.js:initializeRunDerivedStats',
            field: 'equipmentPoolDeficits',
            was: undefined,
            now: { ...run.equipmentPoolDeficits },
            why: 'absent in the save: captured from the persisted current/max pools so shrinking equipment cannot erase spent resource debt',
        });
    }
    for (const field of ['hp', 'mana', 'stamina'])
    {
        if (
            !Number.isInteger(run.equipmentPoolDeficits[field])
            || run.equipmentPoolDeficits[field] < 0
        )
        {
            throw new Error(
                `Persisted equipmentPoolDeficits.${field} must be a non-negative integer`,
            );
        }
    }
    return { hpEquipmentBonus, equipmentDeficitsAbsent };
}

/** Phase: the permanent max-HP residual, inferred once for saves that predate it. */
function inferMaxHpAdjustment(run, ctx, hpEquipmentBonus)
{
    const { effectiveAttributes, classDef, restoredExisting } = ctx;
    // Schema v3 and older had no explanation for permanent max-HP reductions.
    // Infer the exact residual once from the old authoritative rule plus current
    // equipment. This preserves event curses instead of healing them away when
    // D22 changes the base formula.
    if (run.maxHpAdjustment === undefined)
    {
        if (restoredExisting && Number.isFinite(run.maxHp))
        {
            const oldDerivedHp = deriveStat(restoredExisting.rules, 'hp', {
                attributes: effectiveAttributes,
                classDef,
                level: characterLevelOf(run),
            }).value;
            run.maxHpAdjustment = run.maxHp - (oldDerivedHp + hpEquipmentBonus);
        }
        else
        {
            run.maxHpAdjustment = 0;
        }
        note(run, {
            kind: 'heal',
            site: 'state.js:initializeRunDerivedStats',
            field: 'maxHpAdjustment',
            was: undefined,
            now: run.maxHpAdjustment,
            why: restoredExisting
                ? 'absent in the save: the permanent max-HP residual was INFERRED once from the old rule plus current equipment, so an event curse survives a formula change'
                : 'absent in the save and no old rule to infer from: assumed 0, i.e. this run is treated as never having been cursed',
        });
    }
    if (!Number.isInteger(run.maxHpAdjustment))
    {
        throw new Error(
            `Persisted maxHpAdjustment must be an integer (got ${
                JSON.stringify(run.maxHpAdjustment)
            })`,
        );
    }
}

/** Phase: persisted pools checked against the run's own derived-stat snapshot. */
function validateDerivedSnapshot(run, ctx, hpEquipmentBonus)
{
    const {
        effectiveAttributes,
        blightStaminaPenalty,
        existingIsCurrent,
        restoredExisting,
        classDef,
    } = ctx;
    if (existingIsCurrent && run.derivedStatRuleSnapshot)
    {
        const restored = restoredExisting;
        const expectedByKey = [
            ['maxMana', 'mana'],
            ['maxStamina', 'stamina'],
            ['energyMax', 'energy'],
            ['drawPerTurn', 'draw'],
        ];
        for (const [key, statId] of expectedByKey)
        {
            const value = run[key];
            if (!Number.isInteger(value) || value < 0)
            {
                throw new Error(
                    `Persisted ${key} must be a non-negative integer under its derived-stat snapshot`,
                );
            }
            const sharedStamina = run.combatExpansionVersion === 2 && key === 'energyMax';
            const equipmentBonus = key === 'maxMana'
                ? run.equipmentPoolBonuses.maxMana
                : key === 'maxStamina' || sharedStamina
                ? run.equipmentPoolBonuses.maxStamina
                : 0;
            const expected = Math.max(
                0,
                deriveStat(restored.rules, sharedStamina ? 'stamina' : statId, {
                    attributes: effectiveAttributes,
                    classDef,
                    level: characterLevelOf(run),
                }).value + equipmentBonus
                    - (['maxStamina', 'energyMax'].includes(key) ? blightStaminaPenalty : 0),
            );
            if (value !== expected)
            {
                throw new Error(
                    `Persisted ${key} ${value} contradicts derived-stat snapshot value ${expected}`,
                );
            }
        }
        // MAX-HP HOME 1 of 3 (the validating one). Same formula as home 2 below and
        // home 3 in loadout.js:reconcileRunLoadoutHp. Deliberately NOT collapsed
        // this act — the ruling is visibility first, because you cannot safely
        // collapse what you cannot watch drift. It states its number so a tool can
        // compare the three instead of trusting that they agree.
        const expectedMaxHp = Math.max(
            1,
            deriveStat(restored.rules, 'hp', {
                attributes: effectiveAttributes,
                classDef,
                level: characterLevelOf(run),
            }).value
                + hpEquipmentBonus + run.maxHpAdjustment,
        );
        note(run, {
            kind: 'compute',
            site: 'state.js:initializeRunDerivedStats(validate)',
            field: 'maxHp',
            was: run.maxHp,
            now: expectedMaxHp,
            why: 'max-HP home 1 of 3 — derived + equipment + adjustment, checked against the persisted value',
        });
        if (run.maxHp !== expectedMaxHp)
        {
            throw new Error(
                `Persisted maxHp ${run.maxHp} contradicts derived-stat snapshot/equipment/adjustment value ${expectedMaxHp}`,
            );
        }
        const stampedDamage = restored.relicModifiers && restored.relicModifiers.damageBySchoolAdd
            || Object.fromEntries(DAMAGE_SCHOOLS.map((school) => [school, 0]));
        if (run.damageBySchoolAdd === undefined)
        {
            run.damageBySchoolAdd = structuredClone(stampedDamage);
        }
        for (const school of DAMAGE_SCHOOLS)
        {
            if (run.damageBySchoolAdd[school] !== (stampedDamage[school] || 0))
            {
                throw new Error(
                    `Persisted damageBySchoolAdd.${school} contradicts host relic snapshot`,
                );
            }
        }
    }
}

/** Phase: the host derived-stat receipt (tier-size resolution folded into the relic modifier receipt). */
function resolveDerivedReceipt(run, registries, ctx)
{
    const {
        effectiveAttributes,
        effectiveDerivedStatOptions,
        existingIsCurrent,
        restoredExisting,
        classDef,
    } = ctx;
    // v1 carried class-authored 40/60/80 Mana pools. It is readable so its
    // current/max ratio can be migrated, but it is never retained as authority.
    // THE HOST'S RESOLVED TIER SIZE, HANDED TO THE RECEIPT THAT HAS TO FOLD INTO
    // IT. A relic `resource.attributeTier` row that states no `pointsPerTier`
    // inherits the rule it folds into, and this is where "the rule" is known: the
    // authored table plus whatever override layer this run is being born with
    // (Constantine's Settings → Advanced tier dial). Resolved twice — once here
    // for the granularity, once inside the snapshot for the numbers — because a
    // receipt computed at one granularity and folded at another is the silent
    // wrong answer Law 0 clause 5 is about.
    const hostRules = resolveDerivedStatRules(
        registries.derivedStatRules,
        derivedOptions(registries, effectiveDerivedStatOptions),
    );
    const tierSizes = Object.fromEntries(
        // The granularity a relic term has to match is the row's points-per-
        // increase divided by the weight it puts on its one attribute, which is the
        // same number `pointsPerTier` used to be for a single-stat row.
        Object.entries(hostRules.rules).map(([id, r]) => [id, ruleTierSize(r)]),
    );
    const relicModifierReceipt = resolveRelicModifiers(registries, run.relics, {
        attributes: effectiveAttributes,
        tierSizes,
    });
    const receipt = existingIsCurrent
        ? restoredExisting
        : createDerivedStatRuleSnapshot(registries.derivedStatRules, {
            ...derivedOptions(registries, effectiveDerivedStatOptions),
            classDef,
            relicModifierReceipt,
        });
    return receipt;
}

/** Phase: write the derived maxima onto the run and carry (or reset) the current pools. */
function applyDerivedPools(
    run,
    receipt,
    ctx,
    hpEquipmentBonus,
    equipmentDeficitsAbsent,
    preserveDeficits,
)
{
    const { effectiveAttributes, blightStaminaPenalty, classDef } = ctx;
    const rules = receipt.rules;
    const hp = deriveStat(rules, 'hp', {
        attributes: effectiveAttributes,
        classDef,
        level: characterLevelOf(run),
    });
    const mana = deriveStat(rules, 'mana', {
        attributes: effectiveAttributes,
        classDef,
        level: characterLevelOf(run),
    });
    const stamina = deriveStat(rules, 'stamina', {
        attributes: effectiveAttributes,
        classDef,
        level: characterLevelOf(run),
    });
    const energy = deriveStat(rules, 'energy', {
        attributes: effectiveAttributes,
        classDef,
        level: characterLevelOf(run),
    });
    const draw = deriveStat(rules, 'draw', {
        attributes: effectiveAttributes,
        classDef,
        level: characterLevelOf(run),
    });

    const oldHpMax = run.maxHp;
    const oldHp = run.hp;
    const oldManaMax = run.maxMana;
    const oldMana = run.mana;
    run.derivedStatRuleSnapshot = structuredClone(receipt);
    // MAX-HP HOME 2 of 3 (the deriving one), and the SECOND writer at run
    // creation — it replaces the classDef+equipment value createRunState set two
    // dozen lines up, with nothing but call order deciding which wins.
    const derivedMaxHp = Math.max(1, hp.value + hpEquipmentBonus + run.maxHpAdjustment);
    note(run, {
        kind: 'overwrite',
        site: 'state.js:initializeRunDerivedStats(derive)',
        field: 'maxHp',
        was: oldHpMax,
        now: derivedMaxHp,
        why: 'max-HP home 2 of 3 — the host derived-stat rules replace whatever was in the field, at birth and at the load door alike',
    });
    run.maxHp = derivedMaxHp;
    run.maxMana = Math.max(0, mana.value + run.equipmentPoolBonuses.maxMana);
    run.maxStamina = Math.max(
        0,
        stamina.value + run.equipmentPoolBonuses.maxStamina - blightStaminaPenalty,
    );
    run.energyMax = run.combatExpansionVersion === 2 ? run.maxStamina : energy.value;
    run.drawPerTurn = draw.value;
    run.damageBySchoolAdd = structuredClone(
        receipt.relicModifiers && receipt.relicModifiers.damageBySchoolAdd
            || Object.fromEntries(DAMAGE_SCHOOLS.map((school) => [school, 0])),
    );
    if (preserveDeficits && Number.isFinite(oldHpMax) && Number.isFinite(oldHp))
    {
        run.hp = Math.max(0, run.maxHp - Math.max(0, oldHpMax - oldHp));
        note(run, {
            kind: 'overwrite',
            site: 'state.js:initializeRunDerivedStats(pools)',
            field: 'hp',
            was: oldHp,
            now: run.hp,
            why: `the vessel moved ${oldHpMax} -> ${run.maxHp}; the ABSOLUTE deficit (${
                Math.max(0, oldHpMax - oldHp)
            }) is the player's and was carried`,
        });
    }
    else
    {
        note(run, {
            kind: preserveDeficits ? 'write' : 'overwrite',
            site: 'state.js:initializeRunDerivedStats(pools)',
            field: 'hp',
            was: oldHp,
            now: run.maxHp,
            why: preserveDeficits
                ? 'no prior pool to carry a deficit from — filled to the new maximum'
                : 'preserveDeficits=false (a run being BORN, not restored): filled to the maximum. On a restore this would be healing a wound away, which is the friendliest way to lose a climb',
        });
        run.hp = run.maxHp;
    }
    if (
        preserveDeficits && Number.isFinite(oldManaMax) && oldManaMax > 0
        && Number.isFinite(oldMana)
    )
    {
        const legacyRatio = Math.max(0, Math.min(1, oldMana / oldManaMax));
        run.mana = Math.max(0, Math.min(run.maxMana, Math.round(legacyRatio * run.maxMana)));
    }
    else
    {
        run.mana = run.maxMana;
    }
    run.stamina = run.maxStamina;
    if (equipmentDeficitsAbsent)
    {
        run.equipmentPoolDeficits = {
            hp: Math.max(0, run.maxHp - run.hp),
            mana: Math.max(0, run.maxMana - run.mana),
            stamina: Math.max(0, run.maxStamina - run.stamina),
        };
    }
}

export function initializeRunDerivedStats(run, registries, {
    snapshot = undefined,
    derivedStatOptions = {},
    preserveDeficits = true,
} = {})
{
    const ctx = derivedStatContext(run, registries, snapshot, derivedStatOptions);
    const { existingIsCurrent } = ctx;

    const { hpEquipmentBonus, equipmentDeficitsAbsent } = inferEquipmentPools(run, ctx);

    inferMaxHpAdjustment(run, ctx, hpEquipmentBonus);

    validateDerivedSnapshot(run, ctx, hpEquipmentBonus);
    if (
        existingIsCurrent && run.derivedStatRuleSnapshot
        && run.maxHp !== undefined && run.hp !== undefined
        && run.maxMana !== undefined && run.mana !== undefined
        && run.maxStamina !== undefined && run.stamina !== undefined
        && run.energyMax !== undefined && run.drawPerTurn !== undefined
    )
    {
        return run;
    }

    const receipt = resolveDerivedReceipt(run, registries, ctx);
    applyDerivedPools(
        run,
        receipt,
        ctx,
        hpEquipmentBonus,
        equipmentDeficitsAbsent,
        preserveDeficits,
    );
    return run;
}

/**
 * The persisted run shape, declared once (SPEC §3.12). Keeps the save contract
 * data-driven instead of implied by whatever createRunState happens to set, and
 * gives deserializeRun something to check so a parseable-but-malformed save is
 * refused at load (→ save.js archives it) rather than crashing mid-run.
 *
 * `nullable` fields are legitimately null before their first use. Unlisted keys
 * are allowed through untouched — this is a floor, not a whitelist.
 */
export const RUN_SHAPE = [
    // Feature model versions above 1 (model/features/featureMigrations.js); absent means 1.
    { key: 'featureModelVersions', type: 'object', optional: true },
    { key: 'collectedCardIds', type: 'array', optional: true },
    { key: 'starterCardIds', type: 'array', optional: true },
    { key: 'deckEditorOrder', type: 'object', optional: true },
    { key: 'gameProfile', type: 'object', optional: true },
    { key: 'rangePolicy', type: 'object', optional: true },
    // Weakness discovery (SPEC 5.3): { enemyId: ['piercing:damage'] }, set when the player triggers an enemy's weakness.
    { key: 'weaknessDiscovery', type: 'object', optional: true },
    { key: 'runId', type: 'string', optional: true },
    { key: 'gameProfileRestVisits', type: 'object', optional: true },
    // The upgrade offer counter (upgradeOffer.js): each upgrade source a run enters takes the next number.
    { key: 'upgradeOfferSerial', type: 'number', optional: true },
    { key: 'rewardOfferHistory', type: 'object', optional: true },
    // Owner 2026-11-20: one-time card copies a copy relic queued (model/cardCopyService.js); absent means none waiting.
    { key: 'pendingCardCopies', type: 'number', optional: true },
    // How many cards the run has paid a trader to remove (model/cardRemovalService.js); absent means none.
    { key: 'removesPurchased', type: 'number', optional: true },
    { key: 'contentVersion', type: 'string' },
    { key: 'seed', type: 'number' },
    { key: 'streamCounters', type: 'object' },
    { key: 'class', type: 'string' },
    { key: 'startingKitId', type: 'string' },
    { key: 'startingKitSnapshot', type: 'object' },
    // The profile hash a re-pinned run's starting kit was born on; the kit is not checked again.
    { key: 'startingKitProfileHash', type: 'string', optional: true },
    // Optional as a pair only so pre-attribute saves can migrate as one block.
    { key: 'attributeMode', type: 'string', optional: true },
    { key: 'attributeModeSnapshot', type: 'object', optional: true },
    { key: 'attributes', type: 'object', optional: true },
    // Optional so a run saved before shrine levelling existed still loads: absent
    // reads as zero levels bought, which is what such a run is. `levelPoints` is
    // additionally absent from e05be89's saves, where it is exactly `levelUps` —
    // that build had one possible level value (attributes.js).
    { key: 'levelUps', type: 'number', optional: true },
    { key: 'levelPoints', type: 'number', optional: true },
    // Attribute points a skill level's pick granted (SPEC §13.4o), absent at 0.
    { key: 'skillAttributePoints', type: 'number', optional: true },
    // Which track's pick granted which attribute point (SPEC §13.4o, D13a).
    { key: 'skillAttributeGrants', type: 'object', optional: true },
    // Retired (skill feats are gone): an old save may still carry `skillFeats`; it loads, nothing reads it.
    { key: 'skillFeats', type: 'array', optional: true },
    // Plan phase 6. Required at schema 10; a preXpLevels save (≤ 9) is filled
    // at the migration door from its bought levels, with nothing waiting.
    { key: 'level', type: 'object' },
    // Optional only for the one pre-derived migration at the load door.
    { key: 'derivedStatRuleSnapshot', type: 'object', optional: true },
    { key: 'equipmentProfileRuleSnapshot', type: 'object', optional: true },
    // Optional only for runs saved before the quota was written down; stampDeck
    // falls back to counting a run's own deck for exactly those.
    { key: 'equipmentAttackSlotCount', type: 'number', optional: true },
    { key: 'removedAttackSlotIds', type: 'array', optional: true },
    // A Sealed/Draft run held to the dealt-deck rule (model/cardRemoval.js
    // POOL_DECK_RULE). Absent on every Standard run. Schema 20 is the bump that
    // brought it: a pool save from schema 19 or older has none, and the load
    // door heals it once and marks it; a schema-20 pool save without it is
    // refused (engine/save.js). The bump is what makes a schema-19 build refuse
    // and preserve a schema-20 pool save instead of re-dealing it the
    // equipment's cards (Codex review on #1479).
    { key: 'poolDeckRule', type: 'number', optional: true },
    { key: 'floor', type: 'number' },
    { key: 'actNumber', type: 'number' },
    // SPEC §13.4: the seats this run climbs, in order; `actNumber` is the tier
    // and `seatOrder[tier - 1]` the seat. Required at schema 6; a pre-§13 save
    // gets the default order at the load door (save.js), never here — this file
    // has no registries and may not spell a seat id (DEVELOPER.md rule 1).
    { key: 'seatOrder', type: 'array' },
    { key: 'hp', type: 'number' },
    { key: 'maxHp', type: 'number' },
    { key: 'maxHpAdjustment', type: 'number' },
    { key: 'equipmentPoolBonuses', type: 'object' },
    { key: 'equipmentPoolDeficits', type: 'object' },
    // Optional only for save compatibility. save.js migrates a pre-mana run to
    // its class-authored full pool before handing it to the game.
    { key: 'mana', type: 'number', optional: true },
    { key: 'maxMana', type: 'number', optional: true },
    { key: 'stamina', type: 'number', optional: true },
    { key: 'maxStamina', type: 'number', optional: true },
    { key: 'energyMax', type: 'number', optional: true },
    { key: 'drawPerTurn', type: 'number', optional: true },
    { key: 'cinders', type: 'number' },
    { key: 'smithingStones', type: 'number', optional: true },
    // Refined Smithing Stones (SPEC §15.3, the §14.4 refined stone). Required
    // at schema 13; a preRefinedStones save (≤ 12) is filled with 0 at the
    // migration door.
    { key: 'smithingStonesRefined', type: 'number' },
    { key: 'itemUpgradeLevels', type: 'object', optional: true },
    // The Blacksmith's item work (W25 steps 4-6; model/itemPicks.js): the options picked per item, a weapon's category
    // after a category change, ranks raised, properties rolled. Absent means none done, so no migration is needed.
    { key: 'itemUpgradePicks', type: 'object', optional: true },
    { key: 'itemCategories', type: 'object', optional: true },
    { key: 'itemRanks', type: 'object', optional: true },
    { key: 'itemProps', type: 'object', optional: true },
    // The odd-level class bonus (model/classLevelBonus.js) is paid only to a run born with it (1); a run saved
    // before it existed has no field and keeps the pools its snapshot validated, so it loads unchanged.
    { key: 'classLevelBonusVersion', type: 'number', optional: true },
    { key: 'levelRewardRuleSnapshot', type: 'object', optional: true },
    { key: 'armamentLevels', type: 'object', optional: true },
    { key: 'smithingRewardClaims', type: 'array', optional: true },
    { key: 'lastSmithingReceipt', type: 'object', optional: true },
    // Card mounts (owner ruling, 2026-09-03): what a smith has done to the
    // mounts on the run's items, the last such transaction, and a counter that
    // keeps extracted-card instance ids unique. All optional — absent means
    // untouched — so no migration has to invent them.
    { key: 'itemMounts', type: 'object', optional: true },
    { key: 'lastMountReceipt', type: 'object', optional: true },
    { key: 'mountTransactions', type: 'number', optional: true },
    { key: 'pendingReward', type: 'object', optional: true },
    { key: 'deferredProgression', type: 'object', optional: true },
    { key: 'deck', type: 'array' },
    { key: 'relics', type: 'array' },
    { key: 'damageBySchoolAdd', type: 'object' },
    { key: 'flasks', type: 'array' },
    { key: 'history', type: 'array' },
    { key: 'modifiers', type: 'array' },
    // Optional so a run saved before equipment existed still loads; save.js
    // heals it with a fresh loadout rather than refusing the save.
    { key: 'loadout', type: 'object', optional: true },
    // The Armoury's remembered Equip destination per item (docs/ARMOURY-LAYOUT-BRIEF.md,
    // Armaments List). A UI preference only: older saves need no default or schema bump.
    { key: 'equipmentSlotChoices', type: 'object', optional: true },
    // Plan phase 3a. Required at schema 7; a preZones save (≤ 6) is filled at
    // the migration door from the four legacy fields, no registries needed.
    { key: 'zones', type: 'object' },
    { key: 'collection', type: 'array' },
    // Plan phase 5b. Required at schema 9; a preCoreTags save (≤ 8) is filled
    // with no picks at the migration door.
    { key: 'coreTags', type: 'array' },
    // Retired (boons/feats are gone): an old save may still carry `feats`; it loads, nothing reads it.
    { key: 'feats', type: 'array', optional: true },
    // Plan phase 5c: the item types in hand as each boss fell, for the
    // bossWithGroup unlock; optional, written at the boss door.
    { key: 'bossGroups', type: 'object', optional: true },
    // Plan phase 4a. Required at schema 8; a preSkills save (≤ 7) is filled
    // with the empty ledger at the migration door.
    { key: 'skills', type: 'object' },
    { key: 'pendingFinish', type: 'object', optional: true },
    { key: 'quickStart', type: 'boolean', optional: true },
    // SPEC §14.1. Required at schema 11: the owned cards the deck editor took out
    // of the deck. A preSideboard save (≤ 10) is filled with none at the
    // migration door. `editMintCounter` keeps minted basics' instance ids unique;
    // absent means none minted.
    { key: 'sideboard', type: 'array' },
    { key: 'editMintCounter', type: 'number', optional: true },
    // SPEC §14.3. Required at schema 15: the owned, uninstalled sigils and the
    // sigil slots cut into items (sigilInventoryProblems). A preSigils save
    // (≤ 14) is filled with [] and {} at the migration door.
    { key: 'sigils', type: 'array' },
    { key: 'sigilSlots', type: 'object' },
    // SPEC §14.3. Required at schema 16: the consumables carried and the
    // companions travelling (consumablesProblems, companionsProblems). A
    // preConsumables save (≤ 15) is filled with {} and [] at the migration door.
    { key: 'consumables', type: 'object' },
    { key: 'companions', type: 'array' },
    // SPEC §14.5. Required at schema 18: the training pool a respec fills and
    // redistribute spends, a whole number of at least 0. A preTrainingPool save
    // (≤ 17) is filled with 0 at the migration door.
    { key: 'trainingPool', type: 'number' },
    // SPEC §15.4. Required at schema 19: the attuned legendaries, a subset of
    // `sigils` (attunedSigilProblems). A preAttunedSigils save (≤ 18) is filled
    // with [] at the migration door.
    { key: 'attunedSigils', type: 'array' },
    // SPEC §14.2. The open shop visit's stock, null between visits. Since
    // schema 14 it carries `kind` and `offerings` (shopStockProblems); a
    // preShopKinds save (≤ 13) is read as a market at the migration door.
    { key: 'shopStock', type: 'object', optional: true, nullable: true },
    { key: 'seedString', type: 'string', nullable: true },
    { key: 'savedAt', type: 'string', optional: true }, // ISO time of the last landed save (W1l–W1r)
    { key: 'mapNodeId', type: 'string', nullable: true },
    { key: 'mapGraph', type: 'object', nullable: true },
    // Classic-map rest re-entry record (restRevisit.js); absent when none.
    { key: 'restRevisit', type: 'object', optional: true, nullable: true },
    // Optional, backward-compatible presentation state. It is owned by the run
    // rather than Settings because the ladder and pan are live choices for this
    // climb; Settings only supplies the default when this field is absent.
    { key: 'mapView', type: 'object', optional: true, nullable: true },
    // The painted ground under the node the player last travelled to (map.js),
    // so the fight there shows it. Decorative; absent on older saves.
    { key: 'mapTerrain', type: 'object', optional: true, nullable: true },
    { key: 'combatEntered', type: 'object', nullable: true },
];

// ---------------------------------------------------------------------------
// Zones (plan phase 3a) — the character as cards in zones, projected
// ---------------------------------------------------------------------------

// The zone map and the projection live in zones.js (a leaf) since phase 3b,
// so the figure composer and the slot table's door read the same map this
// run does. Re-exported here for the readers that learned them at 3a.
export { WORN_ZONE_SLOTS, WORN_SLOT_IDS, HAND_SLOT_IDS, projectZones };

/**
 * syncZones(run) → true if the projection changed what the run carried.
 *
 * The ONE writer of `zones` and `collection`. Called at createRunState, in
 * serializeRun (so what is written is what the legacy fields say at that
 * moment, whatever a writer did between), at the migration door, at the end
 * of the load door that heals and re-stamps after the migration (save.js
 * loadRun). Until phase 3b, nothing else may write these two fields.
 */
export function syncZones(run)
{
    recordCollectedCards(run);
    const next = projectZones(run);
    const changed = JSON.stringify({ z: run.zones, c: run.collection })
        !== JSON.stringify({ z: next.zones, c: next.collection });
    // Write only on change: a save whose projection is current serializes the
    // very object it was handed, byte for byte (tests hold JSON.stringify(run)
    // equal across a save — the projection may not move a key or a reference).
    if (changed)
    {
        run.zones = next.zones;
        run.collection = next.collection;
    }
    return changed;
}

/** The shape of a zone map, refused row by row. */
export function zonesProblems(zones)
{
    const problems = [];
    if (!typeOk(zones, 'object'))
    {
        return ['zones must be an object'];
    }
    const idOrNullOk = (v) => v === null || (typeof v === 'string' && v.length > 0);
    if (!idOrNullOk(zones.core))
    {
        problems.push('zones.core must be an id or null');
    }
    if (!typeOk(zones.worn, 'object'))
    {
        problems.push('zones.worn must be an object');
    }
    else
    {
        for (const slot of WORN_ZONE_SLOTS)
        {
            if (!idOrNullOk(zones.worn[slot]))
            {
                problems.push(`zones.worn.${slot} must be an id or null`);
            }
        }
        for (const key of Object.keys(zones.worn))
        {
            if (!WORN_ZONE_SLOTS.includes(key))
            {
                problems.push(
                    `zones.worn.${key} is not a worn slot (slots: ${WORN_ZONE_SLOTS.join(', ')})`,
                );
            }
        }
    }
    if (!typeOk(zones.hands, 'object'))
    {
        problems.push('zones.hands must be an object');
    }
    else
    {
        for (const hand of ['main', 'off'])
        {
            if (!idOrNullOk(zones.hands[hand]))
            {
                problems.push(`zones.hands.${hand} must be an id or null`);
            }
        }
        for (const key of Object.keys(zones.hands))
        {
            if (!['main', 'off'].includes(key))
            {
                problems.push(`zones.hands.${key} is not a hand (main, off)`);
            }
        }
    }
    if (!Array.isArray(zones.passive))
    {
        problems.push('zones.passive must be an array of relic ids');
    }
    else
    {
        zones.passive.forEach((id, i) =>
        {
            if (typeof id !== 'string' || !id)
            {
                problems.push(`zones.passive[${i}] must be a relic id`);
            }
        });
    }
    // The core card's picked tree nodes (plan phase 5b); absent on a projection
    // written before them, an array of node ids since.
    if (zones.coreTags !== undefined)
    {
        if (!Array.isArray(zones.coreTags))
        {
            problems.push('zones.coreTags must be an array of node ids');
        }
        else
        {
            zones.coreTags.forEach((id, i) =>
            {
                if (typeof id !== 'string' || !id)
                {
                    problems.push(`zones.coreTags[${i}] must be a node id`);
                }
            });
        }
    }
    for (const key of Object.keys(zones))
    {
        if (!['core', 'coreTags', 'worn', 'hands', 'passive'].includes(key))
        {
            problems.push(`zones.${key} is not a zone (core, coreTags, worn, hands, passive)`);
        }
    }
    return problems;
}

function typeOk(value, type)
{
    if (type === 'array')
    {
        return Array.isArray(value);
    }
    if (type === 'object')
    {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }
    return typeof value === type; // 'string' | 'number'
}

/** validateRunShape(run) → [] when sound, else a list of human-readable problems.
 *  `legacy` admits v1 saves (pre-starting-kit); `preLedger` admits v1/v2 saves
 *  (pre-capacity-ledger). deserializeRun derives both from schemaVersion. */
/** The draft rows a pending offer carries, keyed as the reward menu keys them (model/rewardplan.js rowKey). */
function pendingDraftRows(pending)
{
    const seen = {};
    const rewards = (pending && pending.rewards) || {};
    const skill = (Array.isArray(rewards.skillDrafts) ? rewards.skillDrafts : [])
        .filter((d) =>
            d && typeof d.skillId === 'string' && Array.isArray(d.cardIds) && d.cardIds.length > 0
        )
        .map((d) => ({
            key: d.offerId
                ? `skillDraft:${d.offerId}`
                : `skillDraft:${d.skillId}:${
                    (seen[`s:${d.skillId}`] = (seen[`s:${d.skillId}`] || 0) + 1) - 1
                }`,
            cardIds: d.cardIds,
            ids: d.choiceIds || d.cardIds,
        }));
    // A class draft (plan phase 5b) picks a tree node, keyed by class and ordinal.
    const cls = (Array.isArray(rewards.classDrafts) ? rewards.classDrafts : [])
        .filter((d) =>
            d && typeof d.classId === 'string' && Array.isArray(d.nodeIds) && d.nodeIds.length > 0
        )
        .map((d) => ({
            key: `classDraft:${d.classId}:${
                (seen[`c:${d.classId}`] = (seen[`c:${d.classId}`] || 0) + 1) - 1
            }`,
            nodeIds: d.nodeIds,
            ids: d.nodeIds,
        }));
    // A level card (SPEC §15.1) picks a card, keyed by its ordinal; its pick is
    // kept in chosenDraftCardIds beside the skill drafts', one map keyed by row.
    const level = (Array.isArray(rewards.levelCards) ? rewards.levelCards : [])
        .filter((d) => d && Array.isArray(d.cardIds) && d.cardIds.length > 0)
        .map((d, i) => ({
            key: `levelCard:${Number.isInteger(d.ordinal) ? d.ordinal : i}`,
            cardIds: d.cardIds,
            ids: d.choiceIds || d.cardIds,
        }));
    const choices = (Array.isArray(rewards.levelChoices) ? rewards.levelChoices : [])
        .filter((d) => d && Array.isArray(d.options) && d.options.length > 0)
        .map((d, i) =>
        {
            const ids = d.options.map((option) => `${option.kind}:${option.id}`);
            return {
                key: `levelChoice:${Number.isInteger(d.ordinal) ? d.ordinal : i}`,
                cardIds: ids,
                ids,
            };
        });
    // A rank-up (SPEC §13.4o) picks an owned card, not one the offer names: its
    // row has a key and no ids, and its pick lives in chosenRankUps.
    const rankUps = (Array.isArray(rewards.skillRankUps) ? rewards.skillRankUps : [])
        .filter((d) => d && typeof d.skillId === 'string' && d.skillId)
        .map((d) => ({
            key: `skillRankUp:${d.skillId}:${
                (seen[`r:${d.skillId}`] = (seen[`r:${d.skillId}`] || 0) + 1) - 1
            }`,
            rankUp: true,
        }));
    // An attribute pick (SPEC §13.4o) chooses among its offered attributes,
    // `attribute:<id>`, its pick kept in chosenDraftCardIds as a level choice's is.
    const attrs = (Array.isArray(rewards.skillAttributes) ? rewards.skillAttributes : [])
        .filter((d) =>
            d && typeof d.skillId === 'string' && Array.isArray(d.attributeIds)
            && d.attributeIds.length > 0
        )
        .map((d) =>
        {
            const ids = d.attributeIds.map((id) => `attribute:${id}`);
            return {
                key: `skillAttribute:${d.skillId}:${
                    (seen[`a:${d.skillId}`] = (seen[`a:${d.skillId}`] || 0) + 1) - 1
                }`,
                cardIds: ids,
                ids,
            };
        });
    // A feat pick (SPEC §13.4o) chooses among its offered feats, `skillFeat:<id>`.
    const feats = (Array.isArray(rewards.skillFeats) ? rewards.skillFeats : [])
        .filter((d) =>
            d && typeof d.skillId === 'string' && Array.isArray(d.featIds) && d.featIds.length > 0
        )
        .map((d) =>
        {
            const ids = d.featIds.map((id) => `skillFeat:${id}`);
            return {
                key: `skillFeat:${d.skillId}:${
                    (seen[`f:${d.skillId}`] = (seen[`f:${d.skillId}`] || 0) + 1) - 1
                }`,
                cardIds: ids,
                ids,
            };
        });
    const milestones = (rewards.classMilestoneRewards || []).map(row => ({
        key: `classMilestone:${row.receiptId}`,
        ids: row.choiceIds || row.options,
        cardIds: row.options,
    }));
    return [...cls, ...skill, ...rankUps, ...attrs, ...feats, ...level, ...choices, ...milestones];
}
const pendingDraftKeys = (pending) => pendingDraftRows(pending).map((d) => d.key);

/**
 * levelProblems(level) → the character ledger's refusals by name (plan phase
 * 6): a level from 1, XP and waiting points whole and never negative.
 */
export function levelProblems(level)
{
    if (!level || typeof level !== 'object' || Array.isArray(level))
    {
        return ['level must be { xp, level, unspentPoints }'];
    }
    const problems = [];
    for (const key of Object.keys(level))
    {
        if (!['xp', 'level', 'unspentPoints', 'pendingRankUps'].includes(key))
        {
            problems.push(`level.${key} is not a field of the level ledger`);
        }
    }
    if (!Number.isInteger(level.level) || level.level < 1)
    {
        problems.push('level.level must be an integer of at least 1');
    }
    for (const key of ['xp', 'unspentPoints'])
    {
        if (!Number.isInteger(level[key]) || level[key] < 0)
        {
            problems.push(`level.${key} must be a non-negative integer`);
        }
    }
    if (
        level.pendingRankUps !== undefined
        && (!Number.isInteger(level.pendingRankUps) || level.pendingRankUps < 0)
    )
    {
        problems.push('level.pendingRankUps must be a non-negative integer');
    }
    return problems;
}

/** Phase: a saved fight snapshot must agree with the run's expanded-combat state. */
function checkExpandedSnapshot(run, problems, snapshot, path, terminal = false)
{
    if (run.combatExpansionVersion !== 2 || !typeOk(snapshot, 'object'))
    {
        return;
    }
    // An absent rangeState is an old active fight; never adopt the run policy here.
    if (
        snapshot.rangeState !== undefined && run.rangePolicy !== undefined
        && Object.keys(RANGE_POLICY_DEFAULTS).some(key =>
            snapshot.rangeState?.policy?.[key] !== run.rangePolicy?.[key]
        )
    )
    {
        problems.push(`${path}.rangeState.policy must match the run`);
    }
    if (snapshot.combatExpansionVersion !== 2)
    {
        problems.push(`${path}.combatExpansionVersion must match the run`);
    }
    if (snapshot.reactionRulesVersion !== run.reactionRulesVersion)
    {
        problems.push(`${path}.reactionRulesVersion must match the run`);
    }
    else if (run.reactionRulesVersion === 2)
    {
        // Core contact policy belongs to the fight: historical active fights keep
        // their whole-root plan, while newly created fights use per-hit contacts.
        // The run still owns every tuning field; snapshot validation separately
        // restricts contactPolicy to the known optional value.
        const localContactPolicy = isConfiguredRun(run)
            && gameModule(run, 'effects')?.fixCoreVersion === 1
            && snapshot.gameProfile?.hash === run.gameProfile.hash
            && snapshot.fixCoreRules?.version === 1 && snapshot.fixCoreRules.enabled === true;
        const tuning = rules =>
        {
            if (!localContactPolicy)
            {
                return rules;
            }
            const { contactPolicy, ...rest } = rules || {};
            return rest;
        };
        if (
            JSON.stringify(tuning(snapshot.reactionRules))
            !== JSON.stringify(tuning(run.reactionRules))
        )
        {
            problems.push(`${path}.reactionRules must match the run`);
        }
    }
    problems.push(
        ...ashenBlightProblems(snapshot.player?.ashenBlight, `${path}.player.ashenBlight`),
    );
    const saved = snapshot.player?.ashenBlight, prior = run.ashenBlight;
    if (
        saved && prior
        && ['payments', 'entries'].some(field =>
            Array.isArray(prior[field]) && Array.isArray(saved[field])
            && prior[field].some((receipt, index) =>
                JSON.stringify(receipt) !== JSON.stringify(saved[field][index])
            )
        )
    )
    {
        problems.push(`${path} cannot roll back accepted Ashen Blight receipts`);
    }
    if (terminal && JSON.stringify(saved) !== JSON.stringify(prior))
    {
        problems.push(`${path} terminal Ashen Blight must match the persisted run`);
    }
}

/** Phase: a saved fight snapshot must agree with the run's enemy-knowledge state. */
function checkKnowledgeSnapshot(run, problems, snapshot, path)
{
    if (!typeOk(snapshot, 'object'))
    {
        return;
    }
    const knowledge = snapshot.enemyKnowledge;
    if (!run.enemyKnowledgeRules)
    {
        // Configured FixCore fights own their cached reads locally. They do not
        // open the legacy run learning/Perception ledger or bank any knowledge.
        // The caller still validates the complete combat snapshot above.
        const battleLocal = isConfiguredRun(run) && run.combatExpansionVersion === 2
            && gameModule(run, 'effects')?.fixCoreVersion === 1
            && snapshot.combatExpansionVersion === 2
            && snapshot.gameProfile?.hash === run.gameProfile.hash
            && snapshot.fixCoreRules?.version === 1 && snapshot.fixCoreRules.enabled === true
            && run.enemyKnowledgeRules === undefined && run.enemyKnowledgeState === undefined
            && knowledge?.bankable === false && knowledge.encounter === null;
        if (battleLocal)
        {
            return;
        }
        if (knowledge !== undefined)
        {
            problems.push(`${path}.enemyKnowledge requires the run's knowledge rules`);
        }
        return;
    }
    if (!knowledge)
    {
        problems.push(`${path}.enemyKnowledge must preserve the run's knowledge state`);
        return;
    }
    if (JSON.stringify(knowledge.rules) !== JSON.stringify(run.enemyKnowledgeRules))
    {
        problems.push(`${path}.enemyKnowledge.rules must match the run`);
    }
    if (
        !run.enemyKnowledgeState?.currentEncounter
        || JSON.stringify(knowledge.encounter)
            !== JSON.stringify(run.enemyKnowledgeState.currentEncounter)
    )
    {
        problems.push(`${path}.enemyKnowledge.encounter must match the run`);
    }
    if (knowledge.bankable !== run.enemyKnowledgeState?.bankable)
    {
        problems.push(`${path}.enemyKnowledge.bankable must match the run`);
    }
    const definitions = [
        ...new Set(
            (Array.isArray(snapshot.enemies) ? snapshot.enemies : []).map(enemy => enemy?.enemyId)
                .filter(id => typeof id === 'string'),
        ),
    ].sort();
    const receiptIds = Array.isArray(knowledge.encounter?.enemyIds)
        ? knowledge.encounter.enemyIds
        : [];
    if (JSON.stringify(definitions) !== JSON.stringify([...receiptIds].sort()))
    {
        problems.push(
            `${path}.enemyKnowledge.encounter must identify the combat's enemy definitions`,
        );
    }
}

/** Phase: the pinned profile, defeat notice and expanded-combat rule fields. */
function checkProfileAndCombatRules(run, problems)
{
    if (run.gameProfile)
    {
        try
        {
            validateResolvedGameProfile(run.gameProfile);
        }
        catch (error)
        {
            problems.push(`gameProfile: ${error.message}`);
        }
        if (typeof run.runId !== 'string' || !run.runId)
        {
            problems.push('Configured run requires a durable runId');
        }
    }
    else if (run.runId || run.gameProfileRestVisits)
    {
        problems.push('Profile-owned fields require a pinned gameProfile');
    }
    // Upgrade offer keys (upgradeOffer.js): the run's counter and each source's key are positive integers, never past the counter.
    problems.push(...OfferKeyProblems(run.upgradeOfferSerial, 'upgradeOfferSerial'));
    const offerKeyed = [
        ['shopStock', run.shopStock],
        ['gameProfilePendingReward', run.gameProfilePendingReward],
        ...Object.entries(run.gameProfileRestVisits || {}).map((
            [id, visit],
        ) => [`gameProfileRestVisits.${id}`, visit]),
    ];
    for (const [path, record] of offerKeyed)
    {
        if (!record || typeof record !== 'object' || record.offerKey === undefined)
        {
            continue;
        }
        problems.push(...OfferKeyProblems(record.offerKey, `${path}.offerKey`));
        if (
            Number.isSafeInteger(record.offerKey)
            && !(record.offerKey <= (run.upgradeOfferSerial || 0))
        )
        {
            problems.push(`${path}.offerKey must not exceed upgradeOfferSerial`);
        }
    }
    // Defeat summaries may acknowledge earned XP, but never open spoils or
    // resume combat. The acknowledgement itself is persisted before finishing.
    if (run.gameProfilePendingReward?.after === 'defeat')
    {
        const pending = run.gameProfilePendingReward;
        if (
            !isConfiguredRun(run) || pending.noticeOnly !== true || pending.source !== 'combat'
            || pending.levelOffers !== 0
        )
        {
            problems.push(
                'Defeat progression requires a configured combat notice without reward offers',
            );
        }
        if (run.hp !== 0 || run.combatPendingOutcome || run.combatEntered)
        {
            problems.push('Defeat progression requires a settled defeated run');
        }
    }

    if (run.combatExpansionVersion !== undefined && ![1, 2].includes(run.combatExpansionVersion))
    {
        problems.push('combatExpansionVersion must be 1 or 2 when present');
    }
    if (run.rangePolicy !== undefined)
    {
        problems.push(...rangePolicyProblems(run.rangePolicy));
        if (run.combatExpansionVersion !== 2 || gameModule(run, 'effects')?.fixCoreVersion !== 1)
        {
            problems.push('rangePolicy requires Core combat');
        }
    }
    if (
        run.reactionRulesVersion !== undefined
        && (![1, 2].includes(run.reactionRulesVersion) || run.combatExpansionVersion !== 2)
    )
    {
        problems.push('Reaction rules require an expanded run');
    }
    if (run.reactionRulesVersion === 2)
    {
        problems.push(
            ...reactionRulesProblems(run.reactionRules).map(problem => `reactionRules: ${problem}`),
        );
    }
    else if (run.reactionRules !== undefined)
    {
        problems.push('reactionRules require reaction rules version 2');
    }
    if (
        run.advancedConfigSnapshot?.breakMeterVersion !== undefined
        && ![1, 2].includes(run.advancedConfigSnapshot.breakMeterVersion)
    )
    {
        problems.push('advancedConfigSnapshot.breakMeterVersion must be 1 or 2');
    }
    if (run.combatExpansionVersion === 2 && run.advancedConfigSnapshot?.breakMeterVersion !== 2)
    {
        problems.push('Expanded runs require breakMeterVersion 2');
    }
    if (run.combatExpansionVersion === 2)
    {
        problems.push(
            ...ashenBlightProblems(run.ashenBlight),
            ...combatExpansionRulesProblems(run.combatExpansionRules),
        );
    }
    else if (
        run.ashenBlight !== undefined || run.ashenBlightBasePools !== undefined
        || run.combatPendingOutcome !== undefined || run.combatExpansionRules !== undefined
    )
    {
        problems.push('Ashen Blight fields require combatExpansionVersion 2');
    }
    if (run.ashenBlightBasePools !== undefined)
    {
        const pools = run.ashenBlightBasePools;
        if (!typeOk(pools, 'object'))
        {
            problems.push('ashenBlightBasePools must be an object');
        }
        else
        {
            for (const field of ['maxHp', 'maxMana', 'maxStamina'])
            {
                if (
                    !Number.isSafeInteger(pools[field])
                    || pools[field] < (field === 'maxHp' ? 1 : 0)
                )
                {
                    problems.push(
                        `ashenBlightBasePools.${field} must be a valid unboosted maximum`,
                    );
                }
            }
        }
    }
}

/** Phase: a pending combat outcome must hold the matching ended fight. */
function checkPendingCombatOutcome(run, problems)
{
    if (run.combatPendingOutcome !== undefined)
    {
        const pending = run.combatPendingOutcome;
        if (!typeOk(pending, 'object'))
        {
            problems.push('combatPendingOutcome must be an object');
        }
        else
        {
            if (!['victory', 'defeat'].includes(pending.result))
            {
                problems.push('combatPendingOutcome.result must be victory or defeat');
            }
            for (const field of ['nodeId', 'encounterId'])
            {
                if (typeof pending[field] !== 'string' || !pending[field])
                {
                    problems.push(`combatPendingOutcome.${field} must identify its fight`);
                }
            }
            for (const problem of combatSnapshotProblems(pending.snapshot))
            {
                problems.push(`combatPendingOutcome.snapshot.${problem}`);
            }
            if (pending.snapshot?.phase !== 'ended' || pending.snapshot?.result !== pending.result)
            {
                problems.push(
                    'combatPendingOutcome.snapshot must contain the matching ended fight',
                );
            }
            checkExpandedSnapshot(
                run,
                problems,
                pending.snapshot,
                'combatPendingOutcome.snapshot',
                true,
            );
            checkKnowledgeSnapshot(
                run,
                problems,
                pending.snapshot,
                'combatPendingOutcome.snapshot',
            );
            if (run.combatEntered !== null)
            {
                problems.push('combatPendingOutcome cannot coexist with combatEntered');
            }
        }
    }
}

/** Phase: class milestone, ability draft, reward-level, retired-feature and shop-stock ledgers. */
function checkClassAndShopLedgers(run, problems, preShopKinds)
{
    problems.push(...classMilestoneProblems(run));
    problems.push(...abilityDraftClaimProblems(run));
    if (run.classRewardLevels !== undefined)
    {
        if (
            !run.classRewardLevels || typeof run.classRewardLevels !== 'object'
            || Array.isArray(run.classRewardLevels)
        )
        {
            problems.push('classRewardLevels must be an object');
        }
        else
        {
            for (const [id, level] of Object.entries(run.classRewardLevels))
            {
                if (!id || !Number.isInteger(level) || level < 0)
                {
                    problems.push(`classRewardLevels.${id} must be a non-negative integer`);
                }
            }
        }
    }
    if (run.legacyDungeon !== undefined)
    {
        problems.push('legacyDungeon: legacy dungeons are no longer supported');
    }
    if (run.journey !== undefined)
    {
        problems.push('journey: World Journey runs are no longer supported');
    }
    problems.push(...shopStockProblems(run.shopStock, 'shopStock', { required: !preShopKinds }));
    try
    {
        retiredAttackSlots(run.equipmentAttackSlotCount, run.removedAttackSlotIds);
    }
    catch (error)
    {
        problems.push(error.message);
    }
}

/** Phase: every RUN_SHAPE field is present, nullable or typed as declared (minus fields a legacy save predates). */
function checkRunShapeFields(
    run,
    problems,
    {
        legacy,
        preHpLedger,
        preEquipmentPools,
        preSeats,
        preZones,
        preSkills,
        preCoreTags,
        preXpLevels,
        preSideboard,
        preRefinedStones,
        preSigils,
        preConsumables,
        preTrainingPool,
        preAttunedSigils,
    },
)
{
    for (const f of RUN_SHAPE)
    {
        if (legacy && (f.key === 'startingKitId' || f.key === 'startingKitSnapshot'))
        {
            continue;
        }
        if (preHpLedger && (f.key === 'maxHpAdjustment' || f.key === 'damageBySchoolAdd'))
        {
            continue;
        }
        if (
            preEquipmentPools
            && (f.key === 'equipmentPoolBonuses' || f.key === 'equipmentPoolDeficits')
        )
        {
            continue;
        }
        if (preSeats && f.key === 'seatOrder')
        {
            continue;
        }
        if (preZones && (f.key === 'zones' || f.key === 'collection'))
        {
            continue;
        }
        if (preSkills && f.key === 'skills')
        {
            continue;
        }
        if (preCoreTags && f.key === 'coreTags')
        {
            continue;
        }
        if (preXpLevels && f.key === 'level')
        {
            continue;
        }
        if (preSideboard && f.key === 'sideboard')
        {
            continue;
        }
        if (preRefinedStones && f.key === 'smithingStonesRefined')
        {
            continue;
        }
        if (preSigils && (f.key === 'sigils' || f.key === 'sigilSlots'))
        {
            continue;
        }
        if (preConsumables && (f.key === 'consumables' || f.key === 'companions'))
        {
            continue;
        }
        if (preTrainingPool && f.key === 'trainingPool')
        {
            continue;
        }
        if (preAttunedSigils && f.key === 'attunedSigils')
        {
            continue;
        }
        const v = run[f.key];
        if (v === undefined)
        {
            if (!f.optional)
            {
                problems.push(`missing '${f.key}'`);
            }
            continue;
        }
        if (v === null)
        {
            if (!f.nullable)
            {
                problems.push(`'${f.key}' is null`);
            }
            continue;
        }
        if (!typeOk(v, f.type))
        {
            problems.push(`'${f.key}' should be ${f.type}`);
        }
    }
}

/** Phase: attribute mode, seats, zones, skills, sigils, consumables and per-card upgrade steps. */
function checkAttributeModeAndInventories(run, problems)
{
    problems.push(...collectedCardProblems(run));
    const modeAbsent = run.attributeMode === undefined;
    const attributesAbsent = run.attributes === undefined;
    if (modeAbsent !== attributesAbsent)
    {
        problems.push('attributeMode and attributes must both be present or both be absent');
    }
    if (modeAbsent && run.attributeModeSnapshot !== undefined)
    {
        problems.push('attributeModeSnapshot requires attributeMode and attributes');
    }
    if (run.seatOrder !== undefined)
    {
        problems.push(...seatOrderProblems(run.seatOrder));
    }
    if (run.zones !== undefined)
    {
        problems.push(...zonesProblems(run.zones));
    }
    if (
        run.pendingFinish !== undefined
        && (typeof run.pendingFinish?.victory !== 'boolean'
            || typeof run.pendingFinish?.id !== 'string' || !run.pendingFinish.id)
    )
    {
        problems.push('pendingFinish must hold a victory and completion ID');
    }
    if (run.skills !== undefined)
    {
        problems.push(...skillsProblems(run.skills));
    }
    problems.push(...enemyKnowledgeRunProblems(run));
    if (!run.enemyKnowledgeRules && run.skills?.perception !== undefined)
    {
        problems.push('Run Perception requires enemy knowledge rules');
    }
    problems.push(...weaknessDiscoveryProblems(run.weaknessDiscovery));
    if (run.coreTags !== undefined)
    {
        problems.push(...coreTagsProblems(run.coreTags));
    }
    problems.push(...classLibraryProblems(run));
    problems.push(
        ...sigilInventoryProblems(run),
        ...attunedSigilProblems(run),
        ...boughtArmourProblems(run.loadout),
        ...consumablesProblems(run),
        ...companionsProblems(run),
    );
    for (const zone of ['deck', 'sideboard', 'collection'])
    {
        if (Array.isArray(run[zone]))
        {
            run[zone].forEach((card, i) =>
            {
                if (card && typeof card === 'object')
                {
                    problems.push(...upgradeStepsProblems(card, `${zone}[${i}]`));
                }
            });
        }
    }
    return attributesAbsent;
}

/** Phase: set-aside and collected card instances, and the edit mint counter. */
function checkSideboardAndCollection(run, problems)
{
    if (Array.isArray(run.sideboard))
    {
        run.sideboard.forEach((card, i) =>
        {
            if (
                !typeOk(card, 'object') || typeof card.instanceId !== 'string' || !card.instanceId
                || typeof card.cardId !== 'string' || !card.cardId
            )
            {
                problems.push(`sideboard[${i}] must be a card instance with instanceId and cardId`);
            }
        });
        // A set-aside card keeps its identity, so it may share an id with no other
        // owned card: returning it would put two instances with one id in play.
        // Only ids the sideboard holds are checked — a pre-§14 deck is not re-judged.
        const seen = new Set(
            (Array.isArray(run.deck) ? run.deck : []).map((c) => c && c.instanceId),
        );
        run.sideboard.forEach((card, i) =>
        {
            const id = card && card.instanceId;
            if (typeof id !== 'string' || !id)
            {
                return;
            }
            if (seen.has(id))
            {
                problems.push(
                    `sideboard[${i}] instanceId '${id}' is already owned by another card (deck ∪ sideboard ids must be unique)`,
                );
            }
            seen.add(id);
        });
    }
    if (
        run.editMintCounter !== undefined
        && (!Number.isInteger(run.editMintCounter) || run.editMintCounter < 0)
    )
    {
        problems.push('editMintCounter must be a non-negative integer');
    }
    if (Array.isArray(run.collection))
    {
        run.collection.forEach((card, i) =>
        {
            if (
                !typeOk(card, 'object') || typeof card.instanceId !== 'string' || !card.instanceId
                || typeof card.cardId !== 'string' || !card.cardId
            )
            {
                problems.push(
                    `collection[${i}] must be a card instance with instanceId and cardId`,
                );
            }
        });
    }
}

/** Phase: attribute integers, map terrain and view, and the entered-combat record. */
function checkAttributesMapAndEnteredCombat(run, problems, attributesAbsent)
{
    if (!attributesAbsent && typeOk(run.attributes, 'object'))
    {
        for (const [id, value] of Object.entries(run.attributes))
        {
            if (!Number.isInteger(value))
            {
                problems.push(`attributes.${id} must be an integer`);
            }
        }
    }
    if (run.mapTerrain !== undefined && run.mapTerrain !== null && typeOk(run.mapTerrain, 'object'))
    {
        const t = run.mapTerrain;
        if (typeof t.nodeId !== 'string' || !t.nodeId)
        {
            problems.push('mapTerrain.nodeId must be a non-empty string');
        }
        if (typeof t.settingId !== 'string' || !t.settingId)
        {
            problems.push('mapTerrain.settingId must be a non-empty string');
        }
    }
    if (run.mapView !== undefined && run.mapView !== null && typeOk(run.mapView, 'object'))
    {
        const v = run.mapView;
        if (!Number.isInteger(v.actNumber) || v.actNumber < 1)
        {
            problems.push('mapView.actNumber must be a positive integer');
        }
        if (v.nodeId !== null && (typeof v.nodeId !== 'string' || !v.nodeId))
        {
            problems.push('mapView.nodeId must be null or a non-empty string');
        }
        if (typeof v.setting !== 'string' || !v.setting)
        {
            problems.push('mapView.setting must be a non-empty string');
        }
        if (!Number.isFinite(v.zoom) || v.zoom <= 0)
        {
            problems.push('mapView.zoom must be a positive finite number');
        }
        if (!['fit', 'saved', 'manual'].includes(v.framing))
        {
            problems.push("mapView.framing must be 'fit', 'saved', or 'manual'");
        }
        for (const key of ['scrollLeft', 'scrollTop'])
        {
            if (!Number.isFinite(v[key]) || v[key] < 0)
            {
                problems.push(`mapView.${key} must be a non-negative finite number`);
            }
        }
        if (!Number.isFinite(v.aimX))
        {
            problems.push('mapView.aimX must be a finite number');
        }
        for (const key of ['viewportWidth', 'viewportHeight'])
        {
            if (v[key] !== undefined && (!Number.isFinite(v[key]) || v[key] < 0))
            {
                problems.push(`mapView.${key} must be a non-negative finite number when present`);
            }
        }
    }
    if (run.combatEntered !== null && typeOk(run.combatEntered, 'object'))
    {
        const entered = run.combatEntered;
        if (typeof entered.nodeId !== 'string' || !entered.nodeId)
        {
            problems.push('combatEntered.nodeId must be a non-empty string');
        }
        if (typeof entered.encounterId !== 'string' || !entered.encounterId)
        {
            problems.push('combatEntered.encounterId must be a non-empty string');
        }
        // SPEC §14.3: a fight a service event started (the market's quest event)
        // says so, so a resumed save fights that encounter and completes no node.
        if (entered.serviceEvent !== undefined && typeof entered.serviceEvent !== 'boolean')
        {
            problems.push('combatEntered.serviceEvent must be true or false when present');
        }
        if (entered.snapshot !== undefined)
        {
            for (const problem of combatSnapshotProblems(entered.snapshot))
            {
                problems.push(`combatEntered.snapshot.${problem}`);
            }
            checkExpandedSnapshot(run, problems, entered.snapshot, 'combatEntered.snapshot');
            checkKnowledgeSnapshot(run, problems, entered.snapshot, 'combatEntered.snapshot');
        }
    }
}

/** Phase: skill-attribute grants, level counters and smithing/training stock. */
function checkLevelAndSmithingCounters(run, problems)
{
    // A respec withdraws what the record names (FINISH D13a), so it may never
    // name more points than the run holds.
    if (
        run.skillAttributeGrants !== undefined && run.skillAttributeGrants !== null
        && typeof run.skillAttributeGrants === 'object'
    )
    {
        const lists = Object.values(run.skillAttributeGrants);
        if (
            lists.some((list) =>
                !Array.isArray(list) || list.some((id) => typeof id !== 'string' || !id)
            )
        )
        {
            problems.push('skillAttributeGrants must map track ids to lists of attribute ids');
        }
        else if (
            lists.reduce((n, list) => n + list.length, 0)
            > (Number.isInteger(run.skillAttributePoints) ? run.skillAttributePoints : 0)
        )
        {
            problems.push(
                'skillAttributeGrants must not name more points than skillAttributePoints',
            );
        }
    }
    // A level count is a whole number of purchases and can never be negative. The
    // ALLOCATION check that reads it lives at the load door
    // (attributes.js:grantedAttributePoints); this is the shape check, and a
    // fractional or negative value would silently shift the expected total there.
    for (const key of ['levelUps', 'levelPoints', 'skillAttributePoints'])
    {
        if (run[key] !== undefined && (!Number.isInteger(run[key]) || run[key] < 0))
        {
            problems.push(`${key} must be a non-negative integer`);
        }
    }
    if (
        run.levelRewardRuleSnapshot !== undefined
        && !ValidLevelRewardRules(run.levelRewardRuleSnapshot)
    )
    {
        problems.push('levelRewardRuleSnapshot is invalid');
    }
    if (run.level !== undefined)
    {
        problems.push(...levelProblems(run.level));
    }
    if (
        run.pendingCardCopies !== undefined
        && (!Number.isInteger(run.pendingCardCopies) || run.pendingCardCopies < 0)
    )
    {
        problems.push('pendingCardCopies must be a non-negative integer');
    }
    if (
        run.smithingStones !== undefined
        && (!Number.isInteger(run.smithingStones) || run.smithingStones < 0)
    )
    {
        problems.push('smithingStones must be a non-negative integer');
    }
    if (
        run.trainingPool !== undefined
        && (!Number.isSafeInteger(run.trainingPool) || run.trainingPool < 0)
    )
    {
        problems.push(
            `trainingPool must be a whole number of at least 0, got ${
                JSON.stringify(run.trainingPool)
            }`,
        );
    }
    if (
        run.smithingStonesRefined !== undefined
        && (!Number.isInteger(run.smithingStonesRefined) || run.smithingStonesRefined < 0)
    )
    {
        problems.push('smithingStonesRefined must be a non-negative integer');
    }
}

/** Phase: armament levels, item upgrades, mounts and smithing reward claims. */
function checkEquipmentUpgradesAndMounts(run, problems)
{
    if (run.armamentLevels !== undefined && typeOk(run.armamentLevels, 'object'))
    {
        for (const [pieceId, level] of Object.entries(run.armamentLevels))
        {
            if (!pieceId || !Number.isInteger(level) || level < 0)
            {
                problems.push(
                    `armamentLevels.${pieceId || '<empty>'} must be a non-negative integer`,
                );
            }
        }
    }
    if (run.itemUpgradeLevels !== undefined && typeOk(run.itemUpgradeLevels, 'object'))
    {
        for (const [itemRef, level] of Object.entries(run.itemUpgradeLevels))
        {
            if (
                !/^(armament\/[^/]+|armor\/[^/]+\/[^/]+|relic\/[^/]+)$/.test(itemRef)
                || !Number.isInteger(level) || level < 0
            )
            {
                problems.push(
                    `itemUpgradeLevels.${
                        itemRef || '<empty>'
                    } must be a namespaced item ref with a non-negative integer tier`,
                );
            }
        }
    }
    if (run.itemMounts !== undefined && typeOk(run.itemMounts, 'object'))
    {
        for (const [itemRef, entries] of Object.entries(run.itemMounts))
        {
            if (!/^(armament\/[^/]+|armor\/[^/]+\/[^/]+)$/.test(itemRef))
            {
                problems.push(
                    `itemMounts.${itemRef || '<empty>'} must be a namespaced equipment ref`,
                );
                continue;
            }
            if (!entries || typeof entries !== 'object' || Array.isArray(entries))
            {
                problems.push(`itemMounts.${itemRef} must be an object of mount entries`);
                continue;
            }
            for (const [mountKey, entry] of Object.entries(entries))
            {
                const sound = mountKey && entry && typeof entry === 'object'
                    && !Array.isArray(entry)
                    && (entry.card === null || (typeof entry.card === 'string' && entry.card))
                    && (entry.upgraded === undefined || typeof entry.upgraded === 'boolean')
                    && (entry.extractions === undefined
                        || (Number.isInteger(entry.extractions) && entry.extractions >= 0));
                if (!sound)
                {
                    problems.push(
                        `itemMounts.${itemRef}.${
                            mountKey || '<empty>'
                        } must be { card: id|null, upgraded?, extractions? }`,
                    );
                }
            }
        }
    }
    if (
        run.mountTransactions !== undefined
        && (!Number.isInteger(run.mountTransactions) || run.mountTransactions < 0)
    )
    {
        problems.push('mountTransactions must be a non-negative integer');
    }
    if (run.smithingRewardClaims !== undefined && Array.isArray(run.smithingRewardClaims))
    {
        const seenClaims = new Set();
        for (const rewardId of run.smithingRewardClaims)
        {
            if (typeof rewardId !== 'string' || !rewardId || seenClaims.has(rewardId))
            {
                problems.push('smithingRewardClaims must contain unique non-empty strings');
            }
            seenClaims.add(rewardId);
        }
    }
}

/** Phase: deferred progression is validated as a pending reward. */
function checkDeferredProgression(run, problems)
{
    if (run.deferredProgression !== undefined)
    {
        const saved = run.deferredProgression;
        if (!saved || typeof saved !== 'object' || Array.isArray(saved))
        {
            problems.push('deferredProgression must be an object');
        }
        else
        {
            const fields = [
                'levelCards',
                'levelChoices',
                'skillDrafts',
                'skillRankUps',
                'skillAttributes',
                'skillFeats',
                'classDrafts',
                'classMilestoneRewards',
            ];
            if (Object.keys(saved).some(key => !fields.includes(key)))
            {
                problems.push('deferredProgression contains a non-progression reward');
            }
            const pendingReward = {
                schemaVersion: 1,
                source: 'deferred',
                after: 'map',
                rewards: saved,
                states: {},
            };
            problems.push(
                ...validateRunShape({ ...run, deferredProgression: undefined, pendingReward })
                    .filter(problem => problem.startsWith('pendingReward')).map(problem =>
                        problem.replace('pendingReward', 'deferredProgression')
                    ),
            );
        }
    }
}

/** Phase: the pending reward's own fields, claims, rewards object and states. */
function checkPendingRewardEnvelope(run, problems, pending)
{
    if (pending.schemaVersion !== 1)
    {
        problems.push('pendingReward.schemaVersion must be 1');
    }
    if (typeof pending.source !== 'string' || !pending.source)
    {
        problems.push('pendingReward.source must be a non-empty string');
    }
    if (!['map', 'advanceAct'].includes(pending.after))
    {
        problems.push('pendingReward.after must be map or advanceAct');
    }
    if (pending.expanded !== undefined && typeof pending.expanded !== 'boolean')
    {
        problems.push('pendingReward.expanded must be a boolean');
    }
    if (
        pending.levelClaims !== undefined
        && (!Number.isInteger(pending.levelClaims) || pending.levelClaims < 0)
    )
    {
        problems.push('pendingReward.levelClaims must be a non-negative integer');
    }
    if (pending.skillClaims !== undefined)
    {
        if (
            !pending.skillClaims || Array.isArray(pending.skillClaims)
            || typeof pending.skillClaims !== 'object'
        )
        {
            problems.push('pendingReward.skillClaims must be an object');
        }
        else
        {
            for (const [id, count] of Object.entries(pending.skillClaims))
            {
                if (!id || !Number.isInteger(count) || count < 0)
                {
                    problems.push(
                        `pendingReward.skillClaims.${
                            id || '<empty>'
                        } must be a non-negative integer`,
                    );
                }
            }
        }
    }
    if (!pending.rewards || Array.isArray(pending.rewards) || typeof pending.rewards !== 'object')
    {
        problems.push('pendingReward.rewards must be an object');
    }
    if (!pending.states || Array.isArray(pending.states) || typeof pending.states !== 'object')
    {
        problems.push('pendingReward.states must be an object');
    }
    else
    {
        const rewardKinds = [
            'cinders',
            'smithingStone',
            'card',
            'flask',
            'armament',
            'relic',
            'sigil',
        ];
        const draftKeys = new Set(pendingDraftKeys(pending));
        for (const [key, state] of Object.entries(pending.states))
        {
            // A key is a kind, or `skillDraft:<skillId>:<ordinal>` for a draft the offer carries (plan phase 4b).
            if (
                !(rewardKinds.includes(key) || draftKeys.has(key))
                || !['taken', 'skipped'].includes(state)
            )
            {
                problems.push(
                    `pendingReward.states.${
                        key || '<empty>'
                    } must be taken or skipped for a known reward kind`,
                );
            }
        }
    }
}

/** Phase: class milestone, skill draft and rank-up reward rows. */
function checkPendingMilestoneAndSkillDrafts(run, problems, pending)
{
    if (pending.rewards?.classMilestoneRewards !== undefined)
    {
        const rows = pending.rewards.classMilestoneRewards;
        if (!Array.isArray(rows))
        {
            problems.push('pendingReward.rewards.classMilestoneRewards must be an array');
        }
        else
        {
            rows.forEach((row, index) =>
            {
                const p = `pendingReward.rewards.classMilestoneRewards[${index}]`;
                const offer = run.classMilestoneOffers?.[row?.receiptId];
                if (
                    !row || !offer
                    || ['classId', 'skillId', 'level', 'requiredLevel', 'rewardKind'].some(key =>
                        row[key] !== offer[key]
                    )
                    || ['options', 'abilityRanks', 'choiceIds'].some(key =>
                        JSON.stringify(row[key]) !== JSON.stringify(offer[key])
                    )
                )
                {
                    problems.push(`${p} must retain its persisted milestone offer`);
                }
            });
        }
    }
    if (pending.rewards?.skillDrafts !== undefined)
    {
        const drafts = pending.rewards.skillDrafts;
        if (!Array.isArray(drafts))
        {
            problems.push('pendingReward.rewards.skillDrafts must be an array');
        }
        else
        {
            drafts.forEach((d, i) =>
            {
                const p = `pendingReward.rewards.skillDrafts[${i}]`;
                if (!d || typeof d !== 'object' || Array.isArray(d))
                {
                    problems.push(`${p} must be { skillId, level, cardIds }`);
                    return;
                }
                if (typeof d.skillId !== 'string' || !d.skillId)
                {
                    problems.push(`${p}.skillId must be a non-empty string`);
                }
                if (!Number.isInteger(d.level) || d.level < 0)
                {
                    problems.push(`${p}.level must be a non-negative integer`);
                }
                if (
                    !Array.isArray(d.cardIds) || !d.cardIds.length
                    || d.cardIds.some((id) => typeof id !== 'string' || !id)
                )
                {
                    problems.push(`${p}.cardIds must be a non-empty array of card ids`);
                }
                if (
                    d.abilityRanks !== undefined
                    && (!Array.isArray(d.abilityRanks)
                        || d.abilityRanks.length !== d.cardIds?.length
                        || d.abilityRanks.some(r => !Number.isInteger(r) || r < 0 || r > 5))
                )
                {
                    problems.push(`${p}.abilityRanks must hold one grade 0..5 per card`);
                }
                if (
                    d.choiceIds !== undefined
                    && (!Array.isArray(d.choiceIds) || d.choiceIds.length !== d.cardIds?.length
                        || new Set(d.choiceIds).size !== d.choiceIds.length
                        || d.choiceIds.some(id => typeof id !== 'string' || !id))
                )
                {
                    problems.push(`${p}.choiceIds must identify each offered face uniquely`);
                }
                if (d.offerId)
                {
                    const offer = run.abilityOffers?.[d.offerId];
                    if (
                        !offer || offer.skillId !== d.skillId || offer.level !== d.level
                        || ['cardIds', 'abilityRanks', 'choiceIds'].some(key =>
                            JSON.stringify(d[key]) !== JSON.stringify(offer[key])
                        )
                    )
                    {
                        problems.push(`${p} must retain its persisted ability offer`);
                    }
                }
                // Each offered card's rank (SPEC §13.4o), one per card id when present.
                if (
                    d.ranks !== undefined
                    && (!Array.isArray(d.ranks)
                        || d.ranks.length !== (Array.isArray(d.cardIds) ? d.cardIds.length : -1)
                        || d.ranks.some((r) => !Number.isInteger(r) || r < 1 || r > MAX_CARD_RANK))
                )
                {
                    problems.push(
                        `${p}.ranks must hold one rank from 1 to ${MAX_CARD_RANK} per card id`,
                    );
                }
            });
        }
    }
    if (pending.rewards?.skillRankUps !== undefined)
    {
        const ups = pending.rewards.skillRankUps;
        if (!Array.isArray(ups))
        {
            problems.push('pendingReward.rewards.skillRankUps must be an array');
        }
        else
        {
            ups.forEach((d, i) =>
            {
                const p = `pendingReward.rewards.skillRankUps[${i}]`;
                if (!d || typeof d !== 'object' || Array.isArray(d))
                {
                    problems.push(`${p} must be { skillId, level }`);
                    return;
                }
                if (typeof d.skillId !== 'string' || !d.skillId)
                {
                    problems.push(`${p}.skillId must be a non-empty string`);
                }
                if (!Number.isInteger(d.level) || d.level < 0)
                {
                    problems.push(`${p}.level must be a non-negative integer`);
                }
                if (
                    d.claimOrdinal !== undefined
                    && (!Number.isInteger(d.claimOrdinal) || d.claimOrdinal < 0)
                )
                {
                    problems.push(`${p}.claimOrdinal must be a non-negative integer`);
                }
            });
        }
    }
}

/** Phase: chosen rank-ups, skill feats and skill attribute reward rows. */
function checkPendingRankUpsFeatsAttributes(run, problems, pending)
{
    if (pending.chosenRankUps !== undefined)
    {
        const chosen = pending.chosenRankUps;
        if (!chosen || Array.isArray(chosen) || typeof chosen !== 'object')
        {
            problems.push('pendingReward.chosenRankUps must be an object keyed by rank-up row');
        }
        else
        {
            const keys = new Set(
                pendingDraftRows(pending).filter((d) => d.rankUp).map((d) => d.key),
            );
            for (const [key, instanceId] of Object.entries(chosen))
            {
                if (!keys.has(key))
                {
                    problems.push(
                        `pendingReward.chosenRankUps.${key} must name a rank-up the offer carries`,
                    );
                }
                if (typeof instanceId !== 'string' || !instanceId)
                {
                    problems.push(`pendingReward.chosenRankUps.${key} must be a card instance id`);
                }
                if (pending.states?.[key] !== 'taken')
                {
                    problems.push(
                        `pendingReward.chosenRankUps.${key} requires the rank-up's Taken state`,
                    );
                }
            }
        }
    }
    for (const { key } of pendingDraftRows(pending).filter((d) => d.rankUp))
    {
        if (
            pending.states?.[key] === 'taken'
            && !(pending.chosenRankUps && pending.chosenRankUps[key])
        )
        {
            problems.push(`pendingReward ${key} Taken state requires its chosen card`);
        }
    }
    if (pending.rewards?.skillFeats !== undefined)
    {
        const picks = pending.rewards.skillFeats;
        if (!Array.isArray(picks))
        {
            problems.push('pendingReward.rewards.skillFeats must be an array');
        }
        else
        {
            picks.forEach((d, i) =>
            {
                const p = `pendingReward.rewards.skillFeats[${i}]`;
                if (!d || typeof d !== 'object' || Array.isArray(d))
                {
                    problems.push(`${p} must be { skillId, level, featIds }`);
                    return;
                }
                if (typeof d.skillId !== 'string' || !d.skillId)
                {
                    problems.push(`${p}.skillId must be a non-empty string`);
                }
                if (!Number.isInteger(d.level) || d.level < 0)
                {
                    problems.push(`${p}.level must be a non-negative integer`);
                }
                if (
                    !Array.isArray(d.featIds) || !d.featIds.length
                    || d.featIds.some((id) => typeof id !== 'string' || !id)
                )
                {
                    problems.push(`${p}.featIds must be a non-empty array of feat ids`);
                }
            });
        }
    }
    if (pending.rewards?.skillAttributes !== undefined)
    {
        const picks = pending.rewards.skillAttributes;
        if (!Array.isArray(picks))
        {
            problems.push('pendingReward.rewards.skillAttributes must be an array');
        }
        else
        {
            picks.forEach((d, i) =>
            {
                const p = `pendingReward.rewards.skillAttributes[${i}]`;
                if (!d || typeof d !== 'object' || Array.isArray(d))
                {
                    problems.push(`${p} must be { skillId, level, attributeIds }`);
                    return;
                }
                if (typeof d.skillId !== 'string' || !d.skillId)
                {
                    problems.push(`${p}.skillId must be a non-empty string`);
                }
                if (!Number.isInteger(d.level) || d.level < 0)
                {
                    problems.push(`${p}.level must be a non-negative integer`);
                }
                if (
                    !Array.isArray(d.attributeIds) || !d.attributeIds.length
                    || d.attributeIds.some((id) => typeof id !== 'string' || !id)
                )
                {
                    problems.push(`${p}.attributeIds must be a non-empty array of attribute ids`);
                }
            });
        }
    }
}

/** Phase: required levels, level cards, level choices and their sources. */
function checkPendingLevelRewards(run, problems, pending)
{
    for (
        const field of [
            'levelCards',
            'levelChoices',
            'skillDrafts',
            'skillRankUps',
            'skillAttributes',
            'skillFeats',
            'classDrafts',
            'classMilestoneRewards',
        ]
    )
    {
        for (const row of Array.isArray(pending.rewards?.[field]) ? pending.rewards[field] : [])
        {
            if (
                row?.requiredLevel !== undefined
                && (!Number.isInteger(row.requiredLevel) || row.requiredLevel < 0)
            )
            {
                problems.push(
                    `pendingReward.rewards.${field}.requiredLevel must be a non-negative integer`,
                );
            }
        }
    }
    if (pending.rewards?.levelCards !== undefined)
    {
        // SPEC §15.1: absent on an offer written before the schedule.
        const rows = pending.rewards.levelCards;
        if (!Array.isArray(rows))
        {
            problems.push('pendingReward.rewards.levelCards must be an array');
        }
        else
        {
            const ordinals = new Set();
            rows.forEach((d, i) =>
            {
                const p = `pendingReward.rewards.levelCards[${i}]`;
                if (!d || typeof d !== 'object' || Array.isArray(d))
                {
                    problems.push(`${p} must be { ordinal, cardIds }`);
                    return;
                }
                if (!Number.isInteger(d.ordinal) || d.ordinal < 0 || ordinals.has(d.ordinal))
                {
                    problems.push(`${p}.ordinal must be a distinct non-negative integer`);
                }
                ordinals.add(d.ordinal);
                if (
                    !Array.isArray(d.cardIds) || !d.cardIds.length
                    || d.cardIds.some((id) => typeof id !== 'string' || !id)
                )
                {
                    problems.push(`${p}.cardIds must be a non-empty array of card ids`);
                }
            });
        }
    }
    if (pending.rewards?.levelChoices !== undefined)
    {
        const rows = pending.rewards.levelChoices;
        if (!Array.isArray(rows))
        {
            problems.push('pendingReward.rewards.levelChoices must be an array');
        }
        else
        {
            rows.forEach((d, i) =>
            {
                const p = `pendingReward.rewards.levelChoices[${i}]`;
                if (
                    !d || !Number.isInteger(d.ordinal) || d.ordinal < 0 || !Array.isArray(d.options)
                    || !d.options.length
                )
                {
                    problems.push(`${p} must have an ordinal and choices`);
                    return;
                }
                for (const option of d.options)
                {
                    if (
                        !option || !['feat', 'classNode'].includes(option.kind)
                        || typeof option.id !== 'string' || !option.id
                    )
                    {
                        problems.push(`${p}.options must name feats or class nodes`);
                    }
                }
            });
        }
    }
    for (const key of ['levelChoices', 'levelCards'])
    {
        for (
            const [i, row] of (Array.isArray(pending.rewards?.[key]) ? pending.rewards[key] : [])
                .entries()
        )
        {
            if (!row || row.source === undefined)
            {
                continue;
            }
            const path = `pendingReward.rewards.${key}[${i}]`;
            if (
                !['combat', 'class'].includes(row.source)
                || (key === 'levelCards' && row.source !== 'class')
            )
            {
                problems.push(`${path}.source is invalid`);
            }
            if (
                row.source === 'class'
                && (typeof row.skillId !== 'string' || !row.skillId.startsWith('class:')
                    || !Number.isInteger(row.claimOrdinal) || row.claimOrdinal < 0)
            )
            {
                problems.push(`${path} must name a class track and claim ordinal`);
            }
        }
    }
}

/** Phase: card-missed flag, sigil drop, class drafts and the chosen draft card and node maps. */
function checkPendingDraftChoices(run, problems, pending)
{
    if (
        pending.rewards?.cardMissed !== undefined
        && typeof pending.rewards.cardMissed !== 'boolean'
    )
    {
        problems.push('pendingReward.rewards.cardMissed must be a boolean');
    }
    // SPEC §15.4: a dropped legendary sigil, a sigil id or absent (null is none).
    if (
        pending.rewards?.sigilId !== undefined && pending.rewards.sigilId !== null
        && (typeof pending.rewards.sigilId !== 'string' || !pending.rewards.sigilId)
    )
    {
        problems.push('pendingReward.rewards.sigilId must be a sigil id or absent');
    }
    {
        // The map may be absent (a save written before it existed); the rule
        // that a Taken draft or level card (SPEC §15.1) names its card holds
        // all the same, as the class-draft rule below does.
        const chosen = pending.chosenDraftCardIds === undefined ? {} : pending.chosenDraftCardIds;
        if (!chosen || Array.isArray(chosen) || typeof chosen !== 'object')
        {
            problems.push('pendingReward.chosenDraftCardIds must be an object keyed by draft row');
        }
        else
        {
            const drafts = pendingDraftRows(pending).filter((d) => d.cardIds);
            for (const [key, cardId] of Object.entries(chosen))
            {
                const draft = drafts.find((d) => d.key === key);
                if (!draft || !draft.ids.includes(cardId))
                {
                    problems.push(
                        `pendingReward.chosenDraftCardIds.${key} must name a card of that draft`,
                    );
                }
                if (pending.states?.[key] !== 'taken')
                {
                    problems.push(
                        `pendingReward.chosenDraftCardIds.${key} requires the draft's Taken state`,
                    );
                }
            }
            for (const draft of drafts)
            {
                if (pending.states?.[draft.key] === 'taken' && !chosen[draft.key])
                {
                    problems.push(
                        `pendingReward ${draft.key} Taken state requires its chosen card`,
                    );
                }
            }
        }
    }
    if (pending.rewards?.classDrafts !== undefined)
    {
        const drafts = pending.rewards.classDrafts;
        if (!Array.isArray(drafts))
        {
            problems.push('pendingReward.rewards.classDrafts must be an array');
        }
        else
        {
            drafts.forEach((d, i) =>
            {
                const p = `pendingReward.rewards.classDrafts[${i}]`;
                if (!d || typeof d !== 'object' || Array.isArray(d))
                {
                    problems.push(`${p} must be { classId, level, nodeIds }`);
                    return;
                }
                if (typeof d.classId !== 'string' || !d.classId)
                {
                    problems.push(`${p}.classId must be a non-empty string`);
                }
                if (!Number.isInteger(d.level) || d.level < 0)
                {
                    problems.push(`${p}.level must be a non-negative integer`);
                }
                if (
                    !Array.isArray(d.nodeIds) || !d.nodeIds.length
                    || d.nodeIds.some((id) => typeof id !== 'string' || !id)
                )
                {
                    problems.push(`${p}.nodeIds must be a non-empty array of node ids`);
                }
            });
        }
    }
    {
        // The map may be absent (a save written before it existed); the rule
        // that a Taken draft names its node holds all the same.
        const chosen = pending.chosenDraftNodeIds === undefined ? {} : pending.chosenDraftNodeIds;
        if (!chosen || Array.isArray(chosen) || typeof chosen !== 'object')
        {
            problems.push('pendingReward.chosenDraftNodeIds must be an object keyed by draft row');
        }
        else
        {
            const drafts = pendingDraftRows(pending).filter((d) => d.nodeIds);
            for (const [key, nodeId] of Object.entries(chosen))
            {
                const draft = drafts.find((d) => d.key === key);
                if (!draft || !draft.nodeIds.includes(nodeId))
                {
                    problems.push(
                        `pendingReward.chosenDraftNodeIds.${key} must name a node of that draft`,
                    );
                }
                if (pending.states?.[key] !== 'taken')
                {
                    problems.push(
                        `pendingReward.chosenDraftNodeIds.${key} requires the draft's Taken state`,
                    );
                }
            }
            for (const draft of drafts)
            {
                if (pending.states?.[draft.key] === 'taken' && !chosen[draft.key])
                {
                    problems.push(
                        `pendingReward ${draft.key} Taken state requires its chosen node`,
                    );
                }
            }
        }
    }
}

/** Phase: the pending reward offer, its claims, drafts and chosen rows. */
function checkPendingReward(run, problems)
{
    if (run.pendingReward !== undefined)
    {
        const pending = run.pendingReward;
        if (!pending || Array.isArray(pending) || typeof pending !== 'object')
        {
            problems.push('pendingReward must be an object when present');
        }
        else
        {
            checkPendingRewardEnvelope(run, problems, pending);
            checkPendingMilestoneAndSkillDrafts(run, problems, pending);
            checkPendingRankUpsFeatsAttributes(run, problems, pending);
            checkPendingLevelRewards(run, problems, pending);
            checkPendingDraftChoices(run, problems, pending);
            if (
                pending.chosenCardId !== null && pending.chosenCardId !== undefined
                && (typeof pending.chosenCardId !== 'string' || !pending.chosenCardId)
            )
            {
                problems.push('pendingReward.chosenCardId must be null or a non-empty string');
            }
            const cardIds = Array.isArray(pending.rewards?.cardIds) ? pending.rewards.cardIds : [];
            if (pending.chosenCardId && !cardIds.includes(pending.chosenCardId))
            {
                problems.push(
                    'pendingReward.chosenCardId must belong to pendingReward.rewards.cardIds',
                );
            }
            if (pending.states?.card === 'taken' && !pending.chosenCardId)
            {
                problems.push('pendingReward card Taken state requires chosenCardId');
            }
            if (pending.chosenCardId && pending.states?.card !== 'taken')
            {
                problems.push('pendingReward chosenCardId requires card Taken state');
            }
            // A boss victory's relic choice (SPEC §6): `relicChoices` is the
            // distinct relics offered, pick ONE; `chosenRelicId` is null or one of them.
            if (pending.rewards?.relicChoices !== undefined)
            {
                const ids = pending.rewards.relicChoices;
                if (
                    !Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !id)
                    || new Set(ids).size !== ids.length
                )
                {
                    problems.push(
                        'pendingReward.rewards.relicChoices must be an array of distinct non-empty relic ids',
                    );
                }
            }
            if (
                pending.chosenRelicId !== null && pending.chosenRelicId !== undefined
                && (typeof pending.chosenRelicId !== 'string' || !pending.chosenRelicId)
            )
            {
                problems.push('pendingReward.chosenRelicId must be null or a non-empty string');
            }
            const relicChoices = Array.isArray(pending.rewards?.relicChoices)
                ? pending.rewards.relicChoices
                : [];
            if (pending.chosenRelicId && !relicChoices.includes(pending.chosenRelicId))
            {
                problems.push(
                    'pendingReward.chosenRelicId must belong to pendingReward.rewards.relicChoices',
                );
            }
            if (
                pending.rewards?.relicChoices !== undefined && pending.states?.relic === 'taken'
                && !pending.chosenRelicId
            )
            {
                problems.push('pendingReward relic Taken state requires chosenRelicId');
            }
        }
    }
}

/** Phase: deck and sideboard card instances, and retired attack-slot ownership. */
function checkDeckAndSideboardCards(run, problems)
{
    // Deck entries are the ids the run is rebuilt from — the one nested shape
    // worth checking, since a bad entry breaks combat rather than the load.
    // The sideboard holds the same instances (SPEC §14.1), so it is held to the
    // same invariants: a malformed set-aside card is refused here, at the load
    // door, not when the editor returns it to the deck.
    for (const pile of ['deck', 'sideboard'])
    {
        const cards = run[pile];
        if (!Array.isArray(cards))
        {
            continue;
        }
        const bad = cards.findIndex((c) =>
            !c || typeof c.cardId !== 'string' || typeof c.instanceId !== 'string'
        );
        if (bad !== -1)
        {
            problems.push(`${pile}[${bad}] is not { instanceId, cardId }`);
        }
        for (let i = 0; i < cards.length; i++)
        {
            const card = cards[i];
            if (!card)
            {
                continue;
            }
            const schoolAbsent = card.damageSchool === undefined;
            const buildupAbsent = card.exposureBuildupPerHit === undefined;
            if (schoolAbsent !== buildupAbsent)
            {
                problems.push(
                    `${pile}[${i}] damageSchool and exposureBuildupPerHit must both be present or both be absent`,
                );
            }
            if (!schoolAbsent && !DAMAGE_SCHOOLS.includes(card.damageSchool))
            {
                problems.push(`${pile}[${i}].damageSchool '${card.damageSchool}' is unknown`);
            }
            if (
                !buildupAbsent
                && (!Number.isInteger(card.exposureBuildupPerHit) || card.exposureBuildupPerHit < 0)
            )
            {
                problems.push(`${pile}[${i}].exposureBuildupPerHit must be a non-negative integer`);
            }
            if (
                card.ratingId !== undefined
                && !['ar', 'pr', 'dr', 'poise', 'ward'].includes(card.ratingId)
            )
            {
                problems.push(`${pile}[${i}].ratingId '${card.ratingId}' is unknown`);
            }
            if (
                card.ratingValue !== undefined
                && (!Number.isFinite(card.ratingValue) || card.ratingValue < 0)
            )
            {
                problems.push(`${pile}[${i}].ratingValue must be a finite non-negative number`);
            }
            if (
                card.ratingCap !== undefined
                && (!Number.isFinite(card.ratingCap) || card.ratingCap < 0)
            )
            {
                problems.push(`${pile}[${i}].ratingCap must be a finite non-negative number`);
            }
            // A card's rank (SPEC §13.4o): absent is rank 1.
            if (
                card.rank !== undefined
                && !(Number.isInteger(card.rank) && card.rank >= 1 && card.rank <= MAX_CARD_RANK)
            )
            {
                problems.push(
                    `${pile}[${i}].rank must be a whole number from 1 to ${MAX_CARD_RANK}`,
                );
            }
            if (
                card.abilityRank !== undefined
                && !(Number.isInteger(card.abilityRank) && card.abilityRank >= 0
                    && card.abilityRank <= 5)
            )
            {
                problems.push(`${pile}[${i}].abilityRank must be 0..5`);
            }
            // The derived every-5th-level skill bonus (SPEC §13.4o), absent at 0.
            if (
                card.skillBonus !== undefined
                && !(Number.isInteger(card.skillBonus) && card.skillBonus >= 1
                    && card.skillBonus <= MAX_CARD_RANK)
            )
            {
                problems.push(
                    `${pile}[${i}].skillBonus must be a whole number from 1 to ${MAX_CARD_RANK}`,
                );
            }
            // Plays across earlier fights (SPEC §4.3 Zero-cost cards and ramp); Honed cards read it.
            if (
                card.playsEver !== undefined
                && !(Number.isInteger(card.playsEver) && card.playsEver >= 0)
            )
            {
                problems.push(`${pile}[${i}].playsEver must be a non-negative whole number`);
            }
            // A set-aside attack basic's slot is retired; any other would make the
            // next restamp disagree with the allocation.
            if (
                pile === 'sideboard' && card.equipmentAttackSlotId !== undefined
                && !(Array.isArray(run.removedAttackSlotIds)
                    && run.removedAttackSlotIds.includes(card.equipmentAttackSlotId))
            )
            {
                problems.push(
                    `sideboard[${i}].equipmentAttackSlotId '${card.equipmentAttackSlotId}' must be a retired slot`,
                );
            }
        }
    }
    // Each retired slot holds at most one set-aside basic: a second would be
    // pushed back into the deck before the restamp refused the duplicate.
    if (Array.isArray(run.sideboard))
    {
        const slots = new Set();
        run.sideboard.forEach((card, i) =>
        {
            const slot = card && card.equipmentAttackSlotId;
            if (slot === undefined)
            {
                return;
            }
            if (slots.has(slot))
            {
                problems.push(
                    `sideboard[${i}].equipmentAttackSlotId '${slot}' is held by another set-aside card`,
                );
            }
            slots.add(slot);
        });
    }
}

/** Phase: HP, mana and stamina pools stay within their maxima. */
function checkPoolBounds(run, problems)
{
    if (Number.isFinite(run.hp) && Number.isFinite(run.maxHp) && run.maxHp <= 0)
    {
        problems.push('maxHp must be > 0');
    }
    if (Number.isFinite(run.hp) && Number.isFinite(run.maxHp) && (run.hp < 0 || run.hp > run.maxHp))
    {
        problems.push('hp must be between 0 and maxHp');
    }
    if (run.maxHpAdjustment !== undefined && !Number.isInteger(run.maxHpAdjustment))
    {
        problems.push('maxHpAdjustment must be an integer');
    }
    if (run.damageBySchoolAdd !== undefined)
    {
        for (const school of DAMAGE_SCHOOLS)
        {
            if (
                !Number.isInteger(run.damageBySchoolAdd[school])
                || run.damageBySchoolAdd[school] < 0
            )
            {
                problems.push(`damageBySchoolAdd.${school} must be a non-negative integer`);
            }
        }
        for (const school of Object.keys(run.damageBySchoolAdd))
        {
            if (!DAMAGE_SCHOOLS.includes(school))
            {
                problems.push(`damageBySchoolAdd.${school} is not a legal damage school`);
            }
        }
    }
    if (run.maxMana !== undefined && (!Number.isFinite(run.maxMana) || run.maxMana <= 0))
    {
        problems.push('maxMana must be > 0');
    }
    if (
        Number.isFinite(run.mana) && Number.isFinite(run.maxMana)
        && (run.mana < 0 || run.mana > run.maxMana)
    )
    {
        problems.push('mana must be between 0 and maxMana');
    }
    const staminaAbsent = run.stamina === undefined;
    const maxStaminaAbsent = run.maxStamina === undefined;
    if (staminaAbsent !== maxStaminaAbsent)
    {
        problems.push('stamina and maxStamina must both be present or both be absent');
    }
    if (run.maxStamina !== undefined && (!Number.isFinite(run.maxStamina) || run.maxStamina < 0))
    {
        problems.push('maxStamina must be >= 0');
    }
    if (
        Number.isFinite(run.stamina) && Number.isFinite(run.maxStamina)
        && (run.stamina < 0 || run.stamina > run.maxStamina)
    )
    {
        problems.push('stamina must be between 0 and maxStamina');
    }
}

/** Phase: flask charges and their capacity ledger. */
function checkFlaskCharges(run, problems, preLedger)
{
    if (run.flaskCharges !== undefined)
    {
        const f = run.flaskCharges;
        if (
            !f || !Number.isInteger(f.capacity) || f.capacity <= 0
            || !Number.isInteger(f.hp) || f.hp < 0 || !Number.isInteger(f.mana) || f.mana < 0
            || f.hp + f.mana !== f.capacity
            || !Number.isInteger(f.hpCurrent) || f.hpCurrent < 0 || f.hpCurrent > f.hp
            || !Number.isInteger(f.manaCurrent) || f.manaCurrent < 0 || f.manaCurrent > f.mana
        )
        {
            problems.push(
                'flaskCharges must satisfy hp + mana = capacity with bounded current counts',
            );
        }
        // `grown` — what the growth chain currently contributes (model/flaskgrowth.js).
        // Optional on pre-ledger saves only; syncFlaskGrowth treats absent as zero.
        const grownSound = f && f.grown && typeof f.grown === 'object'
            && Number.isInteger(f.grown.hp) && f.grown.hp >= 0
            && Number.isInteger(f.grown.mana) && f.grown.mana >= 0;
        if (f && f.grown !== undefined && !grownSound)
        {
            problems.push(
                'flaskCharges.grown must be { hp, mana } non-negative integers when present',
            );
        }
        // THE CAPACITY LEDGER — capacity is one stored number fed by two doors
        // (model/flaskgrowth.js, THE DOORS), and this is the check that it stays
        // accountable: base (born, createFlaskCharges) + grown (possession door)
        // + granted (moment door) must equal what is stored. A capacity no ledger
        // can explain is refused BY NAME — that red is the machine form of the
        // two-doors warning that used to live only in prose (SPEC §5.5.2): a
        // "cleanup" that re-derives capacity from the chain alone now fails the
        // first save it touches instead of silently deleting every granted charge.
        // Pre-ledger saves (v1/v2) carry no base/granted; they are admitted only
        // through the migration door (preLedger), where initializeRunFlaskCharges
        // attributes them once, by the stated rule, before the run is ever re-saved.
        if (f && f.base === undefined && f.granted === undefined)
        {
            if (!preLedger)
            {
                problems.push(
                    'flaskCharges is missing its capacity ledger (base, granted) — required at this schema version',
                );
            }
        }
        else if (f)
        {
            const baseSound = Number.isInteger(f.base) && f.base > 0;
            const grantedSound = Number.isInteger(f.granted) && f.granted >= 0;
            if (!baseSound)
            {
                problems.push('flaskCharges.base must be a positive integer');
            }
            if (!grantedSound)
            {
                problems.push('flaskCharges.granted must be a non-negative integer');
            }
            if (!grownSound)
            {
                problems.push('flaskCharges.grown must be present beside the capacity ledger');
            }
            else if (
                baseSound && grantedSound && Number.isInteger(f.capacity)
                && f.capacity !== f.base + f.grown.hp + f.grown.mana + f.granted
            )
            {
                problems.push(
                    `flaskCharges.capacity ${f.capacity} is not accounted for by its parts — `
                        + `base ${f.base} + grown ${
                            f.grown.hp + f.grown.mana
                        } + granted ${f.granted} `
                        + `= ${f.base + f.grown.hp + f.grown.mana + f.granted}`,
                );
            }
        }
    }
}

export function validateRunShape(run, {
    legacy = false,
    preLedger = legacy,
    preHpLedger = preLedger,
    preEquipmentPools = preHpLedger,
    preSeats = false,
    preZones = false,
    preSkills = false,
    preCoreTags = preSkills,
    preXpLevels = preCoreTags,
    preSideboard = preXpLevels,
    preRefinedStones = preSideboard,
    preShopKinds = preRefinedStones,
    preSigils = preShopKinds,
    preConsumables = preSigils,
    preTrainingPool = preConsumables,
    preAttunedSigils = preTrainingPool,
} = {})
{
    const problems = [];
    checkProfileAndCombatRules(run, problems);
    checkPendingCombatOutcome(run, problems);
    checkClassAndShopLedgers(run, problems, preShopKinds);
    checkRunShapeFields(run, problems, {
        legacy,
        preHpLedger,
        preEquipmentPools,
        preSeats,
        preZones,
        preSkills,
        preCoreTags,
        preXpLevels,
        preSideboard,
        preRefinedStones,
        preSigils,
        preConsumables,
        preTrainingPool,
        preAttunedSigils,
    });
    const attributesAbsent = checkAttributeModeAndInventories(run, problems);
    checkSideboardAndCollection(run, problems);
    checkAttributesMapAndEnteredCombat(run, problems, attributesAbsent);
    checkLevelAndSmithingCounters(run, problems);
    checkEquipmentUpgradesAndMounts(run, problems);
    checkDeferredProgression(run, problems);
    checkPendingReward(run, problems);
    checkDeckAndSideboardCards(run, problems);
    checkPoolBounds(run, problems);
    checkFlaskCharges(run, problems, preLedger);
    if (run.energyMax !== undefined && (!Number.isInteger(run.energyMax) || run.energyMax < 0))
    {
        problems.push('energyMax must be a non-negative integer');
    }
    if (
        run.drawPerTurn !== undefined
        && (!Number.isInteger(run.drawPerTurn) || run.drawPerTurn < 0)
    )
    {
        problems.push('drawPerTurn must be a non-negative integer');
    }
    return problems;
}

export function serializeRun(run, { inline = false, hasCopy = null } = {})
{
    // What is written is what the legacy fields say NOW — a writer between two
    // saves touches `relics` or the loadout, never `zones` (syncZones's contract).
    syncZones(run);
    return JSON.stringify(inline ? run : compactRun(run, hasCopy));
}

export function initializeRunFlaskCharges(run, registries)
{
    if (!run.flaskCharges)
    {
        const wasFlasks = structuredClone(run.flasks || []);
        const allocation = registries.classes.get(run.class).startingFlaskAllocation;
        run.flaskCharges = createFlaskCharges(registries.balance, allocation);
        const legacy = run.flasks || [];
        run.flaskCharges.hpCurrent = Math.min(
            run.flaskCharges.hp,
            legacy.filter((f) => f && chargeKindForFlask(registries, f.flaskId) === 'hp').length,
        );
        run.flaskCharges.manaCurrent = Math.min(
            run.flaskCharges.mana,
            legacy.filter((f) => f && chargeKindForFlask(registries, f.flaskId) === 'mana').length,
        );
        run.flasks = (run.flasks || []).filter((f) =>
            f && chargeKindForFlask(registries, f.flaskId) == null
        );
        // ONE OF THE THREE UNGATED HEALS. `flaskCharges` is optional in RUN_SHAPE
        // with no schemaVersion gate, so this fires on a CURRENT-schema save that
        // has lost the field, not only on the pre-ledger save it was written for —
        // and every spent charge comes back. It is allowed to; it may not be quiet
        // about it.
        note(run, {
            kind: 'heal',
            site: 'state.js:initializeRunFlaskCharges',
            field: 'flaskCharges',
            was: undefined,
            now: {
                hp: run.flaskCharges.hp,
                mana: run.flaskCharges.mana,
                hpCurrent: run.flaskCharges.hpCurrent,
                manaCurrent: run.flaskCharges.manaCurrent,
            },
            why: `absent in the save: rebuilt from the class allocation, currents reconstructed from ${wasFlasks.length} legacy run.flasks entr(ies)`,
        });
    }
    // ═══ THE ONE-TIME ATTRIBUTION — pre-ledger saves (v1/v2), stated, not
    // silent. A v2 save stores capacity with no ledger: chain growth always
    // wrote `grown`, but the moment door (op addFlaskCapacity — event
    // effects) recorded nothing. The rule, in full:
    //   base    = the current authored balance.flaskCapacity, clamped to
    //             capacity − grownTotal — the best witness available for what
    //             the vessel was born holding, never allowed to invent charges.
    //   granted = capacity − grownTotal − base — every charge that base and the
    //             chain's own ledger cannot account for is attributed to the
    //             moment door, because the moment door was the untracked one.
    // Honest defaults of the clamp: a balance retuned UP since the save yields
    // base = capacity − grownTotal and granted 0 (the save keeps its capacity,
    // nothing is invented); a granted surplus lands in granted, which is where
    // it came from. Runs once per save, before the run can be re-serialized;
    // from then on validateRunShape enforces capacity === base + grown + granted.
    {
        const f = run.flaskCharges;
        if (f.base === undefined && f.granted === undefined)
        {
            const grownTotal =
                f.grown && Number.isInteger(f.grown.hp) && Number.isInteger(f.grown.mana)
                    ? f.grown.hp + f.grown.mana
                    : 0;
            if (grownTotal >= f.capacity)
            {
                // The chain's own ledger cannot fit under the stored capacity — that is
                // corruption of exactly the class this ledger polices, not a migration.
                throw new Error(
                    `flaskCharges.grown total ${grownTotal} meets or exceeds capacity ${f.capacity} — pre-ledger save is unaccountable`,
                );
            }
            f.base = Math.min(flaskCapacity(registries.balance), f.capacity - grownTotal);
            f.granted = f.capacity - grownTotal - f.base;
            note(run, {
                kind: 'heal',
                site: 'state.js:initializeRunFlaskCharges(attribution)',
                field: 'flaskCharges.base/granted',
                was: undefined,
                now: { base: f.base, granted: f.granted, grownTotal, capacity: f.capacity },
                why: 'pre-ledger save: capacity was attributed once — base from the current authored balance, the unaccounted remainder to the moment door',
            });
        }
    }
    // Loaded runs re-derive the chain here — the load door. A save carrying a
    // relic whose growth row was authored after it was written grows on load;
    // a save whose growth source no longer exists shrinks back, currents bounded.
    syncFlaskGrowth(registries, run);
    return run.flaskCharges;
}

// The feature upgrades a load applied, carried to the load door's ledger and deleted there.
export const FEATURE_UPGRADES_KEY = 'featureModelUpgrades';

/**
 * deserializeRun(json, lookup, { featureCatalog, keepFeatureUpgrades }) → run object. Throws on parse failure, unknown
 * schemaVersion, or a run that doesn't match RUN_SHAPE (save.js turns any
 * throw here into an archive-and-refuse, so a bad save is never silently lost).
 */
export function migrateRunSchema(
    run,
    {
        featureCatalog: catalog = featureCatalog,
        keepFeatureUpgrades = false,
    } = {},
)
{
    if (!run || typeof run !== 'object')
    {
        throw new Error('Corrupt run save');
    }
    const v = run.schemaVersion;
    if (!Number.isInteger(v) || v < RUN_SCHEMA_FIRST || v > RUN_SCHEMA_VERSION)
    {
        throw new Error(
            `Unknown run schemaVersion ${run.schemaVersion} (supported: ${
                Array.from({ length: RUN_SCHEMA_VERSION }, (_, index) => index + 1).join(', ')
            })`,
        );
    }
    const originalVersion = run.schemaVersion;
    const legacy = v < RUN_SCHEMA_LEGACY_END;
    const preLedger = v < RUN_SCHEMA_FLASK_LEDGER; // v2: no flaskCharges capacity ledger yet
    const preHpLedger = v < RUN_SCHEMA_HP_LEDGER;
    const preEquipmentPools = v < RUN_SCHEMA_EQUIPMENT_POOLS;
    // v5 and older: no seatOrder. Admitted here; FILLED at the load door
    // (save.js), which has the registries this file does not (SPEC §13.4).
    const preSeats = v < RUN_SCHEMA_SEATS;
    // v6 and older: no zones. Filled HERE, not at the load door, because the
    // projection reads only the run's own fields (projectZones is registry-free).
    const preZones = v < RUN_SCHEMA_ZONES;
    // v7 and older: no skill ledger. Filled HERE with the empty ledger — a run
    // that never recorded a hit has none, and the shape wants the object.
    const preSkills = v < RUN_SCHEMA_SKILLS;
    // v8 and older: no class tree picks. Filled HERE with none (plan phase 5b).
    const preCoreTags = v < RUN_SCHEMA_CORE_TAGS;
    // v9 and older: levels were bought with cinders and counted in `levelUps`.
    // Filled HERE (plan phase 6): the displayed level those purchases reached,
    // no XP toward the next, nothing waiting — the points were spent as bought.
    const preXpLevels = v < RUN_SCHEMA_XP_LEVELS;
    // v10 and older: no sideboard. Filled HERE with none (SPEC §14.1): a run the
    // deck editor never touched has no owned card out of its deck.
    const preSideboard = v < RUN_SCHEMA_SIDEBOARD;
    // v11: no level-card rows could be written (SPEC §15.1); nothing to fill.
    // v12 and older: no refined-stone purse. Filled HERE with 0 (SPEC §15.3):
    // no refined stone was ever paid before the purse existed.
    const preRefinedStones = v < RUN_SCHEMA_REFINED_STONES;
    // v13 and older: a shop stock without a kind. Filled HERE (SPEC §14.2): it
    // is a market offering today's shelves, and its shelves are kept as saved.
    const preShopKinds = v < RUN_SCHEMA_SHOP_KINDS;
    // v14 and older: no sigil inventory. Filled HERE (SPEC §14.3): a run that
    // could not buy a sigil owns none and has cut no slot.
    const preSigils = v < RUN_SCHEMA_SIGILS;
    // v15 and older: no consumables, no companions. Filled HERE (SPEC §14.3): a
    // run that could not buy either holds none.
    const preConsumables = v < RUN_SCHEMA_CONSUMABLES;
    // v16: no blacksmith stock could be written (SPEC §14.4); nothing to fill.
    // v17 and older: no training pool. Filled HERE with 0 (SPEC §14.5): no
    // respec could have refunded anything before the wise master existed.
    const preTrainingPool = v < RUN_SCHEMA_TRAINING_POOL;
    // v18 and older: no attuned sigils. Filled HERE with [] (SPEC §15.4): no
    // legendary could be attuned before the Sigils panel existed.
    const preAttunedSigils = v < RUN_SCHEMA_ATTUNED_SIGILS;
    // v19 and older: no dealt-deck rule. Nothing is filled HERE: the heal
    // needs the deck's own attack slots, so the load door does it once
    // (engine/save.js, the POOL-BUILT DECK block), reading this version from
    // migratedFromRunSchemaVersion. A Standard run has nothing to migrate.
    // v23 → v24: no relic choices could be written before (SPEC §6); nothing to fill.
    // v25 → v26: the stored form may hold a reference to the pinned game profile
    // instead of the profile (model/runStorage.js); deserializeRun expands it
    // before this runs, so there is nothing to fill. The bump exists so an OLDER
    // build refuses and keeps a v26 slot (save.js 'newer') rather than reading a
    // run with no pinned profile as corrupt and archiving it.
    // v26 → v27: nothing is filled HERE; the load door records the armour the
    // old ownership rule granted, which needs the registries.
    if (run.combatExpansionVersion === 2)
    {
        bringCombatExpansionRulesForward(run.combatExpansionRules);
        // A run saved in (or just after) a fight carries its own frozen copy in
        // the combat snapshot; bring those forward by the same narrow migration.
        for (const holder of [run.combatEntered, run.combatPendingOutcome])
        {
            if (holder?.snapshot?.combatExpansionVersion === 2)
            {
                bringCombatExpansionRulesForward(holder.snapshot.combatExpansionRules);
            }
        }
    }
    // A saved fight's own stances, counters, carriers and tags read the range
    // rename the same way (combatRanges.js), in memory only.
    for (const holder of [run.combatEntered, run.combatPendingOutcome])
    {
        if (holder?.snapshot)
        {
            bringRangesForward(holder.snapshot);
            bringStancesForward(holder.snapshot);
        }
    }
    if (preShopKinds)
    {
        bringShopStockForward(run);
    }
    // Status rows added to the shipped rule table after a v2 run began join its frozen copy.
    if (run.combatExpansionVersion === 2)
    {
        for (const holder of [run, run.combatPendingOutcome?.snapshot, run.combatEntered?.snapshot])
        {
            backfillCombatStatusRuleRows(holder);
        }
    }
    // Feature steps run before the shape check, so a later tightened check never refuses a save
    // that a step was written to fix.
    const featureUpgrades = MigrateRunFeatures(run, catalog);
    StampFeatureModelVersions(run, catalog);
    const problems = validateRunShape(run, {
        legacy,
        preLedger,
        preHpLedger,
        preEquipmentPools,
        preSeats,
        preZones,
        preSkills,
        preCoreTags,
        preXpLevels,
        preSideboard,
        preRefinedStones,
        preShopKinds,
        preSigils,
        preConsumables,
        preTrainingPool,
        preAttunedSigils,
    });
    if (preTrainingPool && (run.trainingPool === undefined || run.trainingPool === null))
    {
        run.trainingPool = 0;
    }
    if (preAttunedSigils && (run.attunedSigils === undefined || run.attunedSigils === null))
    {
        run.attunedSigils = [];
    }
    if (preSigils && (run.sigils === undefined || run.sigils === null))
    {
        run.sigils = [];
    }
    if (preConsumables && (run.consumables === undefined || run.consumables === null))
    {
        run.consumables = {};
    }
    if (preConsumables && (run.companions === undefined || run.companions === null))
    {
        run.companions = [];
    }
    if (preSigils && (run.sigilSlots === undefined || run.sigilSlots === null))
    {
        run.sigilSlots = {};
    }
    if (preSkills && (run.skills === undefined || run.skills === null))
    {
        run.skills = {};
    }
    if (preCoreTags && (run.coreTags === undefined || run.coreTags === null))
    {
        run.coreTags = [];
    }
    if (preSideboard && (run.sideboard === undefined || run.sideboard === null))
    {
        run.sideboard = [];
    }
    if (
        preRefinedStones
        && (run.smithingStonesRefined === undefined || run.smithingStonesRefined === null)
    )
    {
        run.smithingStonesRefined = 0;
    }
    if (preXpLevels && (run.level === undefined || run.level === null))
    {
        run.level = {
            xp: 0,
            level: 1 + (Number.isInteger(run.levelUps) && run.levelUps > 0 ? run.levelUps : 0),
            unspentPoints: 0,
        };
    }
    if (problems.length)
    {
        throw new Error(`Malformed run save: ${problems.join('; ')}`);
    }
    delete run[FEATURE_UPGRADES_KEY];
    // Only the load door reads the upgrades; other readers must not write them back into bytes.
    if (keepFeatureUpgrades && featureUpgrades.length > 0)
    {
        run[FEATURE_UPGRADES_KEY] = featureUpgrades;
    }
    // The projection is re-derived at every load. A schema-7 save that carried
    // zones disagreeing with its legacy fields (an edit by hand; serializeRun
    // cannot write one) is brought back to what the authoritative fields say,
    // and the disagreement is left on the run for the load door's ledger to
    // note — this file has no open ledger. Never a refusal: the truth is the
    // legacy fields, and they are intact.
    const carried = preZones ? undefined : { zones: run.zones, collection: run.collection };
    if (syncZones(run) && carried)
    {
        run.reprojectedZones = carried;
    }
    if (originalVersion !== RUN_SCHEMA_VERSION)
    {
        run.migratedFromRunSchemaVersion = originalVersion;
        run.schemaVersion = RUN_SCHEMA_VERSION;
    }
    return run;
}

export function deserializeRun(json, lookup = null, options = {})
{
    return migrateRunSchema(expandStoredRun(JSON.parse(json), lookup), options);
}

// ---------------------------------------------------------------------------
// Combat entities (instances reference defs by id — SPEC §3.3)
// ---------------------------------------------------------------------------

/**
 * Player combat entity. statuses: { [statusId]: { stacks, duration?, meter? } }.
 *
 * `poiseMax` (optional) stamps the player's Poise vessel — the REAL-BUT-EMPTY
 * seat: max is the equipment/relic stagger threshold (createCombat derives it
 * from playerPoiseThresholdReceipt), value is 0 and HAS NO WRITER — the engine
 * deals Poise damage to enemies only (actions.js dealPoiseDamage gates on
 * kind). The vessel exists so the HUD can tell the truth he asked to see
 * ("poise (very skinny bar) under the health bar", D10.4; "should also effect
 * player too", D17 q5); the mechanics that will one day move the value —
 * stagger, resistance, poise damage against players — are combat design dealt
 * elsewhere and deliberately NOT introduced by this seat. 0 stamps NO meter:
 * a zero-threshold player has no vessel, and the HUD's refusal path renders
 * it ABSENT rather than as an empty trough.
 */
export function createPlayerCombatEntity({
    classId,
    classUnequipped = false,
    maxHp,
    hp,
    maxMana,
    mana,
    maxStamina,
    stamina,
    relicIds = [],
    flasks = [],
    flaskCharges = null,
    energyMax,
    drawPerTurn,
    poiseMax = 0,
    damageBySchoolAdd = {},
    itemUpgradeLevels = {},
    critRules = null,
})
{
    if (!Number.isInteger(energyMax) || energyMax < 0)
    {
        throw new Error('Player combat entity requires stamped non-negative integer energyMax');
    }
    if (!Number.isInteger(drawPerTurn) || drawPerTurn < 0)
    {
        throw new Error('Player combat entity requires stamped non-negative integer drawPerTurn');
    }
    const entity = {
        id: 'player',
        kind: 'player',
        classId,
        ...(classUnequipped ? { classUnequipped: true } : {}),
        hp: hp != null ? hp : maxHp,
        maxHp,
        mana: mana != null ? mana : maxMana,
        maxMana,
        stamina: stamina ?? maxStamina ?? energyMax,
        maxStamina: maxStamina ?? energyMax,
        block: 0,
        energy: 0,
        energyMax,
        drawPerTurn,
        statuses: {},
        stanceId: null,
        relicIds: [...relicIds],
        itemUpgradeLevels: { ...itemUpgradeLevels },
        damageBySchoolAdd: Object.fromEntries(
            DAMAGE_SCHOOLS.map((school) => [school, damageBySchoolAdd[school] || 0]),
        ),
        flasks: flasks.map((f) => ({ ...f })),
        flaskCharges: flaskCharges ? { ...flaskCharges } : null,
        // A skill feat's critical-hit rules (SPEC §13.4o), absent without one.
        ...(Array.isArray(critRules) && critRules.length
            ? { critRules: structuredClone(critRules) }
            : {}),
        counters: {
            cardsPlayedThisTurn: 0,
            cardsPlayedThisCombat: 0,
            attacksPlayedThisCombat: 0,
            staminaSpentThisTurn: 0,
        },
        alive: true,
    };
    stampPlayerPoiseMax(entity, poiseMax);
    return bindTurnStamina(entity);
}

/**
 * stampPlayerPoiseMax(entity, max) — the ONE way the player's Poise vessel is
 * (re)sized, at entity creation and at the single mid-fight door equipment
 * moves through (doSwapArmament). Max only: the accumulated value rides —
 * today it is always 0 because nothing writes it, and this helper must keep
 * being value-preserving so the future writer's build-up survives a swap.
 * A non-positive max REMOVES the meter: no vessel, the HUD refusal renders
 * ABSENT (never an empty trough).
 */
export function stampPlayerPoiseMax(entity, max)
{
    if (Number.isInteger(max) && max > 0)
    {
        // THE GROWTH SURVIVES THE RESTAMP. A fill widens the vessel by
        // balance.poise.growthMult and records the factor on the meter; the
        // receipt only ever knows the BASE, so a swap of armaments (or a
        // restored fight) would otherwise hand a staggered player their
        // opening threshold back and make the next break cheaper (Codex, #1203).
        const growths = (entity.poiseMeter && entity.poiseMeter.growths) || 0;
        const step = (entity.poiseMeter && entity.poiseMeter.growthMult) || 1.25;
        // Older phase-8 snapshots carried a combined factor instead of a count.
        // Preserve it as a prefix when later fills add counted growth steps.
        const legacyGrowth = entity.poiseMeter?.growth || 1;
        let grownMax = Math.ceil(max * legacyGrowth);
        for (let i = 0; i < growths; i++)
        {
            grownMax = Math.ceil(grownMax * step);
        }
        const value = entity.poiseMeter
            ? Math.max(0, Math.min(entity.poiseMeter.value, grownMax))
            : 0;
        entity.poiseMeter = {
            value,
            max: grownMax,
            ...(growths ? { growths, growthMult: step } : {}),
            ...(legacyGrowth !== 1 ? { growth: legacyGrowth } : {}),
        };
    }
    else
    {
        delete entity.poiseMeter;
    }
}

/**
 * Enemy combat entity. `poiseMeter` is the engine-level build-up meter fed by
 * the poiseDamage opcode (SPEC §3.7, §4.4); everything else about Stagger is
 * content data.
 */
export function createEnemyCombatEntity(
    {
        instanceId,
        enemyId,
        hp,
        poiseMax,
        arcaneExposure,
        damageResistanceBySchool,
        weaknesses,
        damageMult = 1,
        level = 1,
    },
)
{
    const entity = {
        id: instanceId,
        kind: 'enemy',
        enemyId,
        level: Number.isSafeInteger(level) && level > 0 ? level : 1,
        hp,
        maxHp: hp,
        block: 0,
        statuses: {},
        poiseMeter: { value: 0, max: poiseMax },
        movesHistory: [],
        performedMoves: [], // moves that resolved (movesHistory is rolls)
        intent: null,
        pendingMove: null, // delayed-move commitment: { moveId, resolveOnTurn }
        skipNextTurn: false, // set by a poise-meter fill; consumed by the enemy turn
        unlockedMoves: [],
        alive: true,
    };
    if (arcaneExposure)
    {
        entity.arcaneExposure = arcaneExposure.mode === 'configured'
            ? { ...structuredClone(arcaneExposure), value: 0 }
            : { mode: 'immune' };
    }
    if (damageResistanceBySchool)
    {
        entity.damageResistanceBySchool = { ...damageResistanceBySchool };
    }
    // Authored weaknesses (SPEC 5.3, model/enemyWeaknessRules.js): read by engine/weaknesses.js.
    if (Array.isArray(weaknesses) && weaknesses.length)
    {
        entity.weaknesses = structuredClone(weaknesses);
    }
    // A fight-wide move-damage scale (SPEC §13.3 balance.bossTiers). Stamped
    // only when it is not 1, so every unscaled enemy — and every snapshot
    // written before the row existed — keeps its exact shape.
    if (damageMult !== 1)
    {
        entity.damageMult = damageMult;
    }
    return entity;
}

/**
 * enemyMoveDamage(enemy, move) → the per-hit base damage this enemy's move
 * deals: the authored number, scaled by the entity's `damageMult` when it has
 * one (rounded, never below 1). null for a move with no damage. The one place
 * an enemy's move damage is read, so the intent, the hit and the move card
 * cannot disagree.
 */
export function enemyMoveDamage(enemy, move)
{
    if (!move || move.damage == null)
    {
        return null;
    }
    const mult = enemy && Number.isFinite(enemy.damageMult) ? enemy.damageMult : 1;
    if (mult === 1 || !(move.damage > 0))
    {
        return move.damage;
    }
    return Math.max(1, Math.round(move.damage * mult));
}
