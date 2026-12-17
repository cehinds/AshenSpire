// Live derived stats & transparent formula breakdowns for Characters, reusing the game's
// real derivedStatRules engine (src/model/derivedStats.js + src/model/gameProfileRun.js).
import config from './characterConfig.json' with { type: 'json' };
import { ActiveAttributeIds } from '../../../../../src/model/attributeCatalog.js';
import {
    deriveStat,
    resolveDerivedStatRules,
    resolvedRuleRow,
    statRowValue,
} from '../../../../../src/model/derivedStats.js';
import { gameProfileStatOptions, PoiseEnabled } from '../../../../../src/model/gameProfileRun.js';
import { ClassCardAttributeBonus } from '../../../../../engine/kernel/classCardBonus.js';
import { CardTypeRegistry } from '../../liveCardTypes.js';
import { ClassCardRowFor, ProjectCustomClasses } from './characterClassCard.js';
import { studioRegistries as defaultRegistries } from '../../studioCore.js';
import {
    EffectiveAttributes,
    LoadoutModifiers,
    PoolChanges,
} from './characterModifiers.js';

const {
    numbers: ciNums,
    flags: ciFlags,
    attributeKeys,
    derivedRuleIds,
    statIds,
    defaults,
} = config;

function numeric(value, fallback = ciNums.zero)
{
    const parsed = Number(value);
    return Number.isFinite(parsed)
        ? parsed
        : fallback;
}

function resolveRules(registries, classId, activeAttrIds)
{
    const source = registries?.derivedStatRules;
    if (!source)
    {
        return null;
    }
    const profile = registries?.gameProfile;
    const options = profile
        ? gameProfileStatOptions(
            profile,
            {
                attributeIds: activeAttrIds,
            },
            classId,
        )
        : {
            attributeIds: activeAttrIds,
        };
    return resolveDerivedStatRules(source, options);
}

// The class card is a passive: its attribute points count while the class is held.
function withClassCard(hydrated, classDef, registries)
{
    const attributes = hydrated?.attributes ?? {};
    const classRow = ClassCardRowFor(hydrated, classDef, registries, ProjectCustomClasses());
    const bonus = ClassCardAttributeBonus(
        classRow,
        (cardId) => registries?.cards?.get?.(cardId),
        CardTypeRegistry(),
    );
    return Object.fromEntries([...new Set([...Object.keys(attributes), ...Object.keys(bonus)])]
        .map((id) => [id, numeric(attributes[id]) + numeric(bonus[id])]));
}

function emptyBonuses()
{
    return {
        hp: ciNums.zero,
        sp: ciNums.zero,
        mp: ciNums.zero,
        poise: ciNums.zero,
        ward: ciNums.zero,
        openingHand: ciNums.zero,
        draw: ciNums.zero,
        handSize: ciNums.zero,
        physical: ciNums.zero,
        block: ciNums.zero,
        magic: ciNums.zero,
    };
}

function addArmorBonuses(bonuses, hydrated, registries)
{
    const armourList = registries.equipment?.armour ?? [];
    const armorId = hydrated.loadout?.armor;
    const piece = armourList.find(
        (row) => row.id === armorId && (!hydrated.classId || row.classId === hydrated.classId),
    ) ?? armourList.find((row) => row.id === armorId);
    if (!piece)
    {
        return;
    }
    bonuses.poise += numeric(piece.poise ?? piece.poiseThreshold);
    bonuses.hp += numeric(piece.maxHp ?? piece.hp);
    bonuses.ward += numeric(piece.ward);
}

function addArmamentBonuses(bonuses, loadout, registries)
{
    const handIds = [loadout.mainHand, loadout.offHand, loadout.equipSlot].filter(Boolean);
    const armaments = registries.equipment?.armaments ?? [];
    for (const id of handIds)
    {
        const piece = armaments.find((item) => item.id === id);
        if (!piece)
        {
            continue;
        }
        bonuses.poise += numeric(piece.poise);
        bonuses.physical += numeric(piece.attackBonus ?? piece.damageBonus);
        bonuses.block += numeric(piece.blockBonus ?? piece.defenseBonus);
        bonuses.magic += numeric(piece.magicBonus);
    }
}

function addRelicBonuses(bonuses, loadout, registries)
{
    const relicIds = [
        loadout.startingRelic,
        loadout.kitRelic,
        ...(loadout.relics ?? []),
    ].filter(Boolean);
    for (const relicId of new Set(relicIds))
    {
        const relic = registries.relics?.has?.(relicId)
            ? registries.relics.get(relicId)
            : null;
        if (!relic)
        {
            continue;
        }
        bonuses.hp += numeric(relic.maxHpBonus ?? relic.hpBonus);
        bonuses.sp += numeric(relic.spBonus);
        bonuses.mp += numeric(relic.mpBonus);
        bonuses.poise += numeric(relic.poiseBonus);
        bonuses.ward += numeric(relic.wardBonus);
    }
}

function collectLoadoutBonuses(hydrated, registries)
{
    const bonuses = emptyBonuses();
    if (!hydrated?.loadout || !registries)
    {
        return bonuses;
    }
    addArmorBonuses(bonuses, hydrated, registries);
    addArmamentBonuses(bonuses, hydrated.loadout, registries);
    addRelicBonuses(bonuses, hydrated.loadout, registries);
    return bonuses;
}

function buildEntry(statId, receipt, gearBonus)
{
    const base = numeric(receipt.base);
    const levelBonus = numeric(receipt.levelBonus);
    const attrBonus = receipt.tier !== undefined
        ? numeric(receipt.tier) * numeric(receipt.gain, ciNums.one)
        : numeric(receipt.attrBonus);
    return {
        id: statId,
        base,
        attrBonus,
        levelBonus,
        gearBonus,
        total: numeric(receipt.value) + gearBonus,
    };
}

function safeDerive(
    resolved,
    ruleId,
    context,
    fallbackBase,
)
{
    const fallback = {
        base: fallbackBase,
        increase: {
            value: ciNums.zero,
        },
        levelBonus: ciNums.zero,
        value: fallbackBase,
    };
    if (!resolved)
    {
        return fallback;
    }
    try
    {
        return deriveStat(resolved, ruleId, context);
    }
    catch
    {
        return fallback;
    }
}

function channelValue({
    resolved,
    registries,
    channelId,
    attributes,
    level,
})
{
    const row = resolvedRuleRow(resolved || registries?.derivedStatRules, channelId);
    if (row)
    {
        const receipt = statRowValue(row, {
            attributes,
            level,
            statId: channelId,
            lenientAttributes: ciFlags.yes,
        });
        const val = numeric(receipt?.value);
        if (val > ciNums.zero || Object.keys(row).some((key) => Object.hasOwn(attributes, key)))
        {
            return val;
        }
    }
    const fallbacks = config.combatChannelFallbacks?.[channelId] || [];
    if (channelId === derivedRuleIds.magic)
    {
        return Math.max(ciNums.zero, ...fallbacks.map((key) => numeric(attributes[key])));
    }
    for (const key of fallbacks)
    {
        if (attributes[key] !== undefined)
        {
            return numeric(attributes[key]);
        }
    }
    return ciNums.zero;
}

function combatScalingStats({
    resolved,
    registries,
    attributes,
    level,
    bonuses,
})
{
    const phys = channelValue({
        resolved,
        registries,
        channelId: derivedRuleIds.physical,
        attributes,
        level,
    });
    const blk = channelValue({
        resolved,
        registries,
        channelId: derivedRuleIds.block,
        attributes,
        level,
    });
    const mag = channelValue({
        resolved,
        registries,
        channelId: derivedRuleIds.magic,
        attributes,
        level,
    });
    return {
        physical: {
            id: statIds.physical,
            base: ciNums.zero,
            attrBonus: phys,
            levelBonus: ciNums.zero,
            gearBonus: bonuses.physical,
            total: phys + bonuses.physical,
        },
        block: {
            id: statIds.block,
            base: ciNums.zero,
            attrBonus: blk,
            levelBonus: ciNums.zero,
            gearBonus: bonuses.block,
            total: blk + bonuses.block,
        },
        magic: {
            id: statIds.magic,
            base: ciNums.zero,
            attrBonus: mag,
            levelBonus: ciNums.zero,
            gearBonus: bonuses.magic,
            total: mag + bonuses.magic,
        },
    };
}

function poiseEntryFor(
    hydrated,
    resolved,
    context,
    gearPoise,
    registries,
)
{
    if (!PoiseEnabled(registries))
    {
        return {
            id: statIds.poise,
            base: ciNums.zero,
            attrBonus: ciNums.zero,
            levelBonus: ciNums.zero,
            gearBonus: ciNums.zero,
            total: ciNums.zero,
        };
    }
    const enemyPoise = hydrated?.enemy
        ? numeric(hydrated.enemyProfile?.poiseMax)
        : ciNums.zero;
    if (enemyPoise > ciNums.zero)
    {
        return {
            id: statIds.poise,
            base: enemyPoise,
            attrBonus: ciNums.zero,
            levelBonus: ciNums.zero,
            gearBonus: gearPoise,
            total: enemyPoise + gearPoise,
        };
    }
    const receipt = safeDerive(
        resolved,
        derivedRuleIds.poise,
        context,
        defaults.fallbackPoiseBase,
    );
    return buildEntry(statIds.poise, receipt, gearPoise);
}

function buildPoolsAndSecondary({
    hydrated,
    resolved,
    context,
    bonuses,
    registries,
})
{
    const hp = safeDerive(
        resolved,
        derivedRuleIds.hp,
        context,
        defaults.fallbackHpBase,
    );
    const sp = safeDerive(
        resolved,
        derivedRuleIds.sp,
        context,
        defaults.fallbackSpBase,
    );
    const mp = safeDerive(
        resolved,
        derivedRuleIds.mp,
        context,
        defaults.fallbackMpBase,
    );
    const ward = safeDerive(
        resolved,
        derivedRuleIds.ward,
        context,
        ciNums.zero,
    );
    const opening = safeDerive(
        resolved,
        derivedRuleIds.openingHand,
        context,
        defaults.fallbackHandBase,
    );
    const draw = safeDerive(
        resolved,
        derivedRuleIds.draw,
        context,
        defaults.fallbackHandBase,
    );
    const handSize = safeDerive(
        resolved,
        derivedRuleIds.handSize,
        context,
        defaults.fallbackHandSize,
    );
    return {
        hp: buildEntry(statIds.hp, hp, bonuses.hp),
        sp: buildEntry(statIds.sp, sp, bonuses.sp),
        mp: buildEntry(statIds.mp, mp, bonuses.mp),
        poise: poiseEntryFor(
            hydrated,
            resolved,
            context,
            bonuses.poise,
            registries,
        ),
        ward: buildEntry(statIds.ward, ward, bonuses.ward),
        openingHand: buildEntry(statIds.openingHand, opening, bonuses.openingHand),
        draw: buildEntry(statIds.draw, draw, bonuses.draw),
        handSize: buildEntry(statIds.handSize, handSize, bonuses.handSize),
    };
}

/** The attributes the fight uses: spent points plus the class card, gear, relics and curses held. */
export function EffectiveCharacterAttributes(hydrated, registries = defaultRegistries)
{
    const classDef = hydrated?.classId && registries?.classes?.has?.(hydrated.classId)
        ? registries.classes.get(hydrated.classId)
        : null;
    const cardAttributes = withClassCard(hydrated, classDef, registries);

    return EffectiveAttributes(cardAttributes, LoadoutModifiers(hydrated, registries));
}

/**
 * Computes every primary pool, secondary derived stat, and combat scaling bonus with its full
 * formula breakdown (`base + attrBonus + levelBonus + gearBonus = total`).
 */
export function ComputeCharacterDerivedStats(hydrated, registries = defaultRegistries)
{
    const spentAttributes = hydrated?.attributes ?? {};
    const modifiers = LoadoutModifiers(hydrated, registries);
    const level = Math.max(defaults.minLevel, numeric(hydrated?.level, defaults.level));
    const classDef = hydrated?.classId && registries?.classes?.has?.(hydrated.classId)
        ? registries.classes.get(hydrated.classId)
        : null;
    const cardAttributes = withClassCard(hydrated, classDef, registries);
    const attributes = EffectiveAttributes(cardAttributes, modifiers);
    const activeAttrIds = [...new Set([
        ...ActiveAttributeIds(registries),
        ...Object.keys(attributes),
    ])];
    const resolved = resolveRules(registries, hydrated?.classId, activeAttrIds);
    const bonuses = collectLoadoutBonuses(hydrated, registries);
    for (const [pool, change] of Object.entries(PoolChanges(modifiers)))
    {
        bonuses[pool] += change;
    }
    const context = {
        attributes,
        classDef,
        level,
    };
    const pointTotal = activeAttrIds.reduce(
        (sum, key) => sum + numeric(spentAttributes[key]),
        ciNums.zero,
    );
    return {
        pointTotal,
        byId: {
            ...buildPoolsAndSecondary({
                hydrated,
                resolved,
                context,
                bonuses,
                registries,
            }),
            ...combatScalingStats({
                resolved,
                registries,
                attributes,
                level,
                bonuses,
            }),
        },
    };
}
