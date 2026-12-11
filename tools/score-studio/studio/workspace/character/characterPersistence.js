// Full disk serialization for Character saves: player rows write full gear/relics/deck/player
// metadata to characters.json; enemy rows write to games/ashenspire/packs/core/enemies/<id>.json.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { LoadSourceText, SaveSourceText, SourceTextOf } from '../nav/sourceFiles.js';

const {
    codeFiles,
    enemySheetRefs,
    characterKinds,
    attributeKeys,
    attributeShortKeys,
    slots,
    deckGroupKeys,
    defaults,
    separators,
    strings,
} = config;
const { header: hKeys } = textKeys;

function buildDefaultGear(loadout)
{
    const order = [
        slots.mainHand,
        slots.offHand,
        slots.armor,
        slots.equipSlot,
    ];
    return order
        .filter((key) => Boolean(loadout?.[key]))
        .map((key) => ({
            key,
            id: loadout[key],
        }));
}

function loadoutRelicIds(loadout)
{
    return [...new Set([loadout?.startingRelic, ...(loadout?.relics ?? [])])];
}

// A character-built enemy holds the relics its loadout names, from the player relic catalog.
function buildEnemyRelics(loadout)
{
    return buildDefaultRelics({ relics: loadoutRelicIds(loadout) });
}

function buildDefaultRelics(loadout)
{
    return (loadout?.relics ?? [])
        .filter(Boolean)
        .map((id, index) => ({
            key: [enemySheetRefs.relicSlotPrefix, index + 1].join(strings.empty),
            id,
        }));
}

function buildPlayerDeck(deck)
{
    return (deck?.entries ?? [])
        .filter((row) => Boolean(row.cardId) && row.source !== deckGroupKeys.weapon)
        .map((row) => ({
            card: row.cardId,
            copies: Math.max(1, Number(row.copies) || 1),
        }));
}

/** Merges all editable fields of a hydrated Player character into a characters.json row. */
export function SerializePlayerRow(existing, hydrated)
{
    return {
        ...(existing ?? {
            id: hydrated.id,
        }),
        name: hydrated.name,
        tags: [...(hydrated.tags ?? [])],
        attributes: {
            ...(hydrated.attributes ?? {}),
        },
        level: hydrated.level,
        defaultGear: buildDefaultGear(hydrated.loadout),
        defaultRelics: buildDefaultRelics(hydrated.loadout),
        defaultDeck: buildPlayerDeck(hydrated.deck),
        presentation: {
            ...(existing?.presentation ?? {}),
            art: hydrated.presentation.art,
            size: hydrated.presentation.size,
            tint: hydrated.presentation.tint,
            artFaces: hydrated.presentation.artFaces,
        },
        player: {
            ...(existing?.player ?? {}),
            specialCardId: hydrated.loadout.signatureCard || existing?.player?.specialCardId || strings.empty,
            description: hydrated.description,
        },
    };
}

function enemyCardRef(cardId)
{
    return cardId.startsWith(enemySheetRefs.cardPrefix)
        ? cardId
        : [enemySheetRefs.cardPrefix, cardId].join(strings.empty);
}

function buildEnemyAiMap(existingAi, moves)
{
    const nextAi = {};
    for (const move of moves ?? [])
    {
        if (!move.cardId)
        {
            continue;
        }
        const ref = enemyCardRef(move.cardId);
        const prev = existingAi?.[ref] ?? {};
        nextAi[ref] = {
            ...prev,
            aiWeight: Number(move.weight) || 1,
            maxConsecutive: Number(move.maxConsecutive) || 1,
            costSource: prev.costSource || enemySheetRefs.defaultCostSource,
        };
    }
    return nextAi;
}

function buildEnemyDeckRefs(deck)
{
    const refs = [];
    for (const entry of deck?.entries ?? [])
    {
        if (!entry.cardId)
        {
            continue;
        }
        const count = Math.max(1, Number(entry.copies) || 1);
        for (let step = 0; step < count; step += 1)
        {
            refs.push(enemyCardRef(entry.cardId));
        }
    }
    return refs;
}

/** Merges all editable fields of a hydrated Enemy into its enemies/<id>.json sheet. */
export function SerializeEnemySheet(existing, hydrated)
{
    const equipment = buildDefaultGear(hydrated.loadout).map(({ key, id }) => ({
        slot: key,
        ref: [enemySheetRefs.gearPrefix, id].join(strings.empty),
    }));
    const relics = buildEnemyRelics(hydrated.loadout).map(({ key, id }) => ({
        slot: key,
        ref: [enemySheetRefs.relicPrefix, id].join(strings.empty),
        catalog: enemySheetRefs.playerRelicCatalog,
    }));
    const arcane = hydrated.enemyProfile?.arcaneExposure ?? {};
    return {
        ...(existing ?? {
            id: hydrated.id,
        }),
        name: hydrated.name,
        tags: [...(hydrated.tags ?? [])],
        stats: {
            ...(existing?.stats ?? {}),
            attributes: {
                ...(hydrated.attributes ?? {}),
            },
            levelProfile: {
                min: hydrated.levelProfile.min,
                max: hydrated.levelProfile.max,
            },
            poiseMax: hydrated.enemyProfile.poiseMax,
        },
        equipment,
        relics,
        deck: buildEnemyDeckRefs(hydrated.deck),
        ai: buildEnemyAiMap(existing?.ai, hydrated.enemyProfile?.moves),
        behaviour: {
            ...(existing?.behaviour ?? {}),
            arcaneExposure: {
                ...(existing?.behaviour?.arcaneExposure ?? {}),
                threshold: arcane.threshold,
                mode: arcane.mode || existing?.behaviour?.arcaneExposure?.mode || strings.empty,
            },
            weaknesses: [...(hydrated.enemyProfile?.weaknesses ?? [])],
            presentation: {
                ...(existing?.behaviour?.presentation ?? {}),
                art: hydrated.presentation.art,
                size: hydrated.presentation.size,
                tint: hydrated.presentation.tint,
                artFaces: hydrated.presentation.artFaces,
            },
        },
    };
}

function enemySheetPath(id)
{
    return [
        enemySheetRefs.folder,
        [id, enemySheetRefs.extension].join(strings.empty),
    ].join(separators.slash);
}

async function saveToCharactersFile(hydrated)
{
    const loaded = await LoadSourceText(codeFiles.characters);
    const text = loaded
        ? SourceTextOf(codeFiles.characters)
        : null;
    const rows = text
        ? JSON.parse(text)
        : null;
    if (!Array.isArray(rows))
    {
        return {
            savedToFile: false,
        };
    }
    const index = rows.findIndex((row) => row.id === hydrated.id);
    const merged = SerializePlayerRow(rows[index], hydrated);
    if (index >= 0)
    {
        rows[index] = merged;
    }
    else
    {
        rows.push(merged);
    }
    const saved = await SaveSourceText(
        codeFiles.characters,
        JSON.stringify(rows, null, enemySheetRefs.jsonIndent),
    );
    return {
        savedToFile: !saved?.problem,
        path: codeFiles.characters,
    };
}

function hasDefeatedOverride(hydrated)
{
    const def = hydrated?.sprites?.defeated;
    return Boolean(
        def && (
            def.file
            || def.dataUrl
            || def.scale !== undefined
            || def.anchorX !== undefined
            || def.anchorY !== undefined
        ),
    );
}

/** Merges a character's defeated art overrides into a defeatedArt.json record. */
export function SerializeDefeatedArtEntry(existing, hydrated)
{
    const def = hydrated?.sprites?.defeated ?? {};
    const next = {
        ...(existing ?? {}),
        file: def.file || existing?.file || strings.empty,
        scale: Number(def.scale ?? existing?.scale ?? defaults.defeatedScale),
        kind: hydrated?.enemy
            ? characterKinds.enemy
            : characterKinds.player,
    };
    if (Number.isFinite(Number(def.anchorX)))
    {
        next.anchorX = Number(def.anchorX);
    }
    if (Number.isFinite(Number(def.anchorY)))
    {
        next.anchorY = Number(def.anchorY);
    }
    return next;
}

function summarizeLoadout(loadout)
{
    return [
        loadout?.mainHand,
        loadout?.offHand,
        loadout?.armor,
        loadout?.equipSlot,
        ...(loadout?.relics ?? []),
    ].filter(Boolean).join(separators.comma) || strings.zeroText;
}

function summarizeDeck(deck)
{
    return (deck?.entries ?? [])
        .map((row) => [row.cardId, row.copies].join(separators.colon))
        .join(separators.comma) || strings.zeroText;
}

function summarizeAttrs(attrs)
{
    return attributeKeys
        .map((key) => [attributeShortKeys[key], attrs?.[key] ?? 0].join(separators.colon))
        .join(separators.space);
}

function summarizeLevel(ch)
{
    return ch?.enemy
        ? [ch.levelProfile?.min ?? defaults.level, ch.levelProfile?.max ?? defaults.level].join(separators.dash)
        : String(ch?.level ?? defaults.level);
}

/** Computes a structured diff summary between a stock baseline character and the edited draft. */
export function BuildCharacterDiffSummary(stock, hydrated)
{
    const primaryFile = hydrated?.enemy
        ? enemySheetPath(hydrated.id)
        : codeFiles.characters;
    const entries = [];
    const targetFiles = new Set([primaryFile]);
    const pushIf = (key, before, after, file = primaryFile) =>
    {
        if (String(before ?? strings.empty) !== String(after ?? strings.empty))
        {
            entries.push({
                key,
                before: String(before ?? strings.empty),
                after: String(after ?? strings.empty),
                file,
            });
            targetFiles.add(file);
        }
    };
    pushIf(hKeys.diffName, stock?.name, hydrated?.name);
    pushIf(hKeys.diffClass, stock?.classId, hydrated?.classId);
    pushIf(hKeys.diffLevel, summarizeLevel(stock), summarizeLevel(hydrated));
    pushIf(hKeys.diffAttributes, summarizeAttrs(stock?.attributes), summarizeAttrs(hydrated?.attributes));
    pushIf(hKeys.diffLoadout, summarizeLoadout(stock?.loadout), summarizeLoadout(hydrated?.loadout));
    pushIf(hKeys.diffDeck, summarizeDeck(stock?.deck), summarizeDeck(hydrated?.deck));
    if (hydrated?.enemy)
    {
        pushIf(
            hKeys.diffEnemy,
            JSON.stringify(stock?.enemyProfile ?? {}),
            JSON.stringify(hydrated?.enemyProfile ?? {}),
        );
    }
    pushIf(
        hKeys.diffPortrait,
        stock?.presentation?.art,
        hydrated?.presentation?.portraitDataUrl || hydrated?.presentation?.art,
    );
    if (hasDefeatedOverride(hydrated))
    {
        pushIf(
            hKeys.diffDefeated,
            JSON.stringify(stock?.sprites?.defeated ?? {}),
            JSON.stringify(hydrated?.sprites?.defeated ?? {}),
            codeFiles.defeatedArt,
        );
    }
    return {
        entries,
        targetFiles: [...targetFiles],
    };
}

async function saveDefeatedArtIfEdited(hydrated)
{
    if (!hasDefeatedOverride(hydrated))
    {
        return false;
    }
    const loaded = await LoadSourceText(codeFiles.defeatedArt);
    const text = loaded
        ? SourceTextOf(codeFiles.defeatedArt)
        : null;
    const table = text
        ? JSON.parse(text)
        : null;
    if (!table || typeof table !== typeof config)
    {
        return false;
    }
    table[hydrated.id] = SerializeDefeatedArtEntry(table[hydrated.id], hydrated);
    const saved = await SaveSourceText(
        codeFiles.defeatedArt,
        JSON.stringify(table, null, enemySheetRefs.jsonIndent),
    );
    return !saved?.problem;
}

/** Saves an Enemy to enemies/<id>.json (when it exists) or falls back to characters.json. */
export async function SaveCharacterToDisk(hydrated)
{
    if (!hydrated)
    {
        return {
            savedToFile: false,
        };
    }
    try
    {
        let result;
        if (hydrated.enemy)
        {
            const path = enemySheetPath(hydrated.id);
            const loaded = await LoadSourceText(path);
            const sheetText = loaded
                ? SourceTextOf(path)
                : null;
            if (sheetText)
            {
                const existing = JSON.parse(sheetText);
                const merged = SerializeEnemySheet(existing, hydrated);
                const saved = await SaveSourceText(
                    path,
                    JSON.stringify(merged, null, enemySheetRefs.jsonIndent),
                );
                result = {
                    savedToFile: !saved?.problem,
                    path,
                };
            }
        }
        if (!result)
        {
            result = await saveToCharactersFile(hydrated);
        }
        const defeatedSaved = await saveDefeatedArtIfEdited(hydrated);
        return {
            ...result,
            savedToFile: Boolean(result.savedToFile || defeatedSaved),
            defeatedSaved,
        };
    }
    catch
    {
        return {
            savedToFile: false,
        };
    }
}
