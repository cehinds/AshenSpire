// src/model/schemas.js — entity schemas + contractual closed sets (SPEC §3.3–§3.7)
//
// Plain-JS validator descriptors (no libraries). Each schema is a tree of
// descriptor nodes interpreted by model/validate.js:
//
//   { k: 'str' } | { k: 'num', int?: true, finite?: true } | { k: 'bool' } | { k: 'any' }
//   { k: 'enum', values: [...] }
//   { k: 'arr', of: node, len?: n }
//   { k: 'map', of: node }                    // { anyKey: node }
//   { k: 'obj', fields: { name: node } }      // node.opt marks optional field
//   { k: 'union', anyOf: [nodes] }
//   { k: 'ref', reg: 'cards' | ... }          // id cross-reference (dangling check)
//   { k: 'effects' } | { k: 'triggers' } | { k: 'predicate' } | { k: 'formulaOrNum' }
//
// The engine contains no entity-specific code (design law §3.1(2)); these
// closed sets are the entire vocabulary content may use.
//
// Headless: no document/window/localStorage/timers.

// ---------------------------------------------------------------------------
// Closed sets (contractual — extending any of these is an engine PR)
// ---------------------------------------------------------------------------

// Effect DSL opcodes (SPEC §3.4).
import { NODE_TYPES, ANCHOR_KINDS } from './floorplan.js';
import { ratingIds } from './ratingFormula.js';

/** Presentation schools carried explicitly by equipment-bound card profiles. */
export const DAMAGE_SCHOOLS = Object.freeze(['physical', 'magic', 'arcane', 'holy', 'fire']);
export const RELIC_MODIFIER_TAGS = Object.freeze([
    'resource.flat',
    'resource.attributeTier',
    'damage.school.flat',
]);
// The bar vocabulary lives with the readers it describes (model/resources.js),
// so the schema and the engine cannot drift into two homes. resources.js
// imports nothing — no cycle.
import { RESOURCE_WEIGHTS, HUD_SURFACES } from './resources.js';
// The disclosure tiers live with the split they describe (model/disclosure.js),
// so the schema and the screen cannot drift into two homes — same reasoning as
// the bar vocabulary above. disclosure.js imports nothing — no cycle.
import { DISCLOSURE_TIERS } from './disclosure.js';

export const COMBAT_OPCODES = Object.freeze([
    'damage',
    'block',
    // A Poise / Ward guard (the Dodge Roll): absorbs physical / magical impact
    // before the matching meter fills, until the owner's next turn.
    'gainPoise',
    'gainWard',
    // Refills Poise (the Poise twin of gainWard's restore); never a guard.
    'restorePoise',
    'gainBarrier',
    // Counter / Reflect stack counts on the combat entity (owner 2026-10-31): gainCounterStacks is the Counter card's own
    // rider (amount defaults to the owner's Block); applyReflect is authored.
    'gainCounterStacks',
    'applyReflect',
    'buildup',
    'wardDamage',
    'completeCombatAction',
    'grantRollMode',
    'retain',
    'dodgeRoll',
    'moveEngagement',
    'swapRows',
    'pullEnemy',
    'applyStatus',
    'changeAttribute',
    'removeStatus',
    'grantCardCharge',
    'modifyCards',
    'castLinkedSpell',
    'addBurden',
    'revealIntent',
    'moveCards',
    'draw',
    'discard',
    'exhaust',
    'addCard',
    'gainEnergy',
    'restoreMana',
    'restoreStamina',
    'loseHp',
    'heal',
    'shuffleDiscardIntoDraw',
    'enterStance',
    'poiseDamage',
    'stagger',
    // Arcane Exposure buildup dealt directly, not by a hit (plan phase 8): a
    // focus property spreads a break to the other foes (`resonance`).
    'arcaneBuildup',
]);

export const RUN_OPCODES = Object.freeze([
    'addCinders',
    'addCardToDeck',
    'removeCardFromDeck',
    'upgradeCard',
    // W25-R: raise one owned card's rank (Core 2); `cost` cinders are paid only when a card rises.
    'rankUpCard',
    'addRelic',
    'addFlask',
    'addFlaskCapacity',
    'loseMaxHpPct',
    'startCombat',
    // Plan phase 5c: the class swap — an event or a boss's gift, never a menu.
    'swapClass',
    // Plan phase 7: the grace refill as a rule's effect — the `restFlasks`
    // location tag fires it on `arrived`. Idempotent (a top-up), so a re-entry
    // cannot double-pour.
    'refillFlasks',
]);

export const OPCODES = Object.freeze([...COMBAT_OPCODES, ...RUN_OPCODES]);

// Effect target refs (SPEC §3.4; 'owner'/'player' appear in status hooks and
// enemy phase effects).
export const TARGETS = Object.freeze([
    'self',
    'enemy',
    'allEnemies',
    'randomEnemy',
    'player',
    'owner',
    'allAllies',
    'ally', // co-op: a chosen living teammate; resolves to self in solo play
    // Every living enemy EXCEPT the one the firing event names (and the action's
    // own target): a break's ripple reaches the others, never the broken one.
    'otherEnemies',
    'otherEnemy',
]);

// Event bus events emitted by executed actions (SPEC §3.10).
export const EVENTS = Object.freeze([
    'ashenBlightPaid',
    'barrierGained',
    'barrierBroken',
    'wardBroken',
    'wardHpChanged',
    'poiseBroken',
    'blockBroken',
    'enemyInterrupted',
    'controlRecovered',
    'controlResolveScheduled',
    'persistentWardChanged',
    'persistentPoiseChanged',
    'statusGaugeFilled',
    'statusPoiseBreak',
    'statusPressure',
    'statusRecoveryRolled',
    'combatAvoidanceResolved',
    'combatEngagementMoved',
    'combatRowChanged',
    'combatAdvancedChanged',
    'combatRetreatGranted',
    'combatRangeReturnUnavailable',
    'combatRangeActionUnavailable',
    'combatCounterArmed',
    'combatCounterConsumed',
    'combatCounterTriggered',
    'combatWardStripped',
    'combatMatchupApplied',
    'combatDamageRider',
    'evadeGained',
    'attackEvaded',
    'counterStacksChanged',
    'reflectStacksChanged',
    'reflectTriggered',
    'impactDealt',
    'manaRecovered',
    // A skill feat's critical hit landed (SPEC §13.4o).
    'critHit',
    'combatStart',
    'combatEnd',
    'playerTurnStart',
    'playerTurnEnd',
    'enemyTurnStart',
    'enemyTurnEnd',
    'enemyMoveStarted',
    'enemyMoveEnded',
    'combatHitStarted',
    'combatContactPrepared',
    'enemyActorTurnStarted',
    'combatReactionOffered',
    'combatReactionChosen',
    // SPEC §4.10: why no reaction was offered; a Smash broke physical Guard.
    'combatReactionUnavailable',
    'combatGuardBroken',
    'proposalHitAvoided',
    'enemyBurdenAdded',
    'enemyBurdenDrawn',
    'enemyBurdenBlocked',
    'intentRevealed',
    // SPEC §17 Contests: an insight contest (d20 + attributes + rank vs Poise + attributes + level) passed or failed.
    'contestPassed',
    'contestFailed',
    // SPEC combat log (owner, 2026-10-31): the rolls that were silent now say total vs DC.
    'critRolled',
    'perceptionRolled',
    'statusChanceRolled',
    'cardModified',
    'cardMoved',
    'cardDrawn',
    'cardPlayed',
    'cardPreparing',
    'cardResolved',
    'cardChargeConsumed',
    'hpOfferingPaid',
    'cardExhausted',
    'cardDiscarded',
    'deckShuffled',
    'armamentSwapped',
    'damageDealt',
    'blockGained',
    'hpLost',
    'healed',
    'statusApplied',
    'statusExpired',
    'statusRemoved',
    'meterFilled',
    'stanceEntered',
    'stanceExited',
    'enemySpawned',
    'enemyDied',
    'enemyStaggered',
    // Wave 3: the end of Broken (poise.breakRule "broken"): { targetId, targetKind }; the owner's Poise has refilled to full.
    'brokenEnded',
    // W25-F: the caster's elemental flux changed { targetId, element } (element null: cleared).
    'elementFluxChanged',
    // Enemy weaknesses (SPEC 5.3): a hit met a weakness { targetId, to, effect, amount }; a weakness took enemy Mana.
    'weaknessTriggered',
    'manaLost',
    // The player's poise meter filled (plan phase 8): { targetId, actionLoss,
    // statuses } — what balance.stagger.player took from them.
    'playerStaggered',
    // Threshold-proc vocabulary (#61 direction): the burst is ITS OWN event in
    // the damage record — never folded into the triggering hit (checkable
    // invariant). procResisted is the refusal receipt: applying points into an
    // active resistance answers visibly, never silently.
    'procBurst',
    'procResisted',
    'energyGained',
    'energySpent',
    'manaRestored',
    'manaSpent',
    'staminaSpent',
    'staminaRecovered', // framework Mana & Stamina rule: an idle turn's recovery
    'dodgeRolled', // framework Weight Class & Dodge Roll: the roll's receipt
    'arcaneExposureChanged',
    'arcaneExposureRefused',
    'arcaneBreak',
    'arcaneStagger',
    'arcaneImpact',
    // Plan phase 10a: a quest completed, once per quest per run. Emitted only by
    // the quest door (engine/quests.js completeQuest), for an event chain's
    // completing choice and an atlas quest's claimed reward alike.
    'questCompleted',
    // Plan phase 7: a location is a property carrier, mounted from arrival to
    // departure (engine/locations.js). `arrived` fires when the run reaches it,
    // `rested` when the player takes its Rest; what the place restores is the
    // sum of its tags' rules on these two events. Run-level only: no fight
    // emits either.
    'arrived',
    'rested',
    'flaskUsed',
    'relicTriggered',
    // SPEC §14.3: a revive token burned at the player's death point —
    // { targetId, consumableId, hp, left } — recorded in the combat log.
    'reviveSpent',
]);

// The events only the run-level door emits (engine/locations.js): a status,
// stance or enemy-phase hook naming one could never fire, so validate.js
// refuses it by name. A property rule may name them — that is how a location
// confers what it does.
export const RUN_LEVEL_EVENTS = Object.freeze(['arrived', 'rested']);

// Names a trigger's `on` may use (SPEC §3.6): every bus event, the owner-
// relative turn hooks, and the enemy-phase threshold trigger.
export const TRIGGER_EVENTS = Object.freeze([
    ...EVENTS,
    'ownerTurnStart',
    'ownerTurnEnd',
    'hpBelowPct',
]);

// Predicates (SPEC §3.6, closed set, combinable). The event* predicates gate
// triggers on their firing event's payload (e.g. a stance hook on damageDealt
// that only reacts to the owner's own attack hits).
export const PREDICATES = Object.freeze([
    'turnMetric',
    'chargeAvailable',
    'eventChargeConsumed',
    'eventDiscardExplicit',
    'enemyKilledWithStatus',
    'enemyNegativeStatusNew',
    'cardAbilityKindIs',
    'cardTargetsAllEnemies',
    'resourcePaid',
    'inStance',
    // The engagement band between the owner and `of` (default the target): melee, reach or ranged.
    'atRange',
    'hasStatus',
    'hasBlock',
    'hpBelowPct',
    'firstCardThisTurn',
    'firstAttackThisCombat',
    'cardTypeIs',
    // Plan phase 3c: the card's tags UNION the action snapshot's derived tags
    // (the grip's) — never the card row alone, never a tag written to a card.
    'cardTagIs',
    'everyNthCardThisCombat',
    'random',
    'eventIsAttack',
    'hpDamagePositive',
    // A `healed` event that healed something: applyHeal emits the event at
    // full HP with amount 0, and a once-per-combat rule must not spend itself
    // on it (plan phase 5a's Waxen Seal was the first to).
    'healPositive',
    // A `manaRestored` event that restored something: restoreMana emits the
    // event at full Mana with amount 0 (plan phase 5b's Attuned Mind).
    'manaPositive',
    'eventSourceIsOwner',
    'eventTargetIsOwner',
    'eventStatusIs',
    // Progression gates (plan phase 1a). They read the skill and class ledger
    // phase 4 adds to run state, and answer false until it exists.
    'skillLevelAtLeast',
    'classLevelAtLeast',
    'all',
    'any',
    'not',
]);

export const ABILITY_TURN_METRICS = Object.freeze([
    'tagPlays',
    'distinctTagPlays',
    'manaSpent',
    'discarded',
    'hpLostSinceTurnStart',
    'offeringsPaid',
    'cardsPlayed',
    'previousSpell',
    'turnStartHpPct',
    'sameCardPlays',
    'attacksPlayed',
    'cardPlaysCombat',
]);

// THE TREE (content/source/nodes.csv and its companions). Every tag is a node;
// a node's parent is its parentId and nothing else; the five tag tables, the
// property rules and the framework's property rows are views derived from it
// by tools/content-build.mjs. These are the closed sets its rows draw from.
//
// The verbs an edge may carry (nodeRelations.csv). The framework's own list
// (framework/schema.js RELATION_KINDS), stated here because the tree is
// authored in the content layer and validated in the model layer, neither of
// which may import the framework. tests/engine.test.js pins the two lists to
// each other.
export const NODE_RELATIONS = Object.freeze([
    'REQUIRES',
    'CONFLICTS_WITH',
    'PERMITS',
    'INHERITS',
    'REPLACES',
    'SUPPRESSES',
]);

// The framework's visibility and domain words a node may carry (nodes.csv),
// stated here for the same reason NODE_RELATIONS is: the tree is validated in
// the model layer, which may not import the framework. tests/engine.test.js
// pins them to framework/schema.js PROPERTY_VISIBILITIES / PROPERTY_DOMAINS.
export const NODE_VISIBILITIES = Object.freeze([
    'PRIMARY',
    'SECONDARY',
    'CONTEXTUAL',
    'INTERNAL',
    'DEBUG',
]);
export const NODE_DOMAINS = Object.freeze([
    'CLASSIFICATION',
    'DAMAGE',
    'ACTION_ROLE',
    'COST',
    'TARGETING',
    'LIFECYCLE',
    'SCALING',
    'EQUIPMENT',
    'STATUS',
    'PRESENTATION',
    'INTERNAL',
]);

// The columns each tree table may carry — a mis-spelt column (`parentid`)
// would otherwise make its node a silent root. validate.js's "Unknown field"
// discipline, for the seven tables.
export const TREE_COLUMNS = Object.freeze({
    nodes: [
        'id',
        'parentId',
        'label',
        'color',
        'glyph',
        'visibility',
        'priority',
        'domain',
        'aside',
        'blurb',
    ],
    nodeRelations: ['sourceId', 'relation', 'targetId', 'precedence'],
    familyNodes: ['family', 'nodeId'],
    nodeTerms: ['nodeId', 'playerTermId', 'tooltipTermId', 'template'],
    nodeVariables: ['nodeId', 'variable', 'role'],
    variableBindings: ['scope', 'scopeId', 'nodeId', 'variable', 'balancePath'],
});

// The scopes a variable binding may name (variableBindings.csv), in resolution
// order — highest wins. `default` is the shipped tuning and the only scope with
// rows today; the others are the shape per-copy tuning (a smithed relic, a
// class's own number) needs, declared and validated before anything writes one.
export const VARIABLE_SCOPES = Object.freeze(['default', 'class', 'upgrade', 'instance']);

// WHO MAY CARRY A PROPERTY TAG: every family. The four-carrier gate that lived
// here (armament, armour, relic, class — "a card never") is gone: a property
// tag is how the game is told what an object is and how it may be used, so
// there is no family it could not apply to. What the mount path can HOLD is a
// narrower, engine-side fact (engine/properties.js MOUNTABLE_KINDS) — a kind
// gains a mount by gaining a hold window, not by joining a list here.

// Relic passive keys — data the run systems (rewards, shops, shrines, map)
// and cost/flask math consult. Closed set; each key is generic capability,
// not entity behavior (law §3.1(2)).
//   *Mult keys multiply across relics; flags OR; reductions sum.
//
// THE SET AND THE SCHEMA WERE TWO COPIES AND ONLY ONE OF THEM ENFORCED
// ANYTHING (Viki, A8). `PASSIVE_KEYS` was a frozen list with no reader in the
// whole tree — `grep -rn PASSIVE_KEYS src tests tools` found its declaration and
// one comment — while `SCHEMAS.relic.passives` re-typed the same seven names by
// hand and did the actual refusing. A vocabulary nothing reads is decoration;
// worse, it is decoration a future author will edit *instead of* the schema, and
// then a legal-looking passive is silently inert. So the types come here, the
// list is derived from them, and the schema is built from the same object below:
// adding a passive is one row and the two cannot disagree about what exists.
export const PASSIVE_TYPES = Object.freeze({
    arBonus: 'num',
    drBonus: 'num',
    prBonus: 'num',
    poiseBonus: 'num',
    wardBonus: 'num',
    runeGainMult: 'num', // cinder rewards ×
    eliteExtraCardReward: 'bool', // flag: elites offer one extra card choice
    flaskPowerMult: 'num', // flask effect amounts ×
    revealUnknown: 'bool', // flag: '?' map nodes show their resolved type
    restHealMult: 'num', // rest healing × (every location's Rest; was shrineHealMult)
    // Rest refused: `true` denies every location's Rest; a list of location
    // tags (restHpPartial, …) denies only a place whose tag set holds one of
    // them, so a relic can forbid the shrine's rest and still allow the town's
    // (plan phase 7; was shrineNoRest, which had no filter).
    restDenied: 'boolOrTags',
    powerCostReduction: 'num', // Power cards cost N less (min 0)
    // Inert character-sheet projection only. Player state and combat deliberately
    // have no poise meter; enemy poise remains a separate engine system.
    poiseThresholdAdd: 'num', // additive equipment-receipt modifier
    // SIGNED, and deliberately not `swapCostReduction` beside its neighbour. His
    // sentence is *"costs more OR LESS depending on Talisman or starting relic"* —
    // a "reduction" of −1 to mean "one more" is a word arguing with its own value.
    // Deltas sum across relics; the total is added to the base and floored at 0.
    swapCostDelta: 'num', // a mid-fight armament swap costs N more (negative = less)
    // Arcane Exposure buildup per hit × (multiplies across sources). Read for the
    // hit's SOURCE by engine/actions.js applyArcaneExposure, relics and mounted
    // properties alike. The wand's `overcharge` property confers it (plan 1b).
    exposureBuildupMult: 'num',
    magicalImpactAdd: 'num',
    // Skill XP × for the tracks a carrier's own tags name (plan phase 5a): the
    // class card's `favored` property confers it, and engine/skillXp.js reads
    // it scoped to the mounts whose tags include the track — never unscoped.
    skillXpMult: 'num',
    retainBlockUpTo: 'num', // highest allowance wins at owner turn start
    // Owner 2026-11-20: picking the relic up queues N one-time card copies (cardCopyOnPickup), each a
    // reward door listing every card the player owns (model/cardCopyService.js).
    cardCopyOnPickup: 'num',
});

export const PASSIVE_KEYS = Object.freeze(Object.keys(PASSIVE_TYPES));

// The passives node's fields, DERIVED FROM PASSIVE_TYPES once and shared by
// every schema that carries passives (a relic, a property rule), so there is
// one home for what a passive may be and no second hand-typed copy to drift.
const passiveFields = Object.freeze(Object.fromEntries(
    Object.entries(PASSIVE_TYPES).map(([key, t]) => [key, {
        ...(t === 'bool'
            ? { k: 'bool' }
            : t === 'boolOrTags'
            ? { k: 'union', anyOf: [{ k: 'bool' }, { k: 'arr', of: { k: 'str' } }] }
            : { k: 'num' }),
        opt: true,
    }]),
));

// Status/stance modifier keys consulted by the generic damage/block math and
// turn loop (SPEC §3.7, §4.2). Semantics:
//   *Mult keys  — flat multipliers (NOT scaled by stacks), multiplied together.
//   *Add keys   — per-stack adders (value × stacks), summed.
//   skipTurn            — bool: owner (enemy) skips its move while present.
//   retainBlock         — bool: owner's block does not expire at its turn start.
//   blockCap            — number: hard cap on owner's total block (max of caps wins).
//   meterMaxGrowthDisabled — bool: while ANY combatant has it, meter thresholds
//                            (status meters and poise) do not grow on fill.
//
// THE SET AND THE SCHEMA WERE TWO COPIES AND ONLY ONE OF THEM ENFORCED
// ANYTHING — the same shape as the relic passives, found by tools/closedsets.mjs
// rather than by eye. `MODIFIER_KEYS` was a frozen list whose only mention in
// the tree was an import into validate.js that used it for nothing, while
// `modifiersSchema` below re-typed the same nine names by hand and did the
// actual refusing. So the types come here, the list is derived from them, the
// schema is built from the same object, and the engine's lookups check against
// it (engine/statuses.js): adding a modifier is one row, and the three cannot
// disagree about what exists.
export const MODIFIER_TYPES = Object.freeze({
    damageDealtMult: 'num',
    // Scales only spell-camp damage its owner deals (Silenced, design §2.4).
    spellDamageDealtMult: 'num',
    damageTakenMult: 'num',
    blockGainedMult: 'num',
    attackDamageAdd: 'num',
    blockAdd: 'num',
    poiseAdd: 'num',
    divineDamageAdd: 'num',
    magicDamageAdd: 'num',
    arcaneDamageAdd: 'num',
    skipTurn: 'bool',
    retainBlock: 'bool',
    blockCap: 'num',
    meterMaxGrowthDisabled: 'bool',
});

export const MODIFIER_KEYS = Object.freeze(Object.keys(MODIFIER_TYPES));

export const STACK_MODES = Object.freeze(['add', 'refresh', 'unique']);
// Instance-value display is presentation data, separate from engine keywords
// and from the mechanic that produced the value.
export const STATUS_VALUE_TOKENS = Object.freeze(['stacks', 'percent']);
export const STATUS_DURATION_TOKENS = Object.freeze(['turns']);

// ---------------------------------------------------------------------------
// Threshold-proc vocabulary (#61 direction, Constantine's words 2026-08-06)
// ---------------------------------------------------------------------------
// A proc status builds points to a fixed threshold; at the threshold the
// target takes percent-based damage as ITS OWN PROC (own event, own damage
// record entry — never folded into the triggering hit), the build-up RESETS
// TO ZERO (overflow dropped, threshold constant — deliberate delta vs the
// legacy `meter` block, which carried overflow and escalated ×1.5), and, if
// the target carries a listed creature tag, it gains a post-proc resistance
// status. Bleed, frost, and insanity are the first three rows.
//
// How the tag-scoped vulnerability composes with regular Vulnerable is a
// NAMED, VALIDATED rule per row, not an accident of arithmetic order:
//   multiplicative — dmg *= mult (composes like every shipped *Mult:
//                    flat per status, stack-count-invariant, sources multiply)
//   additive       — (mult−1) sums across additive sources, applied once.
export const VULN_STACKING = Object.freeze(['additive', 'multiplicative']);

// Creature tags used to be a frozen array here, and then a field on the enemy
// def. They are now nodes in the one tag tree (content/source/nodes.csv)
// carrying domain 'creature', authored in content/source/tagging.csv like every
// other tag and stamped onto the enemy at boot. Nothing about them is a schema
// field any more, which is why neither the enemy nor the profile declares one.
// model/tags.js gates them: an enemy and a proc row's `resistance.tags` may
// draw from that domain and no other.

export const CARD_TYPES = Object.freeze(['attack', 'skill', 'power', 'curse', 'status']);
export const CARD_RARITIES = Object.freeze(['starter', 'common', 'uncommon', 'rare', 'special']);
export const RELIC_RARITIES = Object.freeze(['starter', 'common', 'uncommon', 'rare', 'boss']);
// Sigils have their own closed rarity vocabulary (SPEC §14.3, §15.4); relic
// rarities are unchanged. `legendary` is §15.4's attuned sigil, which the
// market never stocks and validateContent refuses until that section lands.
export const SIGIL_RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'legendary']);
// Where a relic COMES FROM, as opposed to how rare it is. `reward` (the
// default when the field is absent) is every generic pool — elite and boss
// drops, the shop's stock, an event's "random relic". `quest` reserves the
// relic for the event choice that names it by id (E12): no generic pool may
// draw it, so the quest's promise is never pre-empted by a shop or a drop
// and then silently kept by `addRelic`'s duplicate-ignore. validate.js refuses
// a quest-pool relic that no event choice grants, because it would then be
// unreachable content.
// `core2` (owner 2026-10-25) is a relic only the Core 2 reward policy draws: rewards.json eligibility.relics.pools
// names it, so legacy and Core 1 never see it.
export const RELIC_POOLS = Object.freeze(['reward', 'quest', 'core2']);
export function relicInRewardPool(relic)
{
    return (relic.pool || 'reward') === 'reward';
}
export const FLASK_RARITIES = Object.freeze(['common', 'uncommon', 'rare']);
// What a flask IS, as opposed to how rare it is. The grace refill table
// (balance.graceRefill) names kinds, never ids, so "restore 3 hp flasks" keeps
// meaning the same thing when a second healing flask is authored.
//
// DERIVED, NOT AUTHORED, for every flask shipped today — model/gracerefill.js
// `flaskKindOf` reads the effects and only falls back to an explicit `kind:`
// override. Nothing in content/flasks.js carries this field.
//
// Mana is live run/combat state. `restoreMana` derives the Mana kind without
// confusing it with per-turn Energy; explicit `kind` remains the override.
export const FLASK_KINDS = Object.freeze(['hp', 'mana', 'utility']);

// The four growth sources of D17 message 6, his words in his order: "upgrade
// options via relics or quest events or talismans or flask seeds to increase
// the amount of charges." A growth row names ONE of these; a fifth source is a
// WORD (engine act: this set, the schema and model/flaskgrowth.js refusals in
// one act — Law 0 clause 2), never a row. Two of the four are declared ahead
// of their content on purpose — see flaskGrowthRefusals for which, and why.
export const FLASK_GROWTH_SOURCES = Object.freeze(['relic', 'questEvent', 'talisman', 'flaskSeed']);
export const INTENT_KINDS = Object.freeze(['attack', 'block', 'buff', 'debuff', 'unknown']);
export const ENCOUNTER_POOLS = Object.freeze(['normal', 'elite', 'boss']);
export const PILES = Object.freeze(['draw', 'hand', 'discard', 'exhaust']);
export const PILE_POSITIONS = Object.freeze(['top', 'bottom', 'random']);

// Keyword ids with fixed engine semantics (SPEC §3.7 note, §4.3). Content's
// keywords registry supplies display names + tooltips only; the engine keys
// on these lowercase ids.
export const ENGINE_KEYWORDS = Object.freeze([
    'exhaust',
    'ethereal',
    'innate',
    'retain',
    'unplayable',
]);

// SFX layer vocabulary (#46). A recipe (content/sfx.js) is a non-empty array
// of layers; each layer is one of these two kinds, and the closed sets below
// are the entire vocabulary a recipe may use — a new synthesis word (a third
// kind, a new field) is an engine change (Law 1 clause 1).
export const SFX_LAYER_KINDS = Object.freeze(['tone', 'noise']);
export const SFX_WAVE_TYPES = Object.freeze(['sine', 'square', 'sawtooth', 'triangle']);

// Registry type names (bundle keys holding arrays of defs).
export const REGISTRY_TYPES = Object.freeze([
    'attributes',
    'creationModes',
    'cards',
    // HUD resource bars as data (content/resources.js). A registry, not a balance
    // sub-object, because a bar is an entry with an id — and because that is what
    // makes "add a row, a bar appears" the same act as adding any other content.
    'resources',
    'relics',
    'statuses',
    'stances',
    'keywords',
    'enemies',
    'encounters',
    'events',
    'flasks',
    'classes',
    // The seats (SPEC §13.1): a region with its content. A registry so that an
    // encounter's `seat` is a ref the validator resolves like any other id.
    'seats',
]);

// Per-opcode field contracts used by validate.js. `refs` maps a field to the
// registry its value must resolve in. Common fields allowed on any opcode:
// op, target, amount, if, repeat (SPEC §3.4).
export const EFFECT_SPECS = Object.freeze({
    // `tags` scopes the hit for tag-scoped vulnerability (frost/insanity
    // exposure): values must exist in the card-tag registry (one vocabulary,
    // two carriers — card chips for display, effect tags for combat).
    damage: {
        allowed: ['hits', 'tags', 'attack', 'breakBlock', 'breakPoise', 'blockBreak'],
        required: ['amount'],
        refs: {},
    },
    block: { allowed: [], required: ['amount'], refs: {} },
    // `amount` plus the card's Block rating bonus (engine/actions.js
    // computeMeterGuardGain), held as entity.poiseGuard / entity.wardGuard.
    gainPoise: { allowed: [], required: ['amount'], refs: {} },
    gainWard: { allowed: ['oncePerCombat'], required: ['amount'], refs: {} },
    restorePoise: { allowed: ['oncePerCombat'], required: ['amount'], refs: {} },
    grantRollMode: { allowed: ['roll', 'advantage', 'disadvantage'], required: ['roll'], refs: {} },
    retain: { allowed: [], required: ['amount'], refs: {} },
    gainBarrier: { allowed: [], required: ['amount'], refs: {} },
    gainCounterStacks: { allowed: ['amount'], required: [], refs: {} },
    applyReflect: { allowed: [], required: ['amount'], refs: {} },
    wardDamage: { allowed: [], required: ['amount'], refs: {} },
    completeCombatAction: { allowed: [], required: [], refs: {} },
    buildup: {
        allowed: [
            'status',
            'camp',
            'recoveryProfile',
            'traits',
            'chance',
            'advantage',
            'disadvantage',
        ],
        required: ['status', 'amount'],
        refs: { status: 'statuses' },
    },
    // The dodge roll (framework contract: Weight Class and Dodge Roll): a
    // target and nothing else — the check, the die and the guard are the
    // framework's, and the price is the Weight Class's.
    dodgeRoll: { allowed: [], required: [], refs: {} },
    moveEngagement: { allowed: ['bands'], required: ['target', 'bands'], refs: {} },
    swapRows: { allowed: [], required: ['target'], refs: {} },
    pullEnemy: { allowed: [], required: ['target'], refs: {} },
    changeAttribute: {
        allowed: ['attribute', 'amount', 'thisTurn'],
        required: ['attribute', 'amount'],
        refs: {},
    },
    applyStatus: {
        allowed: ['status', 'stacks', 'tags', 'thisTurn'],
        required: ['status'],
        refs: { status: 'statuses' },
    },
    removeStatus: {
        allowed: ['status', 'amount'],
        required: ['status'],
        refs: { status: 'statuses' },
    },
    grantCardCharge: {
        allowed: [
            'key',
            'cardType',
            'cardTag',
            'abilityKind',
            'damage',
            'damageScope',
            'manaDiscount',
            'block',
            'heal',
            'break',
            'buildup',
            'buildupStatus',
        ],
        required: ['key'],
        refs: { buildupStatus: 'statuses' },
    },
    modifyCards: {
        allowed: ['from', 'selection', 'look', 'changes'],
        required: ['from', 'amount', 'changes'],
        refs: {},
    },
    castLinkedSpell: { allowed: ['card'], required: ['card'], refs: { card: 'cards' } },
    addBurden: { allowed: ['card', 'count', 'pile'], required: ['card'], refs: { card: 'cards' } },
    revealIntent: { allowed: [], required: ['amount'], refs: {} },
    moveCards: {
        allowed: ['from', 'to', 'selection', 'position', 'look', 'transformTo'],
        required: ['from', 'to', 'amount'],
        refs: { transformTo: 'cards' },
    },
    draw: { allowed: [], required: ['amount'], refs: {} },
    discard: { allowed: ['random', 'choose'], required: [], refs: {} },
    exhaust: { allowed: ['random'], required: [], refs: {} },
    addCard: {
        allowed: ['card', 'pile', 'position', 'count'],
        required: ['card'],
        refs: { card: 'cards' },
    },
    gainEnergy: { allowed: ['funded'], required: ['amount'], refs: {} },
    restoreStamina: { allowed: [], required: ['amount'], refs: {} },
    // `amount` restores that much; `toFloorPct` (plan phase 7, the rest's
    // floorOrFull mode) restores TO that percent of max, or to full when the
    // pool already stands at or above the floor. Exactly one of the two —
    // validate.js refuses neither and both.
    restoreMana: { allowed: ['toFloorPct', 'funded'], required: [], refs: {} },
    loseHp: { allowed: ['cause', 'nonlethal', 'offering'], required: ['amount'], refs: {} },
    heal: { allowed: [], required: ['amount'], refs: {} },
    shuffleDiscardIntoDraw: { allowed: [], required: [], refs: {} },
    // Exactly one of `stance` (a fixed stance) or `choose` (a pending choice the
    // play intent answers, model/cardChoices.js); validate.js refuses neither and both.
    enterStance: {
        allowed: ['stance', 'choose', 'maneuver'],
        required: [],
        refs: { stance: 'stances' },
    },
    poiseDamage: { allowed: [], required: ['amount'], refs: {} },
    // Exactly one of `amount` (points) or `pct` (of the target's own threshold);
    // validate.js refuses neither or both. The school is the firing event's.
    arcaneBuildup: { allowed: ['amount', 'pct'], required: [], refs: {} },
    // Direct stagger (insanity's proc): breaks the target's next move outright,
    // bypassing the poise bar. Enemy targets only — validated in validate.js.
    stagger: { allowed: [], required: [], refs: {} },
    addCinders: { allowed: [], required: ['amount'], refs: {} },
    addCardToDeck: { allowed: ['card'], required: ['card'], refs: { card: 'cards' } },
    removeCardFromDeck: { allowed: ['card', 'random'], required: [], refs: { card: 'cards' } },
    upgradeCard: { allowed: ['card', 'random'], required: [], refs: { card: 'cards' } },
    rankUpCard: { allowed: ['random', 'cost'], required: [], refs: {} },
    addRelic: { allowed: ['id', 'random'], required: [], refs: { id: 'relics' } },
    addFlask: { allowed: ['id', 'random'], required: [], refs: { id: 'flasks' } },
    addFlaskCapacity: { allowed: ['kind', 'amount'], required: ['kind', 'amount'], refs: {} },
    loseMaxHpPct: { allowed: ['pct'], required: ['pct'], refs: {} },
    startCombat: {
        allowed: ['encounterId'],
        required: ['encounterId'],
        refs: { encounterId: 'encounters' },
    },
    // `classId` names the class; `random: true` picks any class but the run's own.
    swapClass: { allowed: ['classId', 'random'], required: [], refs: { classId: 'classes' } },
    refillFlasks: { allowed: [], required: [], refs: {} },
});

// ---------------------------------------------------------------------------
// Descriptor helpers
// ---------------------------------------------------------------------------

const str = { k: 'str' };
const num = { k: 'num' };
const int = { k: 'num', int: true };
const bool = { k: 'bool' };
const any = { k: 'any' };
const effects = { k: 'effects' };
const triggersNode = { k: 'triggers' };
const en = (...values) => ({ k: 'enum', values });
const arr = (of, len) => (len != null ? { k: 'arr', of, len } : { k: 'arr', of });
const mapOf = (of) => ({ k: 'map', of });
const obj = (fields) => ({ k: 'obj', fields });
const ref = (reg) => ({ k: 'ref', reg });
const union = (...anyOf) => ({ k: 'union', anyOf });
const opt = (node) => ({ ...node, opt: true });
// The literal null — for the ONE field the spec admits it on (encounter.seat,
// SPEC §13.5) and nowhere else. `opt` is absence; this is presence-as-null.
const nul = { k: 'null' };

// A FLOOR ANCHOR — the closed set in model/floorplan.js, as a schema node.
// `index` and `of` are optional here because which one is required depends on
// `at`, and walkSchema has no discriminated union; resolveFloorPlan names the
// missing or out-of-range one with the act's own floor count in the message.
const floorAnchor = (extra = {}) => obj({
    at: en(...ANCHOR_KINDS),
    index: opt(int),
    of: opt(num),
    ...extra,
});

const costNode = union(int, en('X'));
// Printed/runtime impact values use the same closed rating keys as their readers.
const cardRatingValuesSchema = obj(
    Object.fromEntries(ratingIds.map(id => [id, opt({ ...num, finite: true })])),
);

// DERIVED FROM MODIFIER_TYPES, never re-typed. `obj` is strict about unknown
// keys, so this node is what actually refuses a mis-spelled modifier — which is
// exactly why it must not be a second list.
const modifiersSchema = obj(Object.fromEntries(
    Object.entries(MODIFIER_TYPES).map(([key, t]) => [key, opt(t === 'bool' ? bool : num)]),
));

const enemyMoveSchema = obj({
    range: opt(en('melee', 'reach', 'ranged')),
    // The move's SP price (SPEC §4.6a): replaces the stance table's. A boss move's price is authored here.
    sp: opt(int),
    counterDamage: opt(int),
    counterPoiseDamage: opt(int),
    damageSchool: opt(en(...DAMAGE_SCHOOLS)),
    intent: en(...INTENT_KINDS),
    damage: opt(int),
    hits: opt(int),
    block: opt(int),
    // Required on a rolled move; absent on a reaction move, which is never rolled
    // (validate.js enforces both). docs/combat-card-traits-contract.md, "Enemy reactions".
    weight: opt(num),
    // A retreat move's weight, applied only while the fight is closer than the enemy's starting range (combat.js weightedMovePick).
    retreatWeight: opt(num),
    reaction: opt(obj({
        on: arr(en('playerAction', 'playerReaction')),
        minIncoming: opt(int),
        chance: opt(num),
    })),
    maxConsecutive: opt(int),
    effects: opt(effects),
    locked: opt(bool),
    delay: opt(
        obj({
            turns: int,
            whileCharging: opt(
                obj({
                    block: opt(int),
                    effects: opt(effects),
                    intent: opt(en(...INTENT_KINDS)),
                }),
            ),
        }),
    ),
});

const enemyPhaseSchema = obj({
    on: en(...TRIGGER_EVENTS),
    pct: opt(num),
    once: opt(bool),
    if: opt({ k: 'predicate' }),
    do: effects,
    unlockMoves: opt(arr(str)), // checked against the enemy's own moves in validate.js
});

// #237 defined the band vocabulary; #238 makes it complete authored content.
// validate.js additionally enforces positive integers and min <= max.
const levelBandSchema = obj({
    min: int,
    max: int,
});

// SFX layer schemas (#46), keyed by `kind` — validate.js discriminates on the
// kind first so an error lands on the field, not on "matched no variant".
// Field semantics are documented where the data lives (content/sfx.js);
// engine defaults for the optional fields live in ui/audio.js tone()/noise().
// THE SILENCE WORD (word 3 of the audio vocabulary; Sunna's lift condition).
// Deliberate quiet in a music context is spelled with this exact string as the
// context's whole bed value — `rest: 'silence'` — a word a human typed on
// purpose. null, a missing key, [], {} and a zero gain are NOT silence: each
// is a distinct malformation the validator rejects by name, so quiet-by-intent
// can never be confused with quiet-by-bug. One home for the word: the engine
// (ui/audio.js) and the validator both import it from here.
export const MUSIC_SILENCE_WORD = 'silence';

// A music bed object (content/music.js BEDS values that are not the silence
// word). `wave` shares SFX_WAVE_TYPES — one closed set for every oscillator
// timbre the engine can speak. `scale` is checked against the bundle's own
// scales table in validate.js (a dangling scale was previously unchecked).
export const MUSIC_BED_SCHEMA = Object.freeze(
    obj({
        drone: opt(bool),
        gain: num,
        pulse: opt(bool),
        variants: arr(
            obj({
                root: num,
                scale: str,
                cadence: num,
                wave: opt(en(...SFX_WAVE_TYPES)),
                lift: opt(num),
            }),
        ),
    }),
);

export const SFX_LAYER_SCHEMAS = Object.freeze({
    tone: obj({
        kind: en('tone'),
        type: opt(en(...SFX_WAVE_TYPES)),
        freq: num,
        to: opt(num),
        t0: opt(num),
        dur: num,
        peak: opt(num),
    }),
    noise: obj({
        kind: en('noise'),
        dur: num,
        peak: opt(num),
        t0: opt(num),
        hp: opt(num),
        lp: opt(num),
    }),
});

// ---------------------------------------------------------------------------
// Entity schemas (SPEC §3.3 table)
// ---------------------------------------------------------------------------

// Optional authored behavior attachments. The shared compiler validates tag
// registration, attachment eligibility and parameter schemas at the boot door.
const rampNode = obj({ scope: en('combat', 'run'), stat: en('damage', 'block'), per: int });
const costGrowthSchema = obj({
    stamina: opt(num),
    mana: opt(num),
    perUse: opt(num),
    max: opt(num),
    perCard: opt(bool),
    scope: opt(en('instance', 'card')),
    uncapped: opt(bool),
});
const choiceModeSchema = obj({
    id: str,
    name: str,
    tooltip: opt(str),
    icon: opt(str),
    costGrowth: opt(costGrowthSchema),
});
const retreatRuleFaceSchema = obj({
    keywords: opt(arr(str)),
    textTemplate: opt(str),
    choiceModes: opt(arr(choiceModeSchema)),
});
const mechanicAttachmentFields = {
    mechanicTags: opt(arr(str)),
    mechanicBindings: opt(
        arr(obj({
            tag: str,
            enabled: opt(bool),
            parameters: opt(mapOf(any)),
            upgradeParameters: opt(mapOf(any)),
        })),
    ),
};

export const SCHEMAS = Object.freeze({
    basicCardProfile: obj({
        ...mechanicAttachmentFields,
        id: str,
        role: en('attack', 'guard', 'technique'),
        baseCardId: ref('cards'),
        displayName: str,
        icon: str,
        damageSchool: en(...DAMAGE_SCHOOLS),
        exposureBuildupPerHit: int,
        baseValue: num,
        ratingId: en('ar', 'dr', 'pr', 'poise', 'ward'),
        cap: union(num, str),
        magicShare: union(num, str),
        flavor: str,
        mods: arr(str),
        compatibility: en('attack-v1', 'guard-v1', 'technique-v1'),
    }),
    attribute: obj({
        id: str,
        label: str,
        shortLabel: str,
        order: int,
        // D26's short form. `disclosure` is the tier this row lives in on the
        // creation screen and it is REQUIRED, not optional: an attribute with no
        // tier is an entry that does not describe itself, and the screen would
        // have to guess — which is the hard-coded list this whole shape exists to
        // refuse (model/disclosure.js). `sense` is the one player sentence.
        disclosure: en(...DISCLOSURE_TIERS),
        sense: str,
    }),
    creationMode: obj({
        id: str,
        statConversionScale: opt(num),
        label: str,
        baseline: int,
        bonusPool: int,
        minimum: int,
        maximum: int,
        // E5 (#250): 'allow' is the reclaim — a stat may drop below its baseline
        // to the mode's minimum, handing the points back to the pool. The model
        // branch in attributes.js (allocationProblems' floor) has carried both
        // semantics since the field existed; this set was closed to what shipped.
        belowBaseline: en('forbid', 'allow'),
        redistribution: en('fixedTotal'),
        // Where the creation editor opens (owner, 2026-09-24): 'preset' seats the
        // class preset with nothing left to spend (Standard); 'baseline' — and
        // an absent field, which is every older mode — opens every attribute at
        // the baseline with the whole pool unspent (Assign points).
        opensOn: opt(en('preset', 'baseline')),
        equipmentProfiles: opt(mapOf(obj({
            baseValue: opt(num),
            ratingId: opt(en('ar', 'dr', 'pr', 'poise', 'ward')),
            cap: opt(num),
        }))),
    }),
    attributeRules: obj({
        defaultMode: ref('creationModes'),
        presets: mapOf(mapOf(mapOf(int))),
        // retired name → live heir (content/retiredNames.js). Semantic rules —
        // dead may not be live, heir must be — live in attributeContentProblems.
        retired: opt(mapOf(str)),
    }),
    card: obj({
        ...mechanicAttachmentFields,
        minCombatExpansionVersion: opt(int),
        // Action costs (owner decision, 2026-10-12): 'fixed' keeps a 0-cost card's authored cost and numbers (model/actionCosts.js).
        costRule: opt(str),
        // Ramp (SPEC §4.3): the card's damage or block grows with its uses; `scope` 'combat' counts plays this fight, 'run' adds plays across the whole run.
        ramp: opt(rampNode),
        corrupted: opt(bool),
        ashenBlightCost: opt(int),
        counterCoverage: opt(any),
        defensiveReaction: opt(bool),
        counterPayload: opt(any),
        evade: opt(any),
        traitValues: opt(any),
        cardRatingValues: opt(cardRatingValuesSchema),
        upcast: opt(any),
        usableWhile: opt(arr(str)),
        projectile: opt(bool),
        pronePoiseBonus: opt(num),
        comboHook: opt(any),
        schoolEffect: opt(str),
        breakPoiseBonus: opt(num),
        // Insight contest (SPEC §17): 'mental' (INT + WIS) or 'physical' (DEX + CON); replaces the hit roll and range for this card's enemy effects.
        contest: opt(str),
        range: opt(str),
        defenseRange: opt(str),
        targeting: opt(str),
        traits: opt(arr(str)),
        stanceTrigger: opt(any),
        // A Spell that plays as a basic card (owner 2026-10-18): stance, discounts and reads use this type.
        mirrors: opt(en('attack', 'smash', 'sweep', 'defend', 'counter', 'technique')),
        stanceExpiry: opt(any),
        id: str,
        name: str,
        class: str, // a class id or 'colorless' (checked in validate.js)
        rarity: en(...CARD_RARITIES),
        cost: costNode,
        manaCost: opt(int),
        staminaCost: opt(int),
        // The Weight Class's dodge cost prices this card, not its authored cost
        // (mechanics.json dodgeStaminaCost; framework importer.js isPureDodge).
        abilityKind: opt(en('spell', 'maneuver')),
        abilityFamily: opt(str),
        abilityRank: opt(int),
        legacyGradeMap: opt(mapOf(int)),
        legacyFace: opt(any),
        requirements: opt(any),
        playLimit: opt(int),
        // Wither N (content/source/mechanics/useLimit.json): each copy exhausts on its Nth play this fight.
        wither: opt(int),
        burden: opt(
            obj({
                skipActions: opt(int),
                staminaTax: opt(int),
                manaTax: opt(int),
                status: opt(ref('statuses')),
                ranges: opt(arr(str)),
                cardTypes: opt(arr(str)),
            }),
        ),
        costGrowth: opt(costGrowthSchema),
        retreatRuleFaces: opt(
            obj({ legacy: retreatRuleFaceSchema, current: retreatRuleFaceSchema }),
        ),
        // The only rolled upgrade options this card is offered, by kind (`blk`, `fx:reaction`, ...; cardUpgradeSteps.js UPGRADE_OPTION_KINDS).
        upgradeMenu: opt(arr(str)),
        effectVariants: opt(arr(obj({ if: { k: 'predicate' }, effects, textTemplate: opt(str) }))),
        // The card can be played only while this holds, read against the aimed (or first living) enemy (SPEC §3.6).
        playIf: opt({ k: 'predicate' }),
        targetLimit: opt({ k: 'formulaOrNum' }),
        gradeProfiles: opt(
            arr(obj({
                rank: int,
                actionCost: int,
                manaCost: int,
                effects,
                textTemplate: opt(str),
                faceTemplate: opt(arr(str)),
                traits: opt(any),
            })),
        ),
        weightClassPriced: opt(bool),
        // Named modes the player picks when playing (model/cardChoices.js); an effect with `mode` plays only when its mode was picked.
        choiceModes: opt(arr(choiceModeSchema)),
        type: en(...CARD_TYPES),
        attack: opt(any),
        damageSchool: opt(en(...DAMAGE_SCHOOLS)),
        exposureBuildupPerHit: opt(int),
        keywords: arr(ref('keywords')),
        effects,
        singleBreak: opt(obj({ effects, textTemplate: str })),
        // Effects fired at the player's turn end for each copy still in hand
        // (before the hand is discarded) — e.g. Guilt's HP loss (SPEC §5.2).
        onTurnEndInHand: opt(effects),
        textTemplate: str,
        // The glance face's authored summary: at most two short lines (five words each), same {tokens} as textTemplate. The face shows it in place of the Inspect cue when the computed face cannot be said in five-word clauses (SPEC card face rules).
        faceTemplate: opt(arr(str)),
        // Core 2 with Ward off: the rules text when this card's Ward damage reads as Poise damage; {poiseDamage} is all of its Poise (model/wardOffCardText.js).
        wardOffTextTemplate: opt(str),
        upgrade: opt(
            obj({
                name: opt(str),
                cost: opt(costNode),
                manaCost: opt(int),
                staminaCost: opt(int),
                cardRatingValues: opt(cardRatingValuesSchema),
                effects: opt(effects),
                keywords: opt(arr(ref('keywords'))),
                textTemplate: opt(str),
                faceTemplate: opt(arr(str)),
                ramp: opt(rampNode),
                contest: opt(str),
                wither: opt(int),
                // An upgrade may ease a rising cost (playtest 2026-11-17, theme C): `{ stamina: 0, mana: 0 }` stops the growth.
                costGrowth: opt(costGrowthSchema),
            }),
        ),
        icon: opt(str),
        flavor: opt(str),
        script: opt(ref('scripts')),
    }),

    relic: obj({
        ...mechanicAttachmentFields,
        id: str,
        name: str,
        rarity: en(...RELIC_RARITIES),
        pool: opt(en(...RELIC_POOLS)),
        textTemplate: str,
        // OPTIONAL SINCE PLAN PHASE 2, AND EMPTY ON EVERY SHIPPED RELIC: a relic's
        // triggers are a property rule now (content/source/nodeEffects.json), and
        // it carries them through the same mount path equipment does. The field
        // stays declared for one release so a relic authored against the old shape
        // is refused BY NAME here instead of loading with its triggers silently
        // inert; validate.js says which rule to move them to. Its passives did NOT
        // move and are not expected to — they are upgraded per copy at the smith
        // (model/itemUpgrades.js), which a global rule row cannot express.
        triggers: opt(triggersNode),
        // Item property ids (content/source/itemProperties.json) the relic always
        // holds: deck rules such as a lower minimum or unlimited Basics
        // (model/itemPicks.js ItemPropertyIds reads them for `relic/<id>`).
        properties: opt(arr(str)),
        // DERIVED FROM PASSIVE_TYPES, never re-typed. `obj` is strict about unknown
        // keys, so this node is what actually refuses a mis-spelled passive — which
        // is exactly why it must not be a second list.
        passives: opt(
            obj({
                ...passiveFields,
                // Semantics and strict field validation live in validate.js beside the
                // closed RELIC_MODIFIER_TAGS vocabulary. `any` avoids duplicating three
                // discriminated object shapes in this generic schema walker.
                modifiers: opt(arr(any)),
            }),
        ),
        icon: opt(str),
        flavor: opt(str),
        script: opt(ref('scripts')),
    }),

    // One conferring node of content/source/nodes.csv joined with its nodeEffects.json entry
    // (src/content/propertyRules.js). Built from the relic's nodes: the same
    // passives fields (PASSIVE_TYPES, via passiveFields) and the same triggers
    // node, so a property can confer nothing a relic could not. Relic `modifiers`
    // are not carried — their semantics live beside RELIC_MODIFIER_TAGS and phase
    // 2 moves them with the relics. Cross-row rules (one rule per property tag,
    // requires/excludes resolve, no cycles, carriers only) live in validate.js.
    propertyRule: obj({
        tag: str,
        requires: opt(arr(str)),
        excludes: opt(arr(str)),
        textTemplate: str,
        passives: opt(obj(passiveFields)),
        triggers: opt(triggersNode),
        singleBreak: opt(
            obj({
                passives: opt(obj(passiveFields)),
                triggers: opt(triggersNode),
                textTemplate: opt(str),
            }),
        ),
    }),

    status: obj({
        ...mechanicAttachmentFields,
        id: str,
        name: str,
        icon: opt(str),
        tint: opt(str), // status-pip accent CSS color (display; proc bars tint from this too)
        sharedWord: opt(bool), // the status name doubles as a card-text word (e.g. Ward pool, Barrier grant): face projection must not read the word as this status (SPEC 4.1a)
        retired: opt(bool), // kept only so saves that pinned older card content still load; no card applies it (owner, 2026-11-20; tools/statusreach.mjs lists it apart)
        fluxPerTurn: opt(int), // reaction rules v2: Ward damage at the owner's turn start (wired in src/engine/triggers.js)
        stackMode: en(...STACK_MODES),
        stacking: opt(
            obj({
                mode: en('add', 'refresh', 'replace', 'strongest', 'independent', 'unique'),
                cap: int,
                duration: opt(int),
                clock: opt(en('ownerTurnStart', 'ownerTurnEnd')),
                refresh: opt(bool),
            }),
        ),
        decay: union(
            en('none', 'perTurnEnd', 'ownerTurnStart', 'onConsume'),
            obj({ duration: int }),
        ),
        instancePresentation: opt(obj({
            valueToken: en(...STATUS_VALUE_TOKENS),
            durationToken: en(...STATUS_DURATION_TOKENS),
        })),
        meter: opt(obj({ max: int, growthMult: num, onFill: effects })),
        // Threshold-proc block (#61 vocabulary; see VULN_STACKING header above).
        // Every number is a table knob. burstPercent is a percent of the PROC
        // TARGET'S max HP (the reading the shipped bleed already used —
        // percentMaxHp of the meter carrier — kept for continuity; big enemies
        // burst for more absolute damage from the same table). Value-range rules
        // (threshold > 0, 0 < burstPercent ≤ 100, burstMin ≤ burstMax, …) are
        // enforced in validate.js with row-naming messages.
        proc: opt(
            obj({
                threshold: int,
                burstPercent: num,
                burstMin: int,
                burstMax: int,
                poiseDamage: opt(int), // fixed poise damage PER PROC (reading stated in content row)
                stagger: opt(bool), // direct stagger on proc (insanity)
                effects: opt(effects), // additional proc payload (frost/insanity debuffs)
                resistance: opt(
                    obj({
                        status: ref('statuses'), // the resist row applied post-proc
                        tags: arr(str), // creature-tag gate; domain 'creature' of the tag registry
                    }),
                ),
            }),
        ),
        // A resist row declares what it resists; strength lives here, duration
        // lives in the row's own decay — one home per knob.
        resists: opt(obj({ status: ref('statuses'), percent: num })),
        // Tag-scoped extra vulnerability (frost/insanity exposure): applies only
        // to attack damage whose effect `tags` intersect this list; composes with
        // regular Vulnerable per the declared stacking rule (closed enum).
        taggedVulnerability: opt(
            obj({
                tags: arr(str), // ⊆ card-tag registry (validated)
                mult: num,
                stacking: en(...VULN_STACKING),
            }),
        ),
        // Inert schema carrier for Arcane Exposure's registered break effect.
        // The engine slice will consume only explicit magic-school HP packets.
        schoolDamageVulnerability: opt(obj({ school: en(...DAMAGE_SCHOOLS) })),
        // Owner, 2026-11-18: an attacker landing a hit takes `perStack` x stacks damage (Thorns); `element` types it, `onBlockOnly` needs the hit to meet Block.
        thorns: opt(obj({ perStack: int, element: opt(str), onBlockOnly: opt(bool) })),
        // Owner, 2026-11-18: one tag per element, each stack adds `perStack` of that element's damage taken (Fire Vulnerable, Frost Vulnerable, ...).
        elementVulnerability: opt(obj({ element: str, perStack: num })),
        modifiers: opt(modifiersSchema),
        hooks: opt(triggersNode),
        tooltip: opt(str),
        script: opt(ref('scripts')),
    }),

    // A HUD resource bar. `source` is validated against the CLOSED READER SET in
    // model/resources.js — not here — because whether a source can be READ is a
    // fact about the engine, and a row naming one that cannot is the exact defect
    // this table exists to refuse (validate.js prints the row id and the set).
    resource: obj({
        id: str,
        name: str,
        glyph: opt(str),
        tint: str,
        weight: en(...RESOURCE_WEIGHTS),
        order: num,
        surfaces: arr(en(...HUD_SURFACES)),
        source: str,
        domainMax: opt(num),
        // Rows sharing a band render side by side on one HUD line (the approved
        // hybrid's Mana+Stamina row). Free-form id; grouping happens per surface.
        band: opt(str),
    }),

    stance: obj({
        id: str,
        name: str,
        class: opt(ref('classes')),
        icon: opt(str),
        // The Core combat stance (maneuver) a card that enters this stance puts the figure in: the one stance the sprite,
        // the icon, the benefits and the matchup triangle read. Omitted: entering changes only this registry stance.
        maneuver: opt(en('attack', 'smash', 'defend', 'sweep', 'counter')),
        onEnter: opt(effects),
        modifiers: opt(modifiersSchema),
        hooks: opt(triggersNode),
        tooltip: opt(str),
        script: opt(ref('scripts')),
    }),

    keyword: obj({
        id: str,
        name: str,
        tooltip: str,
    }),

    enemy: obj({
        ...mechanicAttachmentFields,
        id: str,
        name: str,
        hp: arr(int, 2), // [min, max], rolled on stream 'enemyHP'
        poiseMax: int,
        levelProfile: levelBandSchema,
        equipmentPower: opt(num), // small additive XP weight for authored enemy gear
        // The enemy's stats for its SP pool (SPEC §4.6a): the stamina row read on these attributes, plus equipment SP.
        attributes: opt(mapOf(int)),
        equipmentSp: opt(int),
        blighted: opt(bool), // blight shifts its attributes (content/actionCosts.js ENEMY_BLIGHT_SHIFT)
        moves: mapOf(enemyMoveSchema),
        firstMove: opt(str), // checked against own moves in validate.js
        startingRange: opt(en('melee', 'reach', 'ranged')),
        row: opt(en('front', 'back')), // the row the enemy starts in (W25-BANDS); absent: back when it starts at reach, else front
        rangeClosingMove: opt(str),
        rangeRetreatMove: opt(str),
        rangeRoutePolicy: opt(en('advance')),
        moveSources: opt(mapOf(obj({ cardId: str }))),
        phases: opt(arr(enemyPhaseSchema)),
        art: opt(str),
        size: opt(en('small', 'medium', 'large')), // sprite size tier (display)
        tint: opt(str), // border/accent CSS color (display)
        // WHICH WAY THIS ASSET WAS DRAWN (display). The board's own direction is
        // one constant in ui/assets.js; only a mismatch between the two mirrors the
        // sprite. `front` is not a third direction and never mirrors — a figure
        // looking at the viewer has no left or right to turn — so a front-facing
        // render declares nothing and is left exactly as drawn.
        artFaces: opt(en('left', 'right', 'front')),
        // Strict absent | immune | configured Arcane Exposure policy. Absence is
        // represented by no field; it is not silently defaulted by the engine.
        arcaneExposure: opt(union(
            obj({ mode: en('immune') }),
            obj({
                mode: en('configured'),
                threshold: int,
                buildupMultiplier: num,
                resetMode: en('zero'),
                overflowPolicy: en('discard'),
                lockPolicy: en('whileMagicVulnerable'),
                onBreak: obj({ status: ref('statuses'), value: num, duration: int }),
            }),
        )),
        // Raw HP resistance is deliberately separate from buildup resistance.
        damageResistanceBySchool: opt(obj(Object.fromEntries(
            DAMAGE_SCHOOLS.map((school) => [school, opt(num)]),
        ))),
        // Weaknesses (owner, 2026-10-31): [{ to, effect, amount? }], validated by model/enemyWeaknessRules.js in validate.js.
        weaknesses: opt(arr(obj({ to: str, effect: str, amount: opt(num) }))),
        // Element (owner, 2026-10-31, SPEC 4.7): an earth enemy opens with Bedrock; own-element moves get x1.25. startStatuses seed at spawn (Core).
        element: opt(str),
        startStatuses: opt(arr(obj({ status: str, stacks: num }))),
        script: opt(ref('scripts')),
    }),

    encounter: obj({
        id: str,
        enemies: arr(ref('enemies')),
        rows: opt(arr(en('front', 'back'))), // per-enemy starting rows, parallel to `enemies` (W25-BANDS)
        weight: num,
        minFloor: opt(int),
        pool: en(...ENCOUNTER_POOLS),
        // The seat this row belongs to (SPEC §13.2). `act` is RETIRED: an act is a
        // tier, and a row bound to a tier would be fought at the wrong strength in
        // every seat but one. The one admitted null is the Valkyrie (§13.5), and
        // validate.js holds it to exactly one row.
        seat: union(ref('seats'), nul),
        floorBand: levelBandSchema,
        targetBand: levelBandSchema,
    }),

    seat: obj({
        id: str,
        regionId: str,
        name: str,
        baseTier: int,
    }),

    event: obj({
        id: str,
        name: str,
        art: opt(str),
        text: str,
        choices: arr(
            obj({
                label: str,
                // WAS `opt(any)` — the second instance of the same shape, in Viki's
                // corpus for #43 so the corpus is not fitted to the one we found.
                // `meets()` (ui/screens/event.js:14) understands exactly one key, so
                // `requires: { hp: 50 }` type-checked, was silently ignored, and the
                // choice was always affordable. The vocabulary is closed to what the
                // evaluator can actually read; widening it is an engine change.
                requires: opt(
                    obj({ cinders: opt(int), rankableCard: opt(bool), relicNotHeld: opt(str) }),
                ),
                effects,
                resultText: str,
            }),
        ),
    }),

    flask: obj({
        id: str,
        name: str,
        rarity: en(...FLASK_RARITIES),
        // OPTIONAL because it is derived (model/gracerefill.js flaskKindOf). Present
        // only on an entry whose effects would derive the wrong answer — Law 0
        // clause 3, and the override is data.
        kind: opt(en(...FLASK_KINDS)),
        targeted: opt(bool),
        effects,
        icon: str,
        artKey: str,
        artAsset: opt(str),
        tint: str,
        textTemplate: opt(str),
        script: opt(ref('scripts')),
    }),

    class: obj({
        ...mechanicAttachmentFields,
        id: str,
        name: str,
        maxHp: int,
        startingFlaskAllocation: obj({ hp: int, mana: int }),
        glyph: opt(str), // class sigil glyph (display)
        cardTint: opt(str), // card motif hue (display; see styles/ui.css .card)
        startingRelic: ref('relics'),
        startingSignatureCard: ref('cards'),
        // The class ability card (plan phase 5a, proposal §4): one card that
        // teaches the class's resource loop, granted at creation beside the
        // signature and, from phase 5b, what the class tree upgrades.
        abilityCard: ref('cards'),
        // The kit relic (plan phase 5a, proposal §4): held from creation beside
        // the starting relic, and the one that reinforces the ability card's loop.
        kitRelic: ref('relics'),
        eligibleStartingKitIds: arr(str),
        cardPool: arr(ref('cards')),
        description: opt(str),
    }),

    mapConfig: obj({
        floors: int,
        columns: int,
        pathCount: int,
        // How many DISTINCT columns the act may be entered from. Absent = today's
        // rule (see engine/mapgen.js). Whether the number is reachable at all —
        // more doors than walkers, more doors than columns — needs two fields to
        // ask, so it is model/map/mapview.js's `viewRefusals`, not the schema's.
        entries: opt(int),
        typeWeights: mapOf(num),
        // What a `?` node resolves to — beside the geometry, per act. Moved out of
        // `balance.unknownNode`, which could not vary per act while the map does.
        unknownWeights: opt(mapOf(num)),
        // WAS `opt(any)`, WHICH IS NOT VALIDATION — it is the shape of a check that
        // cannot go red (Marina). Six deliberately-broken inputs passed it: a bare
        // string, a `fixed` index of 999, a node kind that does not exist, a
        // negative index, the number 42, and `floors` halved to 8 while `fixed`
        // still named 9 and 15. All six are red now.
        //
        // TWO LAYERS, ON PURPOSE. The schema below rules on SHAPE — is this an
        // object, is `at` one of the four anchor kinds, is `type` a node type,
        // is there a field nobody declared. It cannot rule on MEANING, because
        // meaning needs `floors`: whether floor 9 exists in this act is a question
        // about the act, not about the literal. `resolveFloorPlan`
        // (model/floorplan.js) answers that half and validate.js reports it, so
        // neither layer is asked a question it cannot see the inputs to.
        floorRules: opt(
            obj({
                fixed: opt(arr(floorAnchor({ type: en(...NODE_TYPES) }))),
                noShrineBefore: opt(floorAnchor()),
                noEliteBefore: opt(floorAnchor()),
                noShrineOn: opt(floorAnchor()),
                // The split key is NOT declared here, so an act that still authors it
                // is refused for an undeclared field by the shape layer AND named by
                // resolveFloorPlan's meaning layer. Two refusals is not redundancy: the
                // schema cannot say what to write instead, and the resolver can.
                restBeforeElite: opt(bool),
                minElites: opt(int),
                minMerchants: opt(int),
            }),
        ),
    }),

    balance: any, // flat constants object; shape is content's concern (SPEC §3.3)
});
