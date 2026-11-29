// The damage a card deals when played, outside any fight: the combat offense chain
// (profileDamageOffense.js) with the card's own stance and no enemy, flux or status.
// These modules sit in model/engine import cycles, so they are read only when invoked.
import * as Offense from './profileDamageOffense.js';
import * as StanceRead from './stanceBenefitsRead.js';
import * as ElementStages from './elementReceiptStages.js';
import * as ProfileRun from './gameProfileRun.js';
import * as Gear from './gearEffects.js';
import * as ItemProperties from './itemProperties.js';
import * as Stances from './stanceRules.js';
import * as CardProfile from './combatCardProfile.js';
import * as CarrierDamage from './carrierDamageType.js';
import * as FixCore from './fixCoreRulesCache.js';
import { firstPlainIndex, isPlainEffect } from './cardUpgrade.js';

const PLAYER_ID = 'player';
const PLAYER_KIND = 'player';
const PLAYER_PHASE = 'player';
const DAMAGE_OP = 'damage';
const COUNTER_MANEUVER = 'counter';
const CHARGE_OP = 'grantCardCharge';

// One receipt source per plan scope; it reads only the run and registries.
const contextsByScope = new WeakMap();

function SourceItemProps(run, registries)
{
    const summary = Gear.GearSummary(registries, run.loadout, run.class, run);
    return {
        ...ItemProperties.ItemPropertySummary(run),
        ...Gear.GearItemProps(summary),
    };
}

// A detached first-play source: no statuses, enemy, flux or prior stance.
function BuildContext(run, registries)
{
    const ratings = ProfileRun.gameProfileRatingReceipt(registries, run);
    if (!ratings)
    {
        return null;
    }
    const attributes = ProfileRun.gameProfileEffectiveAttributes(registries, run);
    const source = {
        id: PLAYER_ID,
        kind: PLAYER_KIND,
        classId: run.class,
        attributes,
        ratings: ratings.totals,
        ratingSources: ratings.sources,
        statuses: {},
        alive: true,
        itemProps: SourceItemProps(run, registries),
    };
    return {
        source,
        gear: Gear.GearAlwaysOn(registries, run),
        ctx: {
            ...run,
            registries,
            fixCoreRules: FixCore.fixCoreRules(run),
            attributes,
            enemies: [],
            phase: PLAYER_PHASE,
            elementFlux: null,
        },
    };
}

/** The detached receipt context for `run`, shared by every read made under one `scope` object. */
export function FirstPlayDamageContext(run, registries, scope = null)
{
    const shared = scope
        ? contextsByScope.get(scope)
        : null;
    if (shared && shared.run === run && shared.registries === registries)
    {
        return shared.value;
    }
    const value = BuildContext(run, registries);
    if (scope)
    {
        contextsByScope.set(scope, { run, registries, value });
    }
    return value;
}

// Readers for a detached hit: no adds, flux, defender stance or weaknesses.
function NeutralOffenseHooks()
{
    const elementState = {
        stacksOf: () => 0,
        hasTag: () => false,
        opponents: () => [],
        bandsActive: () => false,
    };
    return {
        getAdd: () => 0,
        FluxMultiplier: () => 1,
        defensiveCombatStance: () => undefined,
        hitWeaknessTriggers: () => [],
        matchingHitWeaknesses: () => [],
        weaknessLabel: () => '',
        AttackDamageMultiplier: StanceRead.AttackDamageMultiplier,
        StanceWeaknessMultiplier: StanceRead.StanceWeaknessMultiplier,
        ElementReceiptStages: (...args) => ElementStages.ElementReceiptStages(
            ...args,
            elementState,
        ),
    };
}

/** A run character and a card whose first plain damage the detached chain can price. */
export function HasFirstPlayDamage(run, registries, def)
{
    if (!run?.class || !run.attributes || !registries?.gameProfile)
    {
        return false;
    }
    if (def.effectVariants?.length || def.comboHook)
    {
        return false;
    }
    const effects = def.effects || [];
    const charged = effects.some(effect => effect.op === CHARGE_OP);
    const conditional = effects.some(effect => effect.op === DAMAGE_OP
        && !isPlainEffect(effect, DAMAGE_OP));
    return !charged && !conditional;
}

function CarrierFor(shown, run, registries)
{
    const carrierCard = {
        ...shown,
        cardId: shown.id,
        combatProfile: { ...CardProfile.combatProfileFor(shown) },
        fixCoreSameStance: false,
    };
    return CarrierDamage.ResolveCarrierDamageType(carrierCard, registries, run.loadout, run.class);
}

/**
 * FirstPlayDamage(run, registries, def, scope?) → the pre-defense hit of `def`'s first plain
 * damage effect, as combat prices it when played with no enemy, or null when it cannot.
 */
export function FirstPlayDamage(run, registries, def, scope = null)
{
    if (!HasFirstPlayDamage(run, registries, def))
    {
        return null;
    }
    const index = firstPlainIndex(def.effects, DAMAGE_OP);
    if (index < 0 || CardProfile.combatProfileFor(def).maneuver === COUNTER_MANEUVER)
    {
        return null;
    }
    const context = FirstPlayDamageContext(run, registries, scope);
    if (!context)
    {
        return null;
    }
    const { source, ctx, gear } = context;
    const shown = Gear.ApplyGearCardRules(gear.rules, def, gear.state);
    const carrier = CarrierFor(shown, run, registries);
    const attacker = {
        ...source,
        combatStance: Stances.stanceOf(carrier, source),
    };
    const amount = shown.effects[index].amount;
    const hooks = NeutralOffenseHooks();
    const offense = Offense.ProfileDamageOffense(
        {
            ...ctx,
            player: attacker,
        },
        attacker,
        null,
        amount,
        carrier,
        hooks,
    );
    return offense.rawHit;
}
