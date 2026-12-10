// src/engine/combat/combatEquipment.js — swapping arms and changing equipment mid-fight.

import { RefreshGearItemProps } from '../gearHooks.js';
import { ApplyPoolModifiersToEntity } from '../../model/entityModifiers.js';
import { configuredCombat } from '../gameProfileCombat.js';
import { expandedEquipmentProjection } from '../combatExpansionEquipment.js';
import { settleExpandedPools, combatEquipmentPoolProjection } from '../combatExpansionProjection.js';
import {
    LiveEquipmentPoolMaximum,
    RecomputeLiveStats,
    ShiftLiveEquipmentPools,
} from '../liveStats.js';
import { evalPredicate } from '../triggers.js';
import { passiveSum } from '../../model/registries.js';
import { stampPlayerPoiseMax } from '../../model/state.js';
import { playerPoiseThresholdReceipt } from '../../model/statProjection.js';
import {
    canSwap,
    canEquip,
    cycleSet,
    equipPiece,
    ownership,
    swapCostFor,
    EQUIPMENT_POOL_FIELDS,
    moveEquipmentPool,
} from '../../model/loadout.js';
import { stampDeck, reconcileGrantedCardsInCombat } from '../../framework/deckComposition.js';
import { syncLoadoutProperties, propertyMountsOf } from '../properties.js';
import { DoEndTurn as doEndTurn } from './combatTurn.js';


/**
 * doSwapArmament — cycle a hand to another of its sets, mid-fight.
 *
 * Everything about the price is data (balance.equipment): what it costs, what
 * currency it costs in, whether the turn ends, and whether the cards already
 * in your hand are rewritten or only the ones you draw next. The engine's part
 * is small on purpose — it charges the price and re-stamps piles.
 */
function doSwapArmament(combat, { slotId, setIndex })
{
    if (combat.phase !== 'player')
    {
        throw new Error('Armaments can only be swapped on your turn');
    }
    const cfg = combat.registries.balance.equipment || {};
    if (!cfg.enabled)
    {
        throw new Error('Equipment is disabled');
    }
    if (!combat.loadout)
    {
        throw new Error('This combat has no loadout');
    }

    const allowed = canSwap(combat.registries, slotId, { inCombat: true });
    if (!allowed.ok)
    {
        throw new Error(allowed.reason);
    }

    const p = combat.player;
    // THE PRICE IS DERIVED, NOT READ (A8). `cfg.swapCost` is one rung of a chain
    // now — the default — and which rungs are live is `combat.swapCostRule`, a row
    // of `balance.equipment.swapCostRules` resolved once at createCombat from his
    // Settings choice. The whole derivation comes back so the throw can name the
    // real number and the event can carry it; the relic half is summed here
    // because relic passives are this file's vocabulary (see `effectiveCost`
    // below, same shape) and model/loadout.js must not import back into
    // model/registries.js.
    const price = swapCostFor(combat.registries, {
        rule: combat.swapCostRule,
        loadout: combat.loadout,
        classId: p.classId,
        slotId,
        setIndex,
        relicDelta: passiveSum(
            combat.registries,
            p.relicIds,
            'swapCostDelta',
            {},
            propertyMountsOf(combat, p),
        ),
    });
    if (cfg.swapCostKind === 'allowance')
    {
        if ((combat.swapsLeft || 0) < 1)
        {
            throw new Error('No swaps left this turn');
        }
    }
    else if (p.energy < price.cost)
    {
        throw new Error(`Swapping costs ${price.cost} Stamina`);
    }

    // THE LADDER BINDS HERE TOO (#90, Vira's gate), and combat has no profile —
    // `createCombat` is handed registries, rng, player and enemies, and nothing
    // that knows which rungs have been earned. So the bound here is
    // `openedSets(meta: {})`, which is "one, plus whatever this loadout is already
    // holding": in a fight you cycle between the sets you BROUGHT, and what you
    // brought is in the loadout.
    //
    // THIS MAKES THE ENGINE AGREE WITH THE SCREEN RATHER THAN NARROWING IT. The
    // in-combat armoury mount already passes a synthetic `meta` (equipment.js), so
    // the panel already draws only that many cells — the engine was the half that
    // still accepted any index. The limit is the SAME one already stated there for
    // `equipView` and the fold, not a new one: an earned-but-EMPTY set is not
    // reachable mid-fight. Making it reachable means giving combat the profile,
    // which is a different card and not one to open inside a gate.
    // AND `inCombat` IS NOW REQUIRED THERE TOO (#104, Vira). The `canSwap` above
    // is kept — it supplies the REASON this throws with, before the price is
    // charged — but it is no longer the only thing enforcing the seal: the
    // mutation asks the same function. Two questions, one home, no second copy.
    const activeBefore = combat.loadout.active[slotId];
    const poolBefore = combatEquipmentPoolProjection(combat);
    if (
        !cycleSet(combat.registries, combat.loadout, slotId, setIndex, {
            meta: {},
            inCombat: true,
            classId: p.classId,
            onEquipmentChanged: (event) => combat.emit('equipmentChanged', event),
        })
    )
    {
        throw new Error(`No set ${setIndex} on '${slotId}'`);
    }
    const poolAfter = combatEquipmentPoolProjection(combat);
    ShiftLiveEquipmentPools(p, poolBefore, poolAfter);
    if (cfg.swapCostKind === 'allowance')
    {
        combat.swapsLeft -= 1;
    }
    else
    {
        p.stamina -= price.cost;
    }
    // The hand now holds a different set: its old piece's properties leave with
    // it and the new piece's arrive (source ownership, engine/properties.js).
    syncLoadoutProperties(combat);
    ApplyPoolModifiersToEntity(combat, p, (pred) => evalPredicate(combat, pred, { owner: p }));
    RefreshGearItemProps(combat);
    if (activeBefore !== combat.loadout.active[slotId])
    {
        combat.equipmentChanged = true;
        const currentFor = { maxHp: 'hp', maxMana: 'mana', maxStamina: 'stamina' };
        for (const maxField of EQUIPMENT_POOL_FIELDS)
        {
            const currentField = currentFor[maxField];
            const floor = maxField === 'maxHp' ? 1 : 0;
            const nextMax = Math.max(
                floor,
                p[maxField] + poolAfter[maxField] - poolBefore[maxField],
            );
            combat.equipmentPoolDeficits[currentField] = moveEquipmentPool(
                p,
                maxField,
                LiveEquipmentPoolMaximum(combat, p, maxField, nextMax),
                combat.equipmentPoolDeficits[currentField],
            );
        }
    }

    // Stable generated attack slots rebind wherever combat currently holds them.
    // The intent resolves before this mutation, so no in-flight card changes
    // underneath its own effects.
    const piles = [
        combat.piles.hand,
        combat.piles.draw,
        combat.piles.discard,
        combat.piles.exhaust,
    ];
    const run = {
        deck: [],
        loadout: combat.loadout,
        class: p.classId,
        attributes: combat.combatExpansionVersion === 2
            ? combat.allocatedAttributes
            : combat.attributes,
        ...(combat.combatExpansionVersion === 2
            ? { combatExpansionVersion: 2, ashenBlight: p.ashenBlight }
            : {}),
        itemUpgradeLevels: combat.itemUpgradeLevels,
        equipmentProfileRuleSnapshot: combat.equipmentProfileRuleSnapshot,
        // The birth quota travels with the snapshot. Without it this synthetic run
        // has `deck: []` and stampDeck has nothing to read the quota from, so each
        // pile stamp replans from the CURRENT loadout — and the pile holding the
        // slot the replan dropped throws mid-swap.
        equipmentAttackSlotCount: combat.equipmentAttackSlotCount,
        removedAttackSlotIds: combat.removedAttackSlotIds,
        sideboardedEquipmentCardIds: combat.sideboardedEquipmentCardIds,
        ...(combat.poolDeck ? { poolDeck: true } : {}),
        ...(combat.startingDeckDeployed === true ? { startingDeckDeployed: true } : {}),
        itemMounts: combat.itemMounts,
        // The rows a restamped card's rating reads are the run's own (ruleset 7,
        // model/statRows.js), at the level the fight opened at.
        derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot,
        ...(Number.isInteger(combat.characterLevel)
            ? { level: { level: combat.characterLevel } }
            : {}),
    };
    // Pile stamps are subset calls, so granted/weaponArt instances reconcile
    // here explicitly, BEFORE the stamps: the swapped-out armament's leave every
    // pile, the swapped-in armament's land in the discard pile — and then get
    // carrier/mod-stamped by the pile pass like every other card (dormant while
    // no shipped armament authors either).
    reconcileGrantedCardsInCombat(combat.registries, run, combat.piles);
    for (const pile of piles)
    {
        stampDeck(combat.registries, run, pile);
    }

    // The vessel keeps telling the truth across the ONE mid-fight door equipment
    // moves through: re-derive the stagger threshold from the loadout this swap
    // just changed. Max only — stampPlayerPoiseMax preserves the accumulated
    // value (0 today; nothing writes it), so the future writer's build-up will
    // survive a swap unchanged. This deliberately re-derives over any explicit
    // poiseMax override: after a real swap, the receipt is the truth again.
    stampPlayerPoiseMax(
        p,
        playerPoiseThresholdReceipt(combat.registries, {
            loadout: combat.loadout,
            relics: p.relicIds || [],
            class: p.classId,
            itemUpgradeLevels: combat.itemUpgradeLevels || {},
            attributes: combat.attributes || null,
            derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot || null,
            ...(Number.isInteger(combat.characterLevel)
                ? { level: { level: combat.characterLevel } }
                : {}),
        }).value,
    );

    // The event carries what it COST and under which rule — a price nobody can
    // read back is a price nobody can check, and "try each" is a comparison.
    if (combat.combatExpansionVersion === 2)
    {
        if (!configuredCombat(combat))
        {
            Object.assign(
                p,
                expandedEquipmentProjection(
                    combat.registries,
                    combat.loadout,
                    p.classId,
                    combat.combatExpansionRules.equipment,
                ),
            );
        }
        for (const field of EQUIPMENT_POOL_FIELDS)
        {
            p.baseResourceMaxima[field] += (poolAfter[field] || 0) - (poolBefore[field] || 0);
        }
        if (poolAfter.drawPerTurn !== undefined)
        {
            // Core's equipment attributes already priced the delta above. The legacy
            // Blight adapter would discard those attributes and reset Draw and pools.
            p.energyMax = p.maxStamina;
            p.drawPerTurn = poolAfter.drawPerTurn;
            if (p.liveStats)
            {
                RecomputeLiveStats(combat, p);
            }
        }
        else
        {
            settleExpandedPools(combat, p);
        }
    }
    combat.emit('armamentSwapped', { slotId, setIndex, cost: price.cost, rule: price.ruleId });
    if (cfg.swapEndsTurn)
    {
        doEndTurn(combat);
    }
}

/**
 * Replace, move, or unequip one carried item during the player's turn.
 *
 * This is a combat intent rather than a UI-side loadout edit because equipment
 * changes can rewrite live card piles, resource vessels, Poise, Energy, and the
 * persisted combat snapshot. The existing swap price is reused so switching a
 * prepared set and re-arming one position remain one predictable action economy.
 */
function doChangeEquipment(combat, { slotId, setIndex, pieceId = null })
{
    if (combat.phase !== 'player')
    {
        throw new Error('Equipment can only be changed on your turn');
    }
    const cfg = combat.registries.balance.equipment || {};
    if (!cfg.enabled)
    {
        throw new Error('Equipment is disabled');
    }
    if (!combat.loadout)
    {
        throw new Error('This combat has no loadout');
    }

    const allowed = canEquip(combat.registries, slotId, { inCombat: true });
    if (!allowed.ok)
    {
        throw new Error(allowed.reason);
    }

    const p = combat.player;
    const owned = ownership(combat.registries, { meta: {}, loadout: combat.loadout });
    const equipContext = {
        inCombat: true,
        attributes: combat.combatExpansionVersion === 2
            ? combat.allocatedAttributes
            : combat.attributes,
        ...(combat.combatExpansionVersion === 2
            ? { combatExpansionVersion: 2, ashenBlight: p.ashenBlight }
            : {}),
        itemUpgradeLevels: combat.itemUpgradeLevels,
        armamentLevels: combat.armamentLevels,
        classId: p.classId,
    };

    // Validate and price the requested destination before touching combat state.
    // Category pricing follows the item being equipped, so the preview loadout is
    // the exact input swapCostFor needs for this action.
    const previewLoadout = structuredClone(combat.loadout);
    if (
        !equipPiece(
            combat.registries,
            previewLoadout,
            slotId,
            setIndex,
            pieceId,
            owned,
            equipContext,
        )
    )
    {
        throw new Error('That equipment change is not available');
    }
    const price = swapCostFor(combat.registries, {
        rule: combat.swapCostRule,
        loadout: previewLoadout,
        classId: p.classId,
        slotId,
        setIndex,
        relicDelta: passiveSum(
            combat.registries,
            p.relicIds,
            'swapCostDelta',
            {},
            propertyMountsOf(combat, p),
        ),
    });
    if (cfg.swapCostKind === 'allowance')
    {
        if ((combat.swapsLeft || 0) < 1)
        {
            throw new Error('No equipment changes left this turn');
        }
    }
    else if (p.energy < price.cost)
    {
        throw new Error(`Changing equipment costs ${price.cost} Stamina`);
    }

    const poolBefore = combatEquipmentPoolProjection(combat);
    let changeEvent = null;
    if (
        !equipPiece(combat.registries, combat.loadout, slotId, setIndex, pieceId, owned, {
            ...equipContext,
            onEquipmentChanged: (event) =>
            {
                changeEvent = event;
            },
        })
    )
    {
        throw new Error('That equipment change is no longer available');
    }
    // Unmount the outgoing piece's properties and mount the incoming piece's,
    // now that equipPiece has committed (engine/properties.js).
    syncLoadoutProperties(combat);
    ApplyPoolModifiersToEntity(combat, p, (pred) => evalPredicate(combat, pred, { owner: p }));
    RefreshGearItemProps(combat);
    const poolAfter = combatEquipmentPoolProjection(combat);
    ShiftLiveEquipmentPools(p, poolBefore, poolAfter);
    if (cfg.swapCostKind === 'allowance')
    {
        combat.swapsLeft -= 1;
    }
    else
    {
        p.stamina -= price.cost;
    }
    combat.equipmentChanged = true;
    const currentFor = { maxHp: 'hp', maxMana: 'mana', maxStamina: 'stamina' };
    for (const maxField of EQUIPMENT_POOL_FIELDS)
    {
        const currentField = currentFor[maxField];
        const floor = maxField === 'maxHp' ? 1 : 0;
        const nextMax = Math.max(floor, p[maxField] + poolAfter[maxField] - poolBefore[maxField]);
        combat.equipmentPoolDeficits[currentField] = moveEquipmentPool(
            p,
            maxField,
            LiveEquipmentPoolMaximum(combat, p, maxField, nextMax),
            combat.equipmentPoolDeficits[currentField],
        );
    }

    const run = {
        deck: [],
        loadout: combat.loadout,
        class: p.classId,
        attributes: combat.combatExpansionVersion === 2
            ? combat.allocatedAttributes
            : combat.attributes,
        ...(combat.combatExpansionVersion === 2
            ? { combatExpansionVersion: 2, ashenBlight: p.ashenBlight }
            : {}),
        itemUpgradeLevels: combat.itemUpgradeLevels,
        equipmentProfileRuleSnapshot: combat.equipmentProfileRuleSnapshot,
        equipmentAttackSlotCount: combat.equipmentAttackSlotCount,
        removedAttackSlotIds: combat.removedAttackSlotIds,
        sideboardedEquipmentCardIds: combat.sideboardedEquipmentCardIds,
        ...(combat.poolDeck ? { poolDeck: true } : {}),
        ...(combat.startingDeckDeployed === true ? { startingDeckDeployed: true } : {}),
        itemMounts: combat.itemMounts,
        // The rows a restamped card's rating reads are the run's own (ruleset 7,
        // model/statRows.js), at the level the fight opened at.
        derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot,
        ...(Number.isInteger(combat.characterLevel)
            ? { level: { level: combat.characterLevel } }
            : {}),
    };
    reconcileGrantedCardsInCombat(combat.registries, run, combat.piles);
    for (
        const pile of [
            combat.piles.hand,
            combat.piles.draw,
            combat.piles.discard,
            combat.piles.exhaust,
        ]
    )
    {
        stampDeck(combat.registries, run, pile);
    }
    stampPlayerPoiseMax(
        p,
        playerPoiseThresholdReceipt(combat.registries, {
            loadout: combat.loadout,
            relics: p.relicIds || [],
            class: p.classId,
            itemUpgradeLevels: combat.itemUpgradeLevels || {},
            attributes: combat.attributes || null,
            derivedStatRuleSnapshot: combat.derivedStatRuleSnapshot || null,
            ...(Number.isInteger(combat.characterLevel)
                ? { level: { level: combat.characterLevel } }
                : {}),
        }).value,
    );

    if (combat.combatExpansionVersion === 2)
    {
        if (!configuredCombat(combat))
        {
            Object.assign(
                p,
                expandedEquipmentProjection(
                    combat.registries,
                    combat.loadout,
                    p.classId,
                    combat.combatExpansionRules.equipment,
                ),
            );
        }
        for (const field of EQUIPMENT_POOL_FIELDS)
        {
            p.baseResourceMaxima[field] += (poolAfter[field] || 0) - (poolBefore[field] || 0);
        }
        if (poolAfter.drawPerTurn !== undefined)
        {
            // Core's equipment attributes already priced the delta above. The legacy
            // Blight adapter would discard those attributes and reset Draw and pools.
            p.energyMax = p.maxStamina;
            p.drawPerTurn = poolAfter.drawPerTurn;
            if (p.liveStats)
            {
                RecomputeLiveStats(combat, p);
            }
        }
        else
        {
            settleExpandedPools(combat, p);
        }
    }
    if (changeEvent)
    {
        combat.emit('equipmentChanged', changeEvent);
    }
    combat.emit('equipmentRearmed', {
        slotId,
        setIndex,
        pieceId,
        cost: price.cost,
        rule: price.ruleId,
    });
    if (cfg.swapEndsTurn)
    {
        doEndTurn(combat);
    }
}

export const DoSwapArmament = doSwapArmament;
export const DoChangeEquipment = doChangeEquipment;
