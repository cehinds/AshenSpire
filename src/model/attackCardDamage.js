const VALUE_CONFIGS = Object.freeze([
    'attackCards',
    'defenseCards',
    'potencyCards',
    'poiseCards',
    'wardCards',
]);

function statusIds(effects = [])
{
    return [...new Set(
        effects
            .filter((effect) => effect?.op === 'applyStatus' && typeof effect.status === 'string')
            .map((effect) => effect.status),
    )].sort();
}

function costOf(face, key)
{
    const value = face?.[key];
    if (key === 'cost' && value === 'X')
    {
        return 1;
    }
    return Number.isFinite(value) ? value : 0;
}

function addToAmount(amount, bonus)
{
    if (!bonus)
    {
        return amount;
    }
    if (typeof amount === 'number')
    {
        return Math.max(0, amount + bonus);
    }
    return { f: 'add', args: [amount, bonus], min: 0 };
}

function costDerivedValue(face, config)
{
    const action = costOf(face, 'cost');
    const mana = costOf(face, 'manaCost');
    const stamina = costOf(face, 'staminaCost');
    const reduction = config.statusEffectReductionMultiplier * statusIds(face?.effects)
        .reduce((sum, id) => sum + (config.statusMultipliers?.[id] ?? 0), 0);
    return Math.floor(
        config.globalMultiplier * (
            action * config.actionCostMultiplier
            + mana * config.manaCostMultiplier
            + stamina * config.staminaCostMultiplier
        ) - reduction,
    );
}

/**
 * The deterministic base damage contributed by a card's three resource costs.
 * X-cost cards spend one Action per repeated hit, so their per-hit base uses
 * one Action while the existing hit formula controls how many times it lands.
 */
export function attackCardBaseDamage(face, config)
{
    const cardBonus = config.cardBonuses[face?.id] ?? 0;
    return Math.max(0, costDerivedValue(face, config) + cardBonus);
}

export function cardIsMagical(face)
{
    if (face?.damageSchool)
    {
        return face.damageSchool !== 'physical';
    }
    const tags = face?.cardTags || face?.tags || [];
    if (
        tags.some((tag) =>
            ['magic', 'magical', 'arcane', 'holy', 'fire', 'spell']
                .includes(String(typeof tag === 'string' ? tag : tag?.id).split(':').at(-1))
        )
    )
    {
        return true;
    }
    return (face?.manaCost || 0) > 0;
}

function cardMetadata(bundle)
{
    const schools = profileSchools(bundle);
    let tags;
    return {
        schools,
        get tags()
        {
            if (tags)
            {
                return tags;
            }
            // Empty card tables never read tagging. Build on the first card lookup,
            // once per operation, preserving order, duplicates and empty tag ids.
            const rows = (bundle.tagging || []).filter((row) => row?.family === 'card');
            tags = new Map();
            for (const row of rows)
            {
                // The original lookup used strict equality: NaN never matches itself.
                if (Number.isNaN(row.objectId))
                {
                    continue;
                }
                if (!tags.has(row.objectId))
                {
                    tags.set(row.objectId, []);
                }
                tags.get(row.objectId).push(row.tagId);
            }
            return tags;
        },
    };
}

function numericBaseline(effects, op)
{
    const numeric = (effects || []).filter((effect) =>
        effect.op === op && typeof effect.amount === 'number'
    );
    return numeric.find((effect) => !effect.if)?.amount
        ?? (numeric.length ? Math.min(...numeric.map((effect) => effect.amount)) : null);
}

function referenceOperation(card, configName)
{
    if (configName === 'attackCards')
    {
        return 'damage';
    }
    if (configName === 'defenseCards')
    {
        return 'block';
    }
    if (configName === 'potencyCards')
    {
        return [card.effects, card.upgrade?.effects]
                .some((effects) => (effects || []).some((effect) => effect.op === 'damage'))
            ? 'damage'
            : 'block';
    }
    return 'poiseDamage';
}

function projectOperation(face, effects, op, baseValue, authoredReference)
{
    const matching = effects
        .map((effect, index) => ({ effect, index }))
        .filter(({ effect }) => effect.op === op && typeof effect.amount === 'number');
    const primary = matching.find(({ effect }) => !effect.if);
    const currentBase = numericBaseline(face.effects, op);
    const adjustedBase = addToAmount(
        baseValue,
        currentBase !== null && authoredReference !== null ? currentBase - authoredReference : 0,
    );

    if (primary)
    {
        primary.effect.amount = adjustedBase;
        return;
    }

    if (matching.length)
    {
        const authoredBase = Math.min(...matching.map(({ effect }) => effect.amount));
        for (const { effect } of matching)
        {
            effect.amount = addToAmount(adjustedBase, effect.amount - authoredBase);
        }
        return;
    }

    // Only formula-valued amounts remain (Last Stand's missing HP, Blight
    // Nova's Crimson Blight). They are the card's whole value as its text
    // states it, and they stay exactly as authored: a cost-derived base in
    // front of them would be a SECOND effect, and every per-effect addition —
    // DR or PR on Block and damage, impact per hit — would land twice
    // (#1247 review). eligibleCards gives such a face no row for this operation.
}

function projectEffects(face, configs, references, priceFace = face)
{
    const effects = (face.effects || []).map((effect) => ({ ...effect }));
    const magical = cardIsMagical(face);
    if (face.type === 'attack')
    {
        const config = magical ? configs.potencyCards : configs.attackCards;
        const name = magical ? 'potencyCards' : 'attackCards';
        projectOperation(
            face,
            effects,
            'damage',
            attackCardBaseDamage(priceFace, config),
            references[name],
        );
    }
    if (effects.some((effect) => effect.op === 'block'))
    {
        const config = magical ? configs.potencyCards : configs.defenseCards;
        const name = magical ? 'potencyCards' : 'defenseCards';
        projectOperation(
            face,
            effects,
            'block',
            attackCardBaseDamage(priceFace, config),
            references[name],
        );
    }
    if (face.type === 'attack' && effects.some((effect) => effect.op === 'poiseDamage'))
    {
        const config = magical ? configs.wardCards : configs.poiseCards;
        const name = magical ? 'wardCards' : 'poiseCards';
        projectOperation(
            face,
            effects,
            'poiseDamage',
            attackCardBaseDamage(priceFace, config),
            references[name],
        );
    }
    return effects;
}

function ratingValues(face, configs)
{
    if (face.type !== 'attack')
    {
        return undefined;
    }
    // A card that authors its own poise damage already carries its impact in
    // that effect, which the matching formula projects (projectEffects). A
    // per-hit value on top would count it twice: Poise Breaker's 10 became
    // 10 + 10 (#1247 review). Its hit keeps the category default, as it always
    // has, and the explicit effect stays additional impact (SPEC §13.4).
    if ((face.effects || []).some((effect) => effect.op === 'poiseDamage'))
    {
        return undefined;
    }
    const magical = cardIsMagical(face);
    return {
        [magical ? 'ward' : 'poise']: attackCardBaseDamage(
            face,
            magical ? configs.wardCards : configs.poiseCards,
        ),
    };
}

function projectFaces(card, configs, tags, school)
{
    const withSchool = (face) => (school ? { ...face, damageSchool: school } : face);
    const baseFace = withSchool({ ...card, tags, effects: card.effects || [] });
    const upgradedFace = card.upgrade
        ? withSchool({
            ...card,
            ...card.upgrade,
            tags,
            effects: card.upgrade.effects ?? card.effects ?? [],
        })
        : null;
    const references = Object.fromEntries(VALUE_CONFIGS.map((name) => [
        name,
        numericBaseline(baseFace.effects, referenceOperation(baseFace, name))
            ?? numericBaseline(upgradedFace?.effects, referenceOperation(baseFace, name)),
    ]));
    const face = (source) =>
    {
        const values = ratingValues(source, configs);
        return {
            // Fixed upgrades author their value delta explicitly. Their higher payment
            // must not add a second upgrade bonus; advanced multipliers still value
            // the base resource budget before applying the authored effect delta.
            effects: projectEffects(
                source,
                configs,
                references,
                source === upgradedFace && source.costRule === 'fixed'
                    ? {
                        ...source,
                        cost: baseFace.cost,
                        manaCost: baseFace.manaCost,
                        staminaCost: baseFace.staminaCost,
                    }
                    : source,
            ),
            ...(values ? { cardRatingValues: values } : {}),
        };
    };
    return { base: face(baseFace), upgrade: upgradedFace ? face(upgradedFace) : null };
}

/**
 * The schools a basic-card profile can put a card in (`staffMagicAttack`
 * makes Strike magical). Magic-ness is all the projection reads, so one
 * representative school per side is enough.
 */
// Malformed tables are validate.js's to name; this reads only what is well formed.
const listOf = (value) => (Array.isArray(value) ? value : []);

function addPackageSchools(weaponPackage, profilesById, addSchool)
{
    const priorityRefs = weaponPackage?.priorityAttackRefs;
    if (!weaponPackage || typeof weaponPackage !== 'object' || !Array.isArray(priorityRefs))
    {
        return;
    }
    const fillerProfileId = weaponPackage.fillerAttackProfileId;
    for (const authoredRef of priorityRefs)
    {
        const cardRef = typeof authoredRef === 'string'
            ? { cardId: authoredRef }
            : authoredRef;
        const profileId = cardRef?.profileId || fillerProfileId;
        addSchool(cardRef?.cardId, profilesById.get(profileId));
    }
}

function addEquipmentSchools(equipment, add)
{
    const profiles = listOf(equipment?.basicCardProfiles);
    for (const profile of profiles)
    {
        add(profile.baseCardId, profile);
    }
    // A weapon package deals its priority cards under a profile too — the ref's
    // own, else the package's filler (model/loadout.js WeaponCardPackageModel) —
    // so a staff listing a card there makes that card magical as well.
    const byId = new Map(profiles.map((profile) => [profile?.id, profile]));
    for (const piece of listOf(equipment?.armaments))
    {
        addPackageSchools(piece?.weaponCardPackage, byId, add);
    }
}

function profileSchools(bundle)
{
    const schools = new Map();
    const add = (cardId, profile) =>
    {
        if (!cardId || typeof profile?.damageSchool !== 'string')
        {
            return;
        }
        if (!schools.has(cardId))
        {
            schools.set(cardId, []);
        }
        schools.get(cardId).push(profile.damageSchool);
    };
    // A card table built for another game's equipment (the legacy cards) is also dealt by it.
    const tables = [
        bundle.equipment,
        ...listOf(bundle.dealingEquipment),
    ];
    for (const equipment of tables)
    {
        addEquipmentSchools(equipment, add);
    }
    return schools;
}

function alternateSchool(card, tags, schools)
{
    const authoredMagical = cardIsMagical({ ...card, tags });
    return (schools.get(card.id) || [])
        .find((school) =>
            cardIsMagical({ ...card, tags, damageSchool: school }) !== authoredMagical
        ) || null;
}

function projectCard(card, configs, tags = [], otherSchool = null)
{
    const { base, upgrade } = projectFaces(card, configs, tags, null);
    const projected = { ...card, ...base };
    if (card.upgrade)
    {
        projected.upgrade = { ...card.upgrade, ...upgrade };
    }
    // A profile that moves this card across the physical/magical line resolves
    // it through the OTHER formulas (PR for damage and Block, Ward for impact);
    // registries.resolveCard swaps this face in once the resolved school is
    // known. Projecting it here keeps the result deterministic and frozen.
    if (otherSchool)
    {
        const other = projectFaces(card, configs, tags, otherSchool);
        projected.schoolVariant = {
            magical: cardIsMagical({ ...card, tags, damageSchool: otherSchool }),
            ...other.base,
            ...(other.upgrade ? { upgrade: other.upgrade } : {}),
        };
    }
    return projected;
}

/**
 * The card definition as it resolves in `school`: the projected face for that
 * side of the physical/magical line. A card no profile moves, or a school on
 * the side it was projected for, is returned unchanged.
 */
export function cardForSchool(def, school)
{
    const variant = def?.schoolVariant;
    if (!variant || typeof school !== 'string')
    {
        return def;
    }
    if (cardIsMagical({ ...def, damageSchool: school }) !== variant.magical)
    {
        return def;
    }
    const { schoolVariant, cardRatingValues, ...rest } = def;
    const resolved = {
        ...rest,
        effects: variant.effects,
        ...(variant.cardRatingValues ? { cardRatingValues: variant.cardRatingValues } : {}),
    };
    if (def.upgrade)
    {
        const { cardRatingValues: upgradedValues, ...upgradeRest } = def.upgrade;
        resolved.upgrade = {
            ...upgradeRest,
            effects: variant.upgrade.effects,
            ...(variant.upgrade.cardRatingValues
                ? { cardRatingValues: variant.upgrade.cardRatingValues }
                : {}),
        };
    }
    return resolved;
}

/**
 * Apply the configured formula before registries freeze definitions. The
 * authored bundle remains unchanged, so rebuilding with another settings
 * snapshot is deterministic and cannot compound prior projections.
 */
export function projectAttackCardDamageBundle(source = {})
{
    const materialized = materializeCardValueBonuses(source);
    const configs = materialized.balance?.damage;
    for (const name of VALUE_CONFIGS)
    {
        if (!configs?.[name])
        {
            throw new Error(`balance.damage.${name} is required`);
        }
    }

    const metadata = cardMetadata(materialized);
    const cards = (materialized.cards || []).map((card) =>
    {
        const tags = metadata.tags.get(card.id) || [];
        return projectCard(card, configs, tags, alternateSchool(card, tags, metadata.schools));
    });

    return {
        ...materialized,
        cards,
    };
}

function eligibleCards(bundle, configName, metadata)
{
    const eligible = [];
    // A NUMERIC amount, because that is all projectOperation moves.
    const has = (card, op) =>
        [card.effects, card.upgrade?.effects]
            .some((effects) =>
                (effects || []).some((effect) =>
                    effect.op === op && typeof effect.amount === 'number'
                )
            );
    for (const card of bundle.cards || [])
    {
        const tags = metadata.tags.get(card.id) || [];
        const authored = cardIsMagical({ ...card, tags });
        const other = alternateSchool(card, tags, metadata.schools);
        const sides = other ? [authored, !authored] : [authored];
        const fits = (magical) => (
            (configName === 'attackCards' && card.type === 'attack' && !magical
                && has(card, 'damage'))
            || (configName === 'potencyCards' && magical
                && (has(card, 'damage') || has(card, 'block')))
            || (configName === 'defenseCards' && !magical && has(card, 'block'))
            || (configName === 'poiseCards' && card.type === 'attack' && !magical)
            || (configName === 'wardCards' && card.type === 'attack' && magical)
        );
        if (sides.some(fits))
        {
            eligible.push(card);
        }
    }
    return eligible;
}

function defaultCardBonus(bundle, row, configName, config)
{
    const op = referenceOperation(row, configName);
    const baseFace = { ...row, effects: row.effects || [] };
    const upgradedFace = row.upgrade
        ? {
            ...row,
            ...row.upgrade,
            effects: row.upgrade.effects ?? row.effects ?? [],
        }
        : null;
    const face = numericBaseline(baseFace.effects, op) === null ? upgradedFace : baseFace;
    const authored = numericBaseline(face?.effects, op);
    if (authored === null)
    {
        return 0;
    }
    return authored - costDerivedValue(face, config);
}

export function materializeCardValueBonuses(source = {})
{
    const damage = source.balance?.damage;
    if (!damage)
    {
        return source;
    }
    const metadata = cardMetadata(source);
    const materializedDamage = Object.fromEntries(VALUE_CONFIGS.map((configName) =>
    {
        const config = damage[configName] || {};
        const defaults = Object.fromEntries(
            eligibleCards(source, configName, metadata)
                .map((row) => [row.id, defaultCardBonus(source, row, configName, config)]),
        );
        const statusDefaults = Object.fromEntries(
            (source.statuses || []).map((status) => [status.id, 0]),
        );
        return [configName, {
            ...config,
            statusMultipliers: { ...statusDefaults, ...(config.statusMultipliers || {}) },
            cardBonuses: { ...defaults, ...(config.cardBonuses || {}) },
        }];
    }));
    return {
        ...source,
        balance: { ...source.balance, damage: { ...damage, ...materializedDamage } },
    };
}

const CONTAINERS = Object.freeze({
    statusMultipliers: 'must be an object keyed by every status id',
    cardBonuses: 'must be an object keyed by every applicable card id',
});

export function attackCardDamageConfigProblems(bundle = {})
{
    const problems = [];
    // Read the containers' shape BEFORE materializing: materializing spreads
    // them over the defaults, which turns an array into an object and a null
    // into nothing, so a malformed container would pass (or, for a null, throw)
    // instead of being named. A malformed one is reported here and replaced by
    // an empty object so the rest of the checks still run.
    const raw = bundle.balance?.damage;
    if (raw && typeof raw === 'object')
    {
        const repaired = {};
        for (const name of VALUE_CONFIGS)
        {
            const config = raw[name];
            if (!config || typeof config !== 'object' || Array.isArray(config))
            {
                continue;
            }
            for (const [key, msg] of Object.entries(CONTAINERS))
            {
                const value = config[key];
                if (
                    value === undefined
                    || (value && typeof value === 'object' && !Array.isArray(value))
                )
                {
                    continue;
                }
                problems.push({ path: `balance.damage.${name}.${key}`, msg });
                repaired[name] = { ...(repaired[name] || config), [key]: {} };
            }
        }
        if (Object.keys(repaired).length)
        {
            bundle = { ...bundle, balance: { ...bundle.balance, damage: { ...raw, ...repaired } } };
        }
    }
    bundle = materializeCardValueBonuses(bundle);
    const knownStatuses = new Set((bundle.statuses || []).map((status) => status.id));
    let metadata;

    for (const configName of VALUE_CONFIGS)
    {
        const configPath = `balance.damage.${configName}`;
        const config = bundle.balance?.damage?.[configName];
        if (!config || typeof config !== 'object' || Array.isArray(config))
        {
            problems.push({ path: configPath, msg: 'must be a formula configuration object' });
            continue;
        }

        for (
            const key of [
                'globalMultiplier',
                'actionCostMultiplier',
                'manaCostMultiplier',
                'staminaCostMultiplier',
                'statusEffectReductionMultiplier',
            ]
        )
        {
            if (!Number.isFinite(config[key]) || config[key] < 0)
            {
                problems.push({
                    path: `${configPath}.${key}`,
                    msg: 'must be finite and non-negative',
                });
            }
        }

        const multipliers = config.statusMultipliers;
        if (!multipliers || typeof multipliers !== 'object' || Array.isArray(multipliers))
        {
            problems.push({
                path: `${configPath}.statusMultipliers`,
                msg: 'must be an object keyed by every status id',
            });
        }
        else
        {
            for (const statusId of knownStatuses)
            {
                if (!Number.isFinite(multipliers[statusId]) || multipliers[statusId] < 0)
                {
                    problems.push({
                        path: `${configPath}.statusMultipliers.${statusId}`,
                        msg: 'must be finite and non-negative',
                    });
                }
            }
            for (const statusId of Object.keys(multipliers))
            {
                if (!knownStatuses.has(statusId))
                {
                    problems.push({
                        path: `${configPath}.statusMultipliers.${statusId}`,
                        msg: `unknown status '${statusId}'`,
                    });
                }
            }
        }

        const eligible = new Set(
            eligibleCards(bundle, configName, metadata ||= cardMetadata(bundle)).map((row) =>
                row.id
            ),
        );

        const bonuses = config.cardBonuses;
        if (!bonuses || typeof bonuses !== 'object' || Array.isArray(bonuses))
        {
            problems.push({
                path: `${configPath}.cardBonuses`,
                msg: 'must be an object keyed by every applicable card id',
            });
            continue;
        }
        for (const cardId of Object.keys(bonuses))
        {
            if (!Number.isFinite(bonuses[cardId]))
            {
                problems.push({
                    path: `${configPath}.cardBonuses.${cardId}`,
                    msg: 'must be finite',
                });
            }
            else if (!eligible.has(cardId))
            {
                problems.push({
                    path: `${configPath}.cardBonuses.${cardId}`,
                    msg: `unknown or inapplicable card '${cardId}'`,
                });
            }
        }
    }
    return problems;
}
