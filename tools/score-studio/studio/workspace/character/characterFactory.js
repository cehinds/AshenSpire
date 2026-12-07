// Pure factory for creating or duplicating custom Character records (kept free of UI/view
// imports so kindStores.js can register it early without circular module graphs).
import { ActiveAttributeIds } from '../../../../../src/model/attributeCatalog.js';
import config from './characterConfig.json' with { type: 'json' };

const {
    numbers: ciNums,
    flags: ciFlags,
    modes,
    tagPrefixes,
    attributeKeys,
    defaults,
    separators,
    strings,
} = config;

function cloneJson(value)
{
    return value === undefined
        ? undefined
        : JSON.parse(JSON.stringify(value));
}

function uniqueId(baseName, takenIds)
{
    const badChars = new RegExp(strings.idPattern, strings.idFlags);
    const edgeChars = new RegExp(strings.leadingTrailingUnderscore, strings.idFlags);
    const slug = String(baseName || strings.customIdPrefix)
        .toLowerCase()
        .replace(badChars, separators.underscore)
        .replace(edgeChars, strings.empty) || strings.customIdPrefix;
    let candidate = slug;
    let suffix = ciNums.one;
    while (takenIds.has(candidate))
    {
        suffix += ciNums.one;
        candidate = [slug, suffix].join(separators.underscore);
    }
    return candidate;
}

function defaultLoadoutFor(base)
{
    return cloneJson(base?.loadout ?? {
        mainHand: strings.empty,
        offHand: strings.empty,
        armor: strings.empty,
        equipSlot: strings.empty,
        relics: [],
        startingRelic: strings.empty,
        kitRelic: strings.empty,
        flasks: {
            hp: ciNums.zero,
            mana: ciNums.zero,
        },
        abilityCard: strings.empty,
        signatureCard: strings.empty,
        skillFeats: [],
    });
}

function defaultEnemyProfileFor(base)
{
    return cloneJson(base?.enemyProfile ?? {
        tier: base?.tier ?? strings.empty,
        size: strings.defaultSize,
        poiseMax: defaults.poiseMax,
        equipmentSp: ciNums.zero,
        equipmentPower: ciNums.zero,
        moves: [],
        weaknesses: [],
        arcaneExposure: {
            threshold: defaults.arcaneThreshold,
            mode: strings.empty,
            onBreak: strings.empty,
        },
    });
}

function defaultPresentationFor(base)
{
    return cloneJson(base?.presentation ?? {
        art: base?.art ?? strings.empty,
        portraitDataUrl: strings.empty,
        size: strings.defaultSize,
        tint: strings.empty,
        glyph: strings.empty,
        artFaces: strings.defaultFacing,
        spriteScale: defaults.spriteScale,
        footAnchor: defaults.footAnchor,
    });
}

/** Factory registered in kindStores.js for creating or duplicating a custom character record. */
export function CreateCustomCharacterRecord(base, takenIds)
{
    const id = uniqueId(base?.name, takenIds);
    const isEnemy = Boolean(base?.enemy);
    const activeIds = ActiveAttributeIds();
    const keys = activeIds.length
        ? activeIds
        : attributeKeys;
    const baseAttrs = Object.fromEntries(keys.map((key) => [key, defaults.level]));
    return {
        id,
        name: base?.name || id,
        builtin: ciFlags.no,
        enemy: isEnemy,
        mode: isEnemy
            ? modes.scripted
            : modes.built,
        tier: base?.tier ?? strings.empty,
        classId: base?.classId ?? strings.empty,
        art: base?.art ?? strings.empty,
        level: base?.level ?? defaults.level,
        gear: base?.gear ?? strings.empty,
        deckEntries: base?.deckEntries ?? ciNums.zero,
        description: base?.description ?? strings.empty,
        tags: cloneJson(base?.tags ?? [isEnemy
            ? tagPrefixes.enemy
            : tagPrefixes.player]),
        attributes: cloneJson(base?.attributes ?? baseAttrs),
        levelProfile: cloneJson(base?.levelProfile ?? {
            min: defaults.level,
            max: defaults.level,
        }),
        presentation: defaultPresentationFor(base),
        loadout: defaultLoadoutFor(base),
        deck: cloneJson(base?.deck ?? {
            deckId: strings.empty,
            entries: [],
        }),
        enemyProfile: defaultEnemyProfileFor(base),
        sprites: cloneJson(base?.sprites ?? {}),
    };
}
