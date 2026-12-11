// Full Character record hydration, editing, undo/redo persistence, create/duplicate/delete, and
// flat-field sync with Studio's generic Character kind store and Code JSON documents.
import rawCharacters from '../../../../../games/ashenspire/packs/core/characters.json' with { type: 'json' };
import { ActiveAttributeIds } from '../../../../../src/model/attributeCatalog.js';
import config from './characterConfig.json' with { type: 'json' };
import { state } from '../../studioState.js';
import { registries, studioRegistries } from '../../studioCore.js';
import { PushHistory } from '../../history.js';
import { SaveDraft, WriteDraftNow } from '../../draft.js';
import { SyncAllViews } from '../../views.js';
import {
    AddRecord,
    BuiltinRecordsOf,
    FindRecord,
    RemoveRecord,
    UpdateRecord,
} from '../kinds/kindRecords.js';
import { SaveCharacterToDisk } from './characterPersistence.js';
import {
    CharacterChangedSinceSave,
    MarkCharacterSaved,
} from './characterSavedShapes.js';
import { GameWriters, RunGameWrite } from '../../projectWriteGuard.js';
import { CreateCustomCharacterRecord } from './characterFactory.js';

export { CreateCustomCharacterRecord };

const lastSyncByCharacter = new Map();

const {
    numbers: ciNums,
    flags: ciFlags,
    kindId: KIND_ID,
    characterKinds,
    modes,
    tagPrefixes,
    attributeKeys,
    slots,
    itemKinds,
    defaults,
    separators,
    strings,
    codeFiles,
} = config;
const rawById = new Map(rawCharacters.map((row) => [row.id, row]));

function cloneJson(value)
{
    return value === undefined
        ? undefined
        : JSON.parse(JSON.stringify(value));
}

function rawRowFor(id)
{
    return rawById.get(id) ?? null;
}

function classDefFor(classId)
{
    return classId && registries.classes?.has?.(classId)
        ? registries.classes.get(classId)
        : null;
}

function normalizedName(raw)
{
    return String(raw ?? strings.empty).replaceAll(separators.underscore, separators.space);
}

function readAttributes(raw, override)
{
    const base = raw?.attributes ?? {};
    const custom = override?.attributes ?? {};
    const activeIds = ActiveAttributeIds(studioRegistries);
    const keys = activeIds.length
        ? activeIds
        : attributeKeys;
    const result = {};
    for (const key of keys)
    {
        const candidate = custom[key] ?? base[key];
        result[key] = Number.isFinite(Number(candidate))
            ? Number(candidate)
            : defaults.level;
    }
    return result;
}

function parseLevelRange(raw, override)
{
    if (override?.levelProfile)
    {
        return {
            min: Number(override.levelProfile.min) || defaults.level,
            max: Number(override.levelProfile.max) || defaults.level,
        };
    }
    if (raw?.levelProfile)
    {
        return {
            min: Number(raw.levelProfile.min) || defaults.level,
            max: Number(raw.levelProfile.max) || defaults.level,
        };
    }
    const baseLevel = Number(override?.level ?? raw?.level) || defaults.level;
    return {
        min: baseLevel,
        max: baseLevel,
    };
}

function gearValue(list, key)
{
    return (list ?? []).find((entry) => entry.key === key)?.id ?? strings.empty;
}

function readLoadout(raw, override, classDef)
{
    if (override?.loadout)
    {
        return cloneJson(override.loadout);
    }
    const gear = raw?.defaultGear ?? [];
    const relics = (raw?.defaultRelics ?? []).map((entry) => entry.id).filter(Boolean);
    const flasks = classDef?.startingFlaskAllocation ?? {};
    const classFeats = (registries.classSkillFeats ?? [])
        .filter((feat) => feat.classId === classDef?.id)
        .map((feat) => feat.id);
    return {
        mainHand: gearValue(gear, slots.mainHand),
        offHand: gearValue(gear, slots.offHand),
        armor: gearValue(gear, slots.armor),
        equipSlot: gearValue(gear, slots.equipSlot),
        relics,
        startingRelic: classDef?.startingRelic ?? strings.empty,
        kitRelic: classDef?.kitRelic ?? strings.empty,
        flasks: {
            hp: Number(flasks.hp) || ciNums.zero,
            mana: Number(flasks.mana) || ciNums.zero,
        },
        abilityCard: classDef?.abilityCard ?? strings.empty,
        signatureCard: raw?.player?.specialCardId
            ?? classDef?.startingSignatureCard
            ?? strings.empty,
        skillFeats: classFeats,
    };
}

function resolvePoolCard(poolId, classId)
{
    const pools = registries.gameProfile?.content?.cardPools ?? {};
    const entry = pools[poolId];
    if (!entry)
    {
        return strings.empty;
    }
    if (typeof entry === typeof strings.empty)
    {
        return entry;
    }
    return entry.byClass?.[classId]
        ?? entry.byTag?.default
        ?? entry.default
        ?? strings.empty;
}

function weaponGrantedCardIds(loadout)
{
    const handIds = [loadout.mainHand, loadout.offHand].filter(Boolean);
    const armaments = registries.equipment?.armaments ?? [];
    const ids = [];
    for (const id of handIds)
    {
        const piece = armaments.find((item) => item.id === id);
        for (const cardId of piece?.grantedCards ?? piece?.grants ?? [])
        {
            if (typeof cardId === typeof strings.empty)
            {
                ids.push(cardId);
            }
        }
    }
    return ids;
}

function appendDeckItem(
    entries,
    item,
    classId,
    specialIds,
)
{
    if (typeof item === typeof strings.empty)
    {
        const existing = entries.find((row) => row.cardId === item);
        if (existing)
        {
            existing.copies += ciNums.one;
            return;
        }
        entries.push({
            cardId: item,
            copies: ciNums.one,
            source: config.deckGroupKeys.class,
        });
        return;
    }
    const cardId = item.card || resolvePoolCard(item.pool, classId);
    if (!cardId)
    {
        return;
    }
    const isSig = specialIds.includes(cardId);
    entries.push({
        cardId,
        copies: Number(item.copies) || ciNums.one,
        source: isSig
            ? config.deckGroupKeys.signature
            : config.deckGroupKeys.class,
    });
}

function hydrateDeckEntries(
    raw,
    override,
    classId,
    loadout,
)
{
    if (override?.deck?.entries)
    {
        return cloneJson(override.deck);
    }
    const entries = [];
    const specialIds = [loadout.signatureCard, loadout.abilityCard].filter(Boolean);
    for (const item of raw?.defaultDeck ?? [])
    {
        appendDeckItem(
            entries,
            item,
            classId,
            specialIds,
        );
    }
    for (const granted of weaponGrantedCardIds(loadout))
    {
        if (!entries.some((row) => row.cardId === granted))
        {
            entries.push({
                cardId: granted,
                copies: ciNums.one,
                source: config.deckGroupKeys.weapon,
            });
        }
    }
    return {
        deckId: strings.empty,
        entries,
    };
}

function hydrateEnemyMoves(raw, override)
{
    if (override?.enemyProfile?.moves)
    {
        return cloneJson(override.enemyProfile.moves);
    }
    const hints = raw?.enemy?.cardHints ?? {};
    return Object.entries(hints).map(([cardId, hint]) => ({
        cardId,
        intent: hint.intent ?? strings.defaultIntent,
        damage: Number(hint.damage) || ciNums.zero,
        block: Number(hint.block) || ciNums.zero,
        effects: hint.effects ?? strings.empty,
        weight: Number(hint.aiWeight ?? hint.weight) || defaults.moveWeight,
        maxConsecutive: Number(hint.maxConsecutive) || defaults.moveMaxConsecutive,
    }));
}

function hydrateEnemyProfile(
    raw,
    override,
    tier,
    size,
)
{
    const baseEnemy = raw?.enemy ?? {};
    const custom = override?.enemyProfile ?? {};
    const arcane = custom.arcaneExposure ?? baseEnemy.arcaneExposure ?? {};
    return {
        tier,
        size,
        poiseMax: Number(custom.poiseMax ?? baseEnemy.poiseMax) || defaults.poiseMax,
        equipmentSp: Number(custom.equipmentSp ?? baseEnemy.equipmentSp) || ciNums.zero,
        equipmentPower: Number(custom.equipmentPower ?? baseEnemy.equipmentPower) || ciNums.zero,
        moves: hydrateEnemyMoves(raw, override),
        weaknesses: cloneJson(custom.weaknesses ?? baseEnemy.weaknesses ?? []),
        arcaneExposure: {
            threshold: Number(arcane.threshold) || defaults.arcaneThreshold,
            mode: arcane.mode ?? strings.empty,
            onBreak: arcane.onBreak ?? strings.empty,
        },
    };
}

function hydratePresentation(raw, override, classDef)
{
    const base = raw?.presentation ?? {};
    const custom = override?.presentation ?? {};
    return {
        art: custom.art ?? override?.art ?? base.art ?? strings.empty,
        portraitDataUrl: custom.portraitDataUrl ?? strings.empty,
        size: custom.size ?? base.size ?? strings.defaultSize,
        tint: custom.tint ?? base.tint ?? classDef?.cardTint ?? strings.empty,
        glyph: custom.glyph ?? classDef?.glyph ?? strings.empty,
        artFaces: custom.artFaces ?? base.artFaces ?? strings.defaultFacing,
        spriteScale: Number(custom.spriteScale ?? defaults.spriteScale),
        footAnchor: Number(custom.footAnchor ?? defaults.footAnchor),
    };
}

function readTags(
    raw,
    override,
    isEnemy,
    classId,
    tier,
)
{
    if (Array.isArray(override?.tags))
    {
        return [...override.tags];
    }
    if (Array.isArray(raw?.tags))
    {
        return [...raw.tags];
    }
    const tags = [isEnemy
        ? tagPrefixes.enemy
        : tagPrefixes.player];
    if (classId)
    {
        tags.push([tagPrefixes.classPrefix, classId].join(strings.empty));
    }
    if (tier)
    {
        tags.push([tagPrefixes.tierPrefix, tier].join(strings.empty));
    }
    return tags;
}

/** Returns the full hydrated Character model combining raw pack JSON, class defaults, and edits. */
export function HydrateCharacter(recordOrId)
{
    const record = typeof recordOrId === typeof strings.empty
        ? FindRecord(KIND_ID, recordOrId)
        : recordOrId;
    if (!record)
    {
        return null;
    }
    const raw = rawRowFor(record.id);
    const isEnemy = Boolean(record.enemy);
    const classId = record.classId ?? strings.empty;
    const classDef = classDefFor(classId);
    const tier = record.tier ?? strings.empty;
    const levelProfile = parseLevelRange(raw, record);
    const level = isEnemy
        ? levelProfile.min
        : (Number(record.level) || levelProfile.min);
    const presentation = hydratePresentation(raw, record, classDef);
    const loadout = readLoadout(raw, record, classDef);
    const deck = hydrateDeckEntries(
        raw,
        record,
        classId,
        loadout,
    );
    const description = record.description
        ?? raw?.player?.description
        ?? classDef?.description
        ?? strings.empty;
    return {
        id: record.id,
        name: record.name || normalizedName(raw?.name) || record.id,
        builtin: Boolean(record.builtin),
        kind: isEnemy
            ? characterKinds.enemy
            : characterKinds.player,
        enemy: isEnemy,
        mode: isEnemy
            ? modes.scripted
            : modes.built,
        classId,
        tier,
        level,
        levelProfile,
        description,
        tags: readTags(
            raw,
            record,
            isEnemy,
            classId,
            tier,
        ),
        attributes: readAttributes(raw, record),
        presentation,
        loadout,
        deck,
        enemyProfile: hydrateEnemyProfile(
            raw,
            record,
            tier,
            presentation.size,
        ),
        sprites: cloneJson(record.sprites ?? {}),
    };
}

function flatSummaryFrom(hydrated)
{
    const gearIds = [
        hydrated.loadout.mainHand,
        hydrated.loadout.offHand,
        hydrated.loadout.armor,
        hydrated.loadout.equipSlot,
    ].filter(Boolean);
    const levelText = hydrated.enemy
        ? [hydrated.levelProfile.min, hydrated.levelProfile.max].join(separators.dash)
        : hydrated.level;
    const totalCards = hydrated.deck.entries.reduce(
        (sum, row) => sum + (Number(row.copies) || ciNums.one),
        ciNums.zero,
    );
    return {
        id: hydrated.id,
        name: hydrated.name,
        enemy: hydrated.enemy,
        mode: hydrated.enemy
            ? modes.scripted
            : modes.built,
        tier: hydrated.enemyProfile.tier ?? hydrated.tier ?? strings.empty,
        classId: hydrated.classId ?? strings.empty,
        art: hydrated.presentation.art ?? strings.empty,
        level: levelText,
        gear: gearIds.join(separators.comma),
        deckEntries: totalCards,
        description: hydrated.description,
        tags: hydrated.tags,
        attributes: hydrated.attributes,
        levelProfile: hydrated.levelProfile,
        presentation: hydrated.presentation,
        loadout: hydrated.loadout,
        deck: hydrated.deck,
        enemyProfile: hydrated.enemyProfile,
        sprites: hydrated.sprites,
    };
}

/** Returns the unmodified built-in Character baseline (or null for custom characters). */
export function StockCharacterSnapshot(id)
{
    const base = BuiltinRecordsOf(KIND_ID).find((row) => row.id === id);
    return base
        ? HydrateCharacter(base)
        : null;
}

/** True when a built-in character has overrides in Studio state or is a custom character. */
/** True when the character has an override in Studio state, saved or not. */
export function HasCharacterOverride(id)
{
    return (state.characterOverrides ?? []).some((entry) => entry.id === id);
}

/** True when the character changed since the draft last held it. */
export function IsCharacterDirty(id)
{
    const overrides = state.characterOverrides ?? [];
    return overrides.some((entry) => entry.id === id && CharacterChangedSinceSave(entry));
}

function syncWeaponGrantedCards(draft)
{
    const granted = weaponGrantedCardIds(draft.loadout);
    const existing = draft.deck?.entries ?? [];
    const kept = existing.filter((row) => row.source !== config.deckGroupKeys.weapon);
    const keptIds = new Set(kept.map((row) => row.cardId));
    const added = [];
    for (const cardId of granted)
    {
        if (!keptIds.has(cardId))
        {
            keptIds.add(cardId);
            added.push({
                cardId,
                copies: ciNums.one,
                source: config.deckGroupKeys.weapon,
            });
        }
    }
    draft.deck = {
        ...(draft.deck ?? { deckId: strings.empty }),
        entries: [...kept, ...added],
    };
    return added.length;
}

function loadoutSignature(hydrated)
{
    return [
        hydrated.classId || strings.empty,
        hydrated.loadout?.mainHand || strings.empty,
        hydrated.loadout?.offHand || strings.empty,
        hydrated.loadout?.armor || strings.empty,
    ].join(strings.keyDelimiter);
}

/** Returns the most recent loadout-driven sync summary for a character, or null. */
export function LastCharacterSyncInfo(id)
{
    return lastSyncByCharacter.get(id) ?? null;
}

/** Applies a structured mutation to a character with undo history, draft save, and view sync. */
export function PatchCharacter(id, mutator)
{
    const current = HydrateCharacter(id);
    if (!current)
    {
        return null;
    }
    const beforeSig = loadoutSignature(current);
    const next = cloneJson(current);
    mutator(next);
    next.enemy = next.kind === characterKinds.enemy;
    next.tier = next.enemyProfile?.tier ?? next.tier ?? strings.empty;
    if (loadoutSignature(next) !== beforeSig)
    {
        const weaponCardCount = syncWeaponGrantedCards(next);
        lastSyncByCharacter.set(id, {
            cards: weaponCardCount,
        });
    }
    const summary = flatSummaryFrom(next);
    PushHistory();
    UpdateRecord(KIND_ID, id, (existing) => ({
        ...existing,
        ...summary,
    }));
    SaveDraft({ autoName: ciFlags.no });
    SyncAllViews();
    return HydrateCharacter(id);
}

/** Reverts a built-in character by clearing its override from Studio state. */
export function RevertCharacter(id)
{
    const isBuiltIn = BuiltinRecordsOf(KIND_ID).some((row) => row.id === id);
    if (!isBuiltIn || !HasCharacterOverride(id))
    {
        return ciFlags.no;
    }
    PushHistory();
    RemoveRecord(KIND_ID, id);
    SaveDraft({ autoName: ciFlags.no });
    SyncAllViews();
    return ciFlags.yes;
}

/** Deletes a custom character record (refuses built-in records). */
export function DeleteCustomCharacter(id)
{
    const isBuiltIn = BuiltinRecordsOf(KIND_ID).some((row) => row.id === id);
    if (isBuiltIn)
    {
        return ciFlags.no;
    }
    PushHistory();
    RemoveRecord(KIND_ID, id);
    SaveDraft({ autoName: ciFlags.no });
    SyncAllViews();
    return ciFlags.yes;
}

/** Duplicates an existing character (built-in or custom) into a new custom character record. */
export function DuplicateCharacterRecord(id, copyName)
{
    const source = HydrateCharacter(id);
    if (!source)
    {
        return null;
    }
    const existingIds = new Set([
        ...BuiltinRecordsOf(KIND_ID).map((row) => row.id),
        ...(state.characterOverrides ?? []).map((row) => row.id),
    ]);
    const copy = CreateCustomCharacterRecord(
        {
            ...source,
            name: copyName,
        },
        existingIds,
    );
    PushHistory();
    AddRecord(KIND_ID, copy);
    SaveDraft({ autoName: ciFlags.no });
    SyncAllViews();
    return copy;
}

/**
 * Creates a brand-new custom character (blank or cloned from a template character id) in one
 * atomic undo step.
 */
export function CreateCharacterFromTemplate({
    name,
    enemy,
    templateId,
} = {})
{
    const template = templateId
        ? HydrateCharacter(templateId)
        : null;
    const existingIds = new Set([
        ...BuiltinRecordsOf(KIND_ID).map((row) => row.id),
        ...(state.characterOverrides ?? []).map((row) => row.id),
    ]);
    const isEnemy = enemy !== undefined
        ? Boolean(enemy)
        : Boolean(template?.enemy);
    const seed = template
        ? {
            ...template,
            name: name || template.name,
            enemy: isEnemy,
        }
        : {
            name,
            enemy: isEnemy,
        };
    const created = CreateCustomCharacterRecord(seed, existingIds);
    PushHistory();
    AddRecord(KIND_ID, created);
    SaveDraft({ autoName: ciFlags.no });
    SyncAllViews();
    return created;
}

/** Checks if a weapon id uses a two-handed grip according to game equipment registries. */
export function IsTwoHandedWeapon(weaponId)
{
    if (!weaponId)
    {
        return ciFlags.no;
    }
    const armaments = registries.equipment?.armaments ?? [];
    const found = armaments.find((item) => item.id === weaponId);
    if (!found)
    {
        return ciFlags.no;
    }
    return found.grip === itemKinds.twoHandGrip
        || found.hands === config.defaults.moveMaxConsecutive
        || Boolean(found.twoHanded);
}

/** Saves the character draft immediately and writes full player/enemy JSON to disk when live. */
export async function SaveCharacterNow(id)
{
    const hydrated = HydrateCharacter(id);
    if (!hydrated)
    {
        return {
            savedToFile: ciFlags.no,
        };
    }
    WriteDraftNow({ autoName: ciFlags.no });
    const override = (state.characterOverrides ?? []).find((entry) => entry.id === id);
    if (override)
    {
        MarkCharacterSaved(override);
    }
    // In a project the edit stays in the snapshot the draft write above just took.
    return RunGameWrite(
        GameWriters.characterSave,
        () => SaveCharacterToDisk(hydrated),
    ) ?? { savedToFile: ciFlags.no };
}
