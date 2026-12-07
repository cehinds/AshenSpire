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
import { gameProfileStatOptions } from '../../../../../src/model/gameProfileRun.js';
import { studioRegistries as defaultRegistries } from '../../studioCore.js';

const {
    attributeKeys,
    derivedRuleIds,
    statIds,
    defaults,
} = config;

function numeric(value, fallback = 0)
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

function emptyBonuses()
{
    return {
        hp: 0,
        sp: 0,
        mp: 0,
        poise: 0,
        ward: 0,
        openingHand: 0,
        draw: 0,
        handSize: 0,
        physical: 0,
        block: 0,
        magic: 0,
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
        ? numeric(receipt.tier) * numeric(receipt.gain, 1)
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
            value: 0,
        },
        levelBonus: 0,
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
            lenientAttributes: true,
        });
        const val = numeric(receipt?.value);
        if (val > 0 || Object.keys(row).some((key) => Object.hasOwn(attributes, key)))
        {
            return val;
        }
    }
    const fallbacks = config.combatChannelFallbacks?.[channelId] || [];
    if (channelId === derivedRuleIds.magic)
    {
        return Math.max(0, ...fallbacks.map((key) => numeric(attributes[key])));
    }
    for (const key of fallbacks)
    {
        if (attributes[key] !== undefined)
        {
            return numeric(attributes[key]);
        }
    }
    return 0;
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
            base: 0,
            attrBonus: phys,
            levelBonus: 0,
            gearBonus: bonuses.physical,
            total: phys + bonuses.physical,
        },
        block: {
            id: statIds.block,
            base: 0,
            attrBonus: blk,
            levelBonus: 0,
            gearBonus: bonuses.block,
            total: blk + bonuses.block,
        },
        magic: {
            id: statIds.magic,
            base: 0,
            attrBonus: mag,
            levelBonus: 0,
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
)
{
    const enemyPoise = hydrated?.enemy
        ? numeric(hydrated.enemyProfile?.poiseMax)
        : 0;
    if (enemyPoise > 0)
    {
        return {
            id: statIds.poise,
            base: enemyPoise,
            attrBonus: 0,
            levelBonus: 0,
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
        0,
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
        ),
        ward: buildEntry(statIds.ward, ward, bonuses.ward),
        openingHand: buildEntry(statIds.openingHand, opening, bonuses.openingHand),
        draw: buildEntry(statIds.draw, draw, bonuses.draw),
        handSize: buildEntry(statIds.handSize, handSize, bonuses.handSize),
    };
}

/**
 * Computes every primary pool, secondary derived stat, and combat scaling bonus with its full
 * formula breakdown (`base + attrBonus + levelBonus + gearBonus = total`).
 */
export function ComputeCharacterDerivedStats(hydrated, registries = defaultRegistries)
{
    const attributes = hydrated?.attributes ?? {};
    const level = Math.max(defaults.minLevel, numeric(hydrated?.level, defaults.level));
    const classDef = hydrated?.classId && registries?.classes?.has?.(hydrated.classId)
        ? registries.classes.get(hydrated.classId)
        : null;
    const activeAttrIds = [...new Set([
        ...ActiveAttributeIds(registries),
        ...Object.keys(attributes),
    ])];
    const resolved = resolveRules(registries, hydrated?.classId, activeAttrIds);
    const bonuses = collectLoadoutBonuses(hydrated, registries);
    const context = {
        attributes,
        classDef,
        level,
    };
    const pointTotal = activeAttrIds.reduce((sum, key) => sum + numeric(attributes[key]), 0);
    return {
        pointTotal,
        byId: {
            ...buildPoolsAndSecondary({
                hydrated,
                resolved,
                context,
                bonuses,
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
