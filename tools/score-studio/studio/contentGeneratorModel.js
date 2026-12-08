// Pure deterministic procedural generators for decks, loadouts, classes, enemies/characters,
// custom tags, and typed equipment batches (weapons, armors, relics).
import config from './contentGeneratorModel.json' with { type: 'json' };

const {
    characterTags,
    classArchetypes,
    deckArchetypes,
    defaultAttributes,
    defaults,
    emptyLoadoutTemplate,
    enemyArchetypes,
    enemyTiers,
    fallbackTitles,
    flags,
    idPrefixes,
    itemKinds,
    limits,
    modes,
    naming,
    noteTemplates,
    numbers,
    patterns,
    presentationDefaults,
    prng,
    roles,
    seedNamespaces,
    sharedClassId,
    slugFallbacks,
    sources,
    strings,
    tagThemes,
    tuning,
    types,
} = config;

const DECK_ARCHETYPE_IDS = Object.freeze(Object.keys(deckArchetypes));
const CLASS_ARCHETYPE_IDS = Object.freeze(Object.keys(classArchetypes));
const ENEMY_TIER_IDS = Object.freeze(Object.keys(enemyTiers));
const ENEMY_ARCHETYPE_IDS = Object.freeze(Object.keys(enemyArchetypes));
const TAG_THEME_IDS = Object.freeze(Object.keys(tagThemes));
const NON_ALNUM_PATTERN = new RegExp(patterns.nonAlnum, patterns.globalFlags);
const EDGE_UNDERSCORE_PATTERN = new RegExp(patterns.edgeUnderscore, patterns.globalFlags);
const NON_WORD_SPLIT = new RegExp(patterns.nonWordSplit, patterns.globalFlags);
const ITEM_KEY_PREFIX_PATTERN = new RegExp(patterns.itemKeyPrefix, patterns.ignoreCaseFlag);

function clampInt(
    raw,
    fallback,
    minValue,
    maxValue,
)
{
    const parsed = Math.round(Number(raw));
    const chosen = Number.isFinite(parsed)
        ? parsed
        : fallback;
    return Math.max(minValue, Math.min(maxValue, chosen));
}

function fillTemplate(template, tokens)
{
    return Object.entries(tokens).reduce(
        (result, [key, value]) => result.replaceAll(
            `${strings.tokenOpen}${key}${strings.tokenClose}`,
            String(value),
        ),
        template,
    );
}

function hashSeed(seed)
{
    const text = String(seed ?? defaults.seed);
    let hash = prng.fnvOffset;
    for (let index = numbers.zero; index < text.length; index += numbers.one)
    {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, prng.fnvPrime);
    }
    return hash >>> numbers.zero;
}

/** Deterministic PRNG matching FNV-1a + Mulberry32. */
export function CreateSeededRandom(seed)
{
    let stateValue = hashSeed(seed);
    return () =>
    {
        stateValue = (stateValue + prng.mulberryStep) | numbers.zero;
        let mixed = Math.imul(
            stateValue ^ (stateValue >>> prng.mixShiftA),
            prng.mixMaskA | stateValue,
        );
        mixed ^= mixed + Math.imul(
            mixed ^ (mixed >>> prng.mixShiftB),
            prng.mixMaskB | mixed,
        );
        return ((mixed ^ (mixed >>> prng.mixShiftC)) >>> numbers.zero) / prng.uint32Range;
    };
}

function pickIndex(rand, length)
{
    return length > numbers.zero
        ? Math.floor(rand() * length)
        : numbers.zero;
}

function pickFrom(rand, list)
{
    return list.length
        ? list[pickIndex(rand, list.length)]
        : null;
}

function slugify(value, fallback)
{
    const clean = String(value || strings.empty)
        .trim()
        .toLowerCase()
        .replace(NON_ALNUM_PATTERN, strings.underscore)
        .replace(EDGE_UNDERSCORE_PATTERN, strings.empty);
    return clean || fallback;
}

function camelSlug(value, fallback)
{
    const parts = String(value || strings.empty)
        .trim()
        .split(NON_WORD_SPLIT)
        .filter(Boolean);
    if (!parts.length)
    {
        return fallback;
    }
    return parts
        .map((part, index) => (index === numbers.zero
            ? part.toLowerCase()
            : `${part[numbers.zero].toUpperCase()}${part.slice(numbers.one).toLowerCase()}`))
        .join(strings.empty);
}

function uniqueId(base, takenIds)
{
    let candidate = base;
    let suffix = numbers.firstDuplicateSuffix;
    while (takenIds.has(candidate))
    {
        candidate = `${base}${strings.underscore}${suffix}`;
        suffix += numbers.one;
    }
    takenIds.add(candidate);
    return candidate;
}

function uniqueTitle(
    rand,
    prefixes,
    nouns,
    takenNames,
    fallbackLabel,
)
{
    const maxAttempts = prefixes.length * nouns.length;
    for (let attempt = numbers.zero; attempt < maxAttempts; attempt += numbers.one)
    {
        const candidate = `${pickFrom(rand, prefixes)}${strings.space}${pickFrom(rand, nouns)}`;
        if (!takenNames.has(candidate.toLowerCase()))
        {
            takenNames.add(candidate.toLowerCase());
            return candidate;
        }
    }
    let suffix = numbers.firstDuplicateSuffix;
    while (takenNames.has(`${fallbackLabel}${strings.space}${suffix}`.toLowerCase()))
    {
        suffix += numbers.one;
    }
    const label = `${fallbackLabel}${strings.space}${suffix}`;
    takenNames.add(label.toLowerCase());
    return label;
}

function resolveOption(value, validList, rand)
{
    if (value && value !== defaults.auto && validList.includes(value))
    {
        return value;
    }
    return pickFrom(rand, validList);
}

function resolveClassId(requested, classIds, rand)
{
    if (requested === strings.empty)
    {
        return null;
    }
    if (requested && requested !== defaults.auto)
    {
        return requested;
    }
    return classIds.length
        ? pickFrom(rand, classIds)
        : null;
}

function cardMatchesArchetype(card, archetypeProfile)
{
    if (!card || !card.id)
    {
        return flags.no;
    }
    const preferredTypes = archetypeProfile?.preferredTypes || [];
    if (!preferredTypes.length)
    {
        return flags.yes;
    }
    return preferredTypes.includes(card.type) || preferredTypes.includes(card.kind);
}

function pickCardsFromPool({
    pool,
    classId,
    archetypeProfile,
    deckSize,
    maxCopies,
    rand,
})
{
    const forClass = classId
        ? pool.filter(
            card => !card.class || card.class === classId || card.class === sharedClassId,
        )
        : pool;
    const basePool = forClass.length
        ? forClass
        : pool;
    const preferred = basePool.filter(card => cardMatchesArchetype(card, archetypeProfile));
    const ordered = preferred.length
        ? preferred
        : basePool;
    const chosen = [];
    const copyCounts = new Map();
    const fallbackPool = basePool.length
        ? basePool
        : pool;
    let safety = deckSize * limits.maxCopies * tuning.deckPickSafetyMultiplier;
    while (chosen.length < deckSize && fallbackPool.length && safety > numbers.zero)
    {
        safety -= numbers.one;
        const sourceList = ordered.length && rand() < tuning.preferredCardChance
            ? ordered
            : fallbackPool;
        const card = pickFrom(rand, sourceList);
        if (!card?.id)
        {
            continue;
        }
        const current = copyCounts.get(card.id) || numbers.zero;
        if (current >= maxCopies)
        {
            continue;
        }
        copyCounts.set(card.id, current + numbers.one);
        chosen.push(card.id);
    }
    return chosen;
}

function generateFreshCardsForDeck({
    needed,
    seed,
    classId,
    archetypeProfile,
    rank,
    generateCards,
})
{
    if (needed <= numbers.zero || typeof generateCards !== types.fn)
    {
        return [];
    }
    const result = generateCards({
        count: needed,
        seed,
        cls: classId || defaults.auto,
        rank: rank ?? defaults.auto,
        camp: archetypeProfile?.preferredCamp || defaults.auto,
        applyNaming: flags.yes,
    });
    return Array.isArray(result?.cards)
        ? result.cards
        : [];
}

/** Generates deterministic custom decks (optionally generating fresh cards). */
export function GenerateDecks(criteria = {}, context = {})
{
    const count = clampInt(criteria.count, defaults.deckCount, limits.minCount, limits.maxCount);
    const deckSize = clampInt(
        criteria.deckSize,
        defaults.deckSize,
        limits.minDeckSize,
        limits.maxDeckSize,
    );
    const maxCopies = clampInt(
        criteria.maxCopies,
        defaults.maxCopies,
        limits.minCopies,
        limits.maxCopies,
    );
    const seedBase = String(criteria.seed || defaults.seed);
    const cardSource = criteria.cardSource || sources.existingOrGenerate;
    const rand = CreateSeededRandom(`${seedNamespaces.decks}${strings.seedPipe}${seedBase}`);
    const existingCards = Array.isArray(context.cards)
        ? context.cards
        : [];
    const classIds = Array.isArray(context.classIds)
        ? context.classIds
        : [];
    const takenIds = new Set(context.existingDeckIds || []);
    const takenNames = new Set(
        (context.existingDeckNames || []).map(name => String(name).toLowerCase()),
    );
    const decks = [];
    const generatedCards = [];

    for (let index = numbers.zero; index < count; index += numbers.one)
    {
        const archetypeId = resolveOption(criteria.archetype, DECK_ARCHETYPE_IDS, rand);
        const profile = deckArchetypes[archetypeId];
        const assignedClassId = resolveClassId(criteria.classId, classIds, rand);
        const fallbackTitle = `${profile.label}${strings.space}${fallbackTitles.deckSuffix}`;
        const name = uniqueTitle(
            rand,
            naming.deckPrefixes,
            naming.deckNouns,
            takenNames,
            fallbackTitle,
        );
        const id = uniqueId(
            `${idPrefixes.deck}${slugify(name, slugFallbacks.deck)}`,
            takenIds,
        );
        let cardIds = [];
        if (cardSource === sources.generate)
        {
            const freshSeed = [
                seedBase,
                seedNamespaces.deckFresh,
                index + numbers.one,
            ].join(strings.underscore);
            const fresh = generateFreshCardsForDeck({
                needed: deckSize,
                seed: freshSeed,
                classId: assignedClassId,
                archetypeProfile: profile,
                rank: criteria.rank,
                generateCards: context.generateCards,
            });
            generatedCards.push(...fresh);
            cardIds = fresh.map(card => card.id);
        }
        else
        {
            cardIds = pickCardsFromPool({
                pool: existingCards,
                classId: assignedClassId,
                archetypeProfile: profile,
                deckSize,
                maxCopies,
                rand,
            });
            if (cardSource === sources.existingOrGenerate && cardIds.length < deckSize)
            {
                const fillSeed = [
                    seedBase,
                    seedNamespaces.deckFill,
                    index + numbers.one,
                ].join(strings.underscore);
                const fresh = generateFreshCardsForDeck({
                    needed: deckSize - cardIds.length,
                    seed: fillSeed,
                    classId: assignedClassId,
                    archetypeProfile: profile,
                    rank: criteria.rank,
                    generateCards: context.generateCards,
                });
                generatedCards.push(...fresh);
                cardIds.push(...fresh.map(card => card.id));
            }
        }
        decks.push({
            id,
            name,
            assignedClassId,
            isActiveDeckList: Boolean(criteria.setActiveFirst) && index === numbers.zero,
            cardIds: [...new Set(cardIds)],
            notes: fillTemplate(noteTemplates.deck, {
                notes: profile.notes,
                seed: seedBase,
            }),
            archetype: archetypeId,
        });
    }
    return {
        decks,
        cards: generatedCards,
        summary: {
            count: decks.length,
            cardsCreated: generatedCards.length,
            seed: seedBase,
        },
    };
}

function pickItemsOfKind({
    pool,
    kind,
    needed,
    itemSource,
    seed,
    rank,
    rarity,
    rand,
    generateItems,
})
{
    if (needed <= numbers.zero)
    {
        return {
            keys: [],
            created: [],
        };
    }
    const keys = [];
    const created = [];
    if (itemSource !== sources.generate)
    {
        const candidates = pool.filter(item => item?.kind === kind && item?.key);
        const remaining = [...candidates];
        while (keys.length < needed && remaining.length)
        {
            const picked = remaining.splice(
                pickIndex(rand, remaining.length),
                numbers.one,
            )[numbers.zero];
            keys.push(picked.key);
        }
    }
    const missing = needed - keys.length;
    if (
        missing > numbers.zero
        && itemSource !== sources.existing
        && typeof generateItems === types.fn
    )
    {
        const batch = generateItems({
            count: missing,
            kind,
            seed,
            rank: rank ?? defaults.auto,
            rarity: rarity || defaults.auto,
            applyNaming: flags.yes,
        });
        const items = Array.isArray(batch?.items)
            ? batch.items
            : [];
        created.push(...items);
        keys.push(...items.map(item => item.key));
    }
    return {
        keys,
        created,
    };
}

/** Generates deterministic equipment loadouts (optionally generating missing gear). */
export function GenerateLoadouts(criteria = {}, context = {})
{
    const count = clampInt(criteria.count, defaults.loadoutCount, limits.minCount, limits.maxCount);
    const weaponCount = clampInt(
        criteria.weaponCount,
        defaults.weaponCount,
        limits.minEquipmentCount,
        limits.maxWeapons,
    );
    const armourCount = clampInt(
        criteria.armourCount,
        defaults.armourCount,
        limits.minEquipmentCount,
        limits.maxArmours,
    );
    const relicCount = clampInt(
        criteria.relicCount,
        defaults.relicCount,
        limits.minEquipmentCount,
        limits.maxRelics,
    );
    const seedBase = String(criteria.seed || defaults.seed);
    const itemSource = criteria.itemSource || sources.existingOrGenerate;
    const rand = CreateSeededRandom(`${seedNamespaces.loadouts}${strings.seedPipe}${seedBase}`);
    const pool = Array.isArray(context.items)
        ? context.items
        : [];
    const classIds = Array.isArray(context.classIds)
        ? context.classIds
        : [];
    const takenIds = new Set(context.existingLoadoutIds || []);
    const takenNames = new Set(
        (context.existingLoadoutNames || []).map(name => String(name).toLowerCase()),
    );
    const loadouts = [];
    const createdItems = [];

    for (let index = numbers.zero; index < count; index += numbers.one)
    {
        const assignedClassId = resolveClassId(criteria.classId, classIds, rand);
        const name = uniqueTitle(
            rand,
            naming.loadoutPrefixes,
            naming.loadoutNouns,
            takenNames,
            fallbackTitles.loadout,
        );
        const id = uniqueId(
            `${idPrefixes.loadout}${slugify(name, slugFallbacks.loadout)}`,
            takenIds,
        );
        const slotSpecs = [
            [itemKinds.weapon, weaponCount],
            [itemKinds.armour, armourCount],
            [itemKinds.relic, relicCount],
        ];
        const itemKeys = [];
        for (const [kind, needed] of slotSpecs)
        {
            const itemSeed = [
                seedBase,
                slugFallbacks.loadout,
                index + numbers.one,
                kind,
            ].join(strings.underscore);
            const picked = pickItemsOfKind({
                pool,
                kind,
                needed,
                itemSource,
                seed: itemSeed,
                rank: criteria.rank,
                rarity: criteria.rarity,
                rand,
                generateItems: context.generateItems,
            });
            itemKeys.push(...picked.keys);
            createdItems.push(...picked.created);
        }
        loadouts.push({
            id,
            name,
            assignedClassId,
            itemKeys: [...new Set(itemKeys)],
            notes: fillTemplate(noteTemplates.loadout, {
                weapons: weaponCount,
                armours: armourCount,
                relics: relicCount,
                seed: seedBase,
            }),
        });
    }
    return {
        loadouts,
        items: createdItems,
        summary: {
            count: loadouts.length,
            itemsCreated: createdItems.length,
            seed: seedBase,
        },
    };
}

/** Generates deterministic custom classes (and optionally linked starter decks & loadouts). */
export function GenerateClasses(criteria = {}, context = {})
{
    const count = clampInt(criteria.count, defaults.classCount, limits.minCount, limits.maxCount);
    const minHp = clampInt(criteria.minHp, defaults.classMinHp, limits.minHp, limits.maxHp);
    const maxHp = clampInt(criteria.maxHp, defaults.classMaxHp, minHp, limits.maxHp);
    const seedBase = String(criteria.seed || defaults.seed);
    const includeStarterKit = Boolean(criteria.includeStarterKit);
    const rand = CreateSeededRandom(`${seedNamespaces.classes}${strings.seedPipe}${seedBase}`);
    const takenIds = new Set(context.existingClassIds || []);
    const takenNames = new Set(
        (context.existingClassNames || []).map(name => String(name).toLowerCase()),
    );
    const takenDeckIds = new Set(context.existingDeckIds || []);
    const takenLoadoutIds = new Set(context.existingLoadoutIds || []);
    const classes = [];
    const decks = [];
    const loadouts = [];
    const cards = [];
    const items = [];

    for (let index = numbers.zero; index < count; index += numbers.one)
    {
        const archetypeId = resolveOption(criteria.archetype, CLASS_ARCHETYPE_IDS, rand);
        const profile = classArchetypes[archetypeId];
        const name = uniqueTitle(
            rand,
            profile.prefixes,
            profile.nouns,
            takenNames,
            fallbackTitles.customClass,
        );
        const id = uniqueId(
            `${idPrefixes.customClass}${slugify(name, slugFallbacks.customClass)}`,
            takenIds,
        );
        const hpSpan = Math.max(numbers.one, maxHp - minHp + numbers.one);
        const baseHp = minHp + pickIndex(rand, hpSpan) + profile.hpBonus;
        const clampedHp = Math.max(limits.minHp, Math.min(limits.maxHp, baseHp));
        const tint = pickFrom(rand, profile.tints);
        let deckId = null;

        if (includeStarterKit)
        {
            const deckSeed = [
                seedBase,
                seedNamespaces.classDeck,
                index + numbers.one,
            ].join(strings.underscore);
            const deckBatch = GenerateDecks(
                {
                    count: numbers.one,
                    seed: deckSeed,
                    classId: id,
                    archetype: profile.deckArchetype,
                    deckSize: defaults.deckSize,
                    cardSource: criteria.cardSource || sources.existingOrGenerate,
                },
                {
                    ...context,
                    existingDeckIds: takenDeckIds,
                    classIds: [id],
                },
            );
            const starterDeck = deckBatch.decks[numbers.zero];
            if (starterDeck)
            {
                starterDeck.name = `${name}${strings.space}${fallbackTitles.starterDeckSuffix}`;
                deckId = starterDeck.id;
                takenDeckIds.add(starterDeck.id);
                decks.push(starterDeck);
                cards.push(...deckBatch.cards);
            }
            const loadoutSeed = [
                seedBase,
                seedNamespaces.classLoadout,
                index + numbers.one,
            ].join(strings.underscore);
            const loadoutBatch = GenerateLoadouts(
                {
                    count: numbers.one,
                    seed: loadoutSeed,
                    classId: id,
                    weaponCount: defaults.weaponCount,
                    armourCount: defaults.armourCount,
                    relicCount: tuning.starterKitRelicCount,
                    itemSource: criteria.itemSource || sources.existingOrGenerate,
                },
                {
                    ...context,
                    existingLoadoutIds: takenLoadoutIds,
                    classIds: [id],
                },
            );
            const starterLoadout = loadoutBatch.loadouts[numbers.zero];
            if (starterLoadout)
            {
                starterLoadout.name = `${name}${strings.space}${fallbackTitles.starterLoadoutSuffix}`;
                takenLoadoutIds.add(starterLoadout.id);
                loadouts.push(starterLoadout);
                items.push(...loadoutBatch.items);
            }
        }

        classes.push({
            id,
            name,
            description: profile.summary,
            tint,
            maxHp: clampedHp,
            deckId,
            archetype: archetypeId,
            _custom: flags.yes,
        });
    }
    return {
        classes,
        decks,
        loadouts,
        cards,
        items,
        summary: {
            count: classes.length,
            decksCreated: decks.length,
            loadoutsCreated: loadouts.length,
            cardsCreated: cards.length,
            itemsCreated: items.length,
            seed: seedBase,
        },
    };
}

function distributeAttributes(attributeIds, budget, weights, rand)
{
    const keys = attributeIds.length
        ? attributeIds
        : defaultAttributes;
    const stats = Object.fromEntries(keys.map(key => [key, numbers.one]));
    let remaining = Math.max(numbers.zero, budget - keys.length);
    for (let index = numbers.zero; index < keys.length && remaining > numbers.zero; index += numbers.one)
    {
        const weight = weights[index % weights.length] ?? (numbers.one / keys.length);
        const share = Math.min(remaining, Math.floor(budget * weight));
        stats[keys[index]] += share;
        remaining -= share;
    }
    while (remaining > numbers.zero)
    {
        const target = pickFrom(rand, keys);
        stats[target] += numbers.one;
        remaining -= numbers.one;
    }
    return stats;
}

function buildEnemyGearLoadout({
    pool,
    equipFromPool,
    seed,
    rand,
    generateItems,
})
{
    const loadout = structuredClone(emptyLoadoutTemplate);
    const createdItems = [];
    if (!equipFromPool)
    {
        return {
            loadout,
            gearText: strings.empty,
            createdItems,
        };
    }
    const weaponPick = pickItemsOfKind({
        pool,
        kind: itemKinds.weapon,
        needed: tuning.enemyGearSlotCount,
        itemSource: sources.existingOrGenerate,
        seed: `${seed}${strings.underscore}${seedNamespaces.weapon}`,
        rand,
        generateItems,
    });
    const armourPick = pickItemsOfKind({
        pool,
        kind: itemKinds.armour,
        needed: tuning.enemyGearSlotCount,
        itemSource: sources.existingOrGenerate,
        seed: `${seed}${strings.underscore}${seedNamespaces.armour}`,
        rand,
        generateItems,
    });
    const relicPick = pickItemsOfKind({
        pool,
        kind: itemKinds.relic,
        needed: tuning.enemyGearSlotCount,
        itemSource: sources.existingOrGenerate,
        seed: `${seed}${strings.underscore}${seedNamespaces.relic}`,
        rand,
        generateItems,
    });
    createdItems.push(...weaponPick.created, ...armourPick.created, ...relicPick.created);
    const stripPrefix = key => String(key || strings.empty).replace(
        ITEM_KEY_PREFIX_PATTERN,
        strings.empty,
    );
    loadout.mainHand = stripPrefix(weaponPick.keys[numbers.zero]);
    loadout.armor = stripPrefix(armourPick.keys[numbers.zero]);
    loadout.relics = relicPick.keys.map(stripPrefix).filter(Boolean);
    const gearText = [loadout.mainHand, loadout.armor].filter(Boolean).join(strings.commaSpace);
    return {
        loadout,
        gearText,
        createdItems,
    };
}

function buildEnemyMovesAndDeck({
    cards,
    moveCount,
    seed,
    rand,
    generateCards,
})
{
    const pickedIds = pickCardsFromPool({
        pool: cards,
        classId: null,
        archetypeProfile: null,
        deckSize: moveCount,
        maxCopies: numbers.one,
        rand,
    });
    const createdCards = [];
    if (pickedIds.length < moveCount && typeof generateCards === types.fn)
    {
        const batch = generateCards({
            count: moveCount - pickedIds.length,
            seed: `${seed}${strings.underscore}${seedNamespaces.moves}`,
            applyNaming: flags.yes,
        });
        const fresh = Array.isArray(batch?.cards)
            ? batch.cards
            : [];
        createdCards.push(...fresh);
        pickedIds.push(...fresh.map(card => card.id));
    }
    const moves = pickedIds.map((cardId, moveIndex) => ({
        cardId,
        weight: Math.max(numbers.one, moveCount - moveIndex),
        maxConsecutive: moveIndex === numbers.zero
            ? tuning.primaryMoveMaxConsecutive
            : tuning.secondaryMoveMaxConsecutive,
    }));
    const entries = pickedIds.map(cardId => ({
        cardId,
        copies: numbers.one,
    }));
    return {
        moves,
        entries,
        createdCards,
    };
}

/** Generates deterministic enemy or player character records. */
export function GenerateEnemies(criteria = {}, context = {})
{
    const count = clampInt(criteria.count, defaults.enemyCount, limits.minCount, limits.maxCount);
    const minLevel = clampInt(
        criteria.minLevel,
        defaults.enemyMinLevel,
        limits.minLevel,
        limits.maxLevel,
    );
    const maxLevel = clampInt(
        criteria.maxLevel,
        defaults.enemyMaxLevel,
        minLevel,
        limits.maxLevel,
    );
    const seedBase = String(criteria.seed || defaults.seed);
    const isEnemy = criteria.role !== roles.player;
    const equipFromPool = criteria.equipFromPool !== flags.no;
    const rand = CreateSeededRandom(`${seedNamespaces.enemies}${strings.seedPipe}${seedBase}`);
    const attributeIds = Array.isArray(context.attributeIds) && context.attributeIds.length
        ? context.attributeIds
        : defaultAttributes;
    const takenIds = new Set(context.existingCharacterIds || []);
    const takenNames = new Set(
        (context.existingCharacterNames || []).map(name => String(name).toLowerCase()),
    );
    const characters = [];
    const createdItems = [];
    const createdCards = [];

    for (let index = numbers.zero; index < count; index += numbers.one)
    {
        const tierId = resolveOption(criteria.tier, ENEMY_TIER_IDS, rand);
        const tierProfile = enemyTiers[tierId];
        const archetypeId = resolveOption(criteria.archetype, ENEMY_ARCHETYPE_IDS, rand);
        const archetype = enemyArchetypes[archetypeId];
        const name = uniqueTitle(
            rand,
            tierProfile.prefixes,
            archetype.nouns,
            takenNames,
            isEnemy
                ? fallbackTitles.enemy
                : fallbackTitles.character,
        );
        const id = uniqueId(slugify(name, slugFallbacks.character), takenIds);
        const levelSpan = Math.max(numbers.one, maxLevel - minLevel + numbers.one);
        const baseLevel = Math.min(
            limits.maxLevel,
            minLevel + pickIndex(rand, levelSpan) + tierProfile.levelOffset,
        );
        const attributes = distributeAttributes(
            attributeIds,
            tierProfile.statBudget + baseLevel,
            archetype.weights,
            rand,
        );
        const charSeed = [
            seedBase,
            seedNamespaces.char,
            index + numbers.one,
        ].join(strings.underscore);
        const gearBundle = buildEnemyGearLoadout({
            pool: context.items || [],
            equipFromPool,
            seed: charSeed,
            rand,
            generateItems: context.generateItems,
        });
        createdItems.push(...gearBundle.createdItems);
        const moveCount = clampInt(
            criteria.deckSize,
            tierProfile.moveCount,
            limits.minCopies,
            limits.maxDeckSize,
        );
        const moveBundle = buildEnemyMovesAndDeck({
            cards: context.cards || [],
            moveCount,
            seed: charSeed,
            rand,
            generateCards: context.generateCards,
        });
        createdCards.push(...moveBundle.createdCards);
        const tint = pickFrom(rand, archetype.tints);
        const tags = [
            isEnemy
                ? characterTags.enemyPrefix
                : characterTags.playerPrefix,
            `${characterTags.tierPrefix}${tierId}`,
            `${characterTags.archetypePrefix}${archetypeId}`,
        ];
        characters.push({
            id,
            name,
            builtin: flags.no,
            enemy: isEnemy,
            mode: isEnemy
                ? modes.scripted
                : modes.built,
            tier: isEnemy
                ? tierId
                : strings.empty,
            classId: criteria.classId && criteria.classId !== defaults.auto
                ? criteria.classId
                : strings.empty,
            art: strings.empty,
            level: baseLevel,
            gear: gearBundle.gearText,
            deckEntries: moveBundle.entries.length,
            description: archetype.summary,
            tags,
            attributes,
            levelProfile: {
                min: Math.max(limits.minLevel, baseLevel - numbers.one),
                max: Math.min(limits.maxLevel, baseLevel + numbers.one),
            },
            presentation: {
                art: strings.empty,
                portraitDataUrl: strings.empty,
                size: tierProfile.size,
                tint,
                glyph: archetype.glyph,
                artFaces: presentationDefaults.artFaces,
                spriteScale: presentationDefaults.spriteScale,
                footAnchor: presentationDefaults.footAnchor,
            },
            loadout: gearBundle.loadout,
            deck: {
                deckId: strings.empty,
                entries: moveBundle.entries,
            },
            enemyProfile: {
                tier: tierId,
                size: tierProfile.size,
                poiseMax: tierProfile.poiseBase + baseLevel,
                equipmentSp: numbers.zero,
                equipmentPower: numbers.zero,
                moves: moveBundle.moves,
                weaknesses: [...archetype.weaknesses],
                arcaneExposure: {
                    threshold: tierProfile.arcaneThreshold,
                    mode: archetype.arcaneMode,
                    onBreak: archetype.arcaneOnBreak,
                },
            },
            sprites: {},
        });
    }
    return {
        characters,
        items: createdItems,
        cards: createdCards,
        summary: {
            count: characters.length,
            itemsCreated: createdItems.length,
            cardsCreated: createdCards.length,
            seed: seedBase,
        },
    };
}

function matchMemberTags(availableTags, hints, rand)
{
    if (!availableTags.length)
    {
        return [];
    }
    const lowered = availableTags.map(tag => ({
        id: tag,
        lower: String(tag).toLowerCase(),
    }));
    const matches = lowered
        .filter(entry => hints.some(hint => entry.lower.includes(hint)))
        .map(entry => entry.id);
    const pool = matches.length
        ? matches
        : availableTags;
    const chosen = new Set();
    const targetCount = Math.min(tuning.memberTagMaxCount, pool.length);
    const maxAttempts = targetCount * tuning.memberTagAttemptMultiplier;
    for (
        let attempt = numbers.zero;
        attempt < maxAttempts && chosen.size < targetCount;
        attempt += numbers.one
    )
    {
        const candidate = pickFrom(rand, pool);
        if (candidate)
        {
            chosen.add(candidate);
        }
    }
    return [...chosen];
}

/** Generates deterministic custom tags compatible with balanceCustomTags.json. */
export function GenerateTags(criteria = {}, context = {})
{
    const count = clampInt(criteria.count, defaults.tagCount, limits.minCount, limits.maxCount);
    const seedBase = String(criteria.seed || defaults.seed);
    const includeMembers = criteria.includeMembers !== flags.no;
    const includeEffects = criteria.includeEffects !== flags.no;
    const includeTriggers = Boolean(criteria.includeTriggers);
    const prefix = String(criteria.idPrefix || defaults.customTagPrefix);
    const rand = CreateSeededRandom(`${seedNamespaces.tags}${strings.seedPipe}${seedBase}`);
    const availableTags = Array.isArray(context.availableTags)
        ? context.availableTags.filter(Boolean)
        : [];
    const takenIds = new Set(context.existingTagIds || []);
    const takenNames = new Set(
        (context.existingTagNames || []).map(name => String(name).toLowerCase()),
    );
    const tags = [];

    for (let index = numbers.zero; index < count; index += numbers.one)
    {
        const themeId = resolveOption(criteria.theme, TAG_THEME_IDS, rand);
        const theme = tagThemes[themeId];
        const name = uniqueTitle(
            rand,
            theme.prefixes,
            theme.nouns,
            takenNames,
            fallbackTitles.tag,
        );
        const baseId = `${prefix}${camelSlug(name, slugFallbacks.tag)}`;
        const id = uniqueId(baseId, takenIds);
        const icon = pickFrom(rand, theme.icons) || strings.empty;
        const members = includeMembers
            ? matchMemberTags(availableTags, theme.memberHints, rand)
            : [];
        const effects = includeEffects
            ? [structuredClone(pickFrom(rand, theme.effects))]
            : [];
        const triggers = includeTriggers
            ? [structuredClone(pickFrom(rand, theme.triggers))]
            : [];
        const entry = {
            id,
            name,
            enabled: flags.yes,
            icon,
            blurb: theme.blurb,
            members,
            effects,
        };
        if (triggers.length)
        {
            entry.triggers = triggers;
        }
        tags.push(entry);
    }
    return {
        tags,
        summary: {
            count: tags.length,
            seed: seedBase,
        },
    };
}

/** Merges generated tags into an existing custom-tags config object without losing prior entries. */
export function MergeCustomTagsDocument(existingDoc, generatedTags)
{
    const base = existingDoc && typeof existingDoc === types.object
        ? structuredClone(existingDoc)
        : {
            $note: defaults.customTagNote,
            parentNode: defaults.customTagParentNode,
            chip: {
                color: defaults.customTagChipColor,
                glyph: defaults.customTagChipGlyph,
            },
            tags: [],
        };
    const current = Array.isArray(base.tags)
        ? base.tags
        : [];
    const takenIds = new Set(current.map(tag => tag?.id).filter(Boolean));
    const added = [];
    for (const tag of generatedTags || [])
    {
        if (!tag?.id || takenIds.has(tag.id))
        {
            continue;
        }
        takenIds.add(tag.id);
        current.push(structuredClone(tag));
        added.push(tag);
    }
    base.tags = current;
    return {
        document: base,
        addedCount: added.length,
    };
}

/** Generates typed equipment (weapons, armors, or relics) through the injected item generator. */
export function GenerateEquipment(criteria = {}, context = {})
{
    const count = clampInt(
        criteria.count,
        defaults.equipmentCount,
        limits.minCount,
        limits.maxCount,
    );
    const seedBase = String(criteria.seed || defaults.seed);
    if (typeof context.generateItems !== types.fn)
    {
        return {
            items: [],
            summary: {
                count: numbers.zero,
                seed: seedBase,
            },
        };
    }
    const result = context.generateItems({
        count,
        seed: seedBase,
        kind: criteria.kind || defaults.auto,
        rarity: criteria.rarity || defaults.auto,
        rank: criteria.rank === defaults.auto || criteria.rank === undefined
            ? defaults.auto
            : Number(criteria.rank),
        gearType: criteria.gearType || defaults.auto,
        gearGroup: criteria.gearGroup || defaults.auto,
        range: criteria.range || defaults.auto,
        element: criteria.element || defaults.auto,
        traitCount: criteria.traitCount === defaults.auto || criteria.traitCount === undefined
            ? defaults.auto
            : Number(criteria.traitCount),
        relicMode: criteria.relicMode || defaults.auto,
        aimMaxCp: criteria.aimMaxCp !== flags.no,
        applyNaming: criteria.applyNaming !== flags.no,
    });
    const items = Array.isArray(result?.items)
        ? result.items
        : [];
    return {
        items,
        summary: {
            count: items.length,
            seed: seedBase,
        },
    };
}

export const CONTENT_GENERATOR_OPTIONS = Object.freeze({
    deckArchetypes: DECK_ARCHETYPE_IDS,
    classArchetypes: CLASS_ARCHETYPE_IDS,
    enemyTiers: ENEMY_TIER_IDS,
    enemyArchetypes: ENEMY_ARCHETYPE_IDS,
    tagThemes: TAG_THEME_IDS,
});
