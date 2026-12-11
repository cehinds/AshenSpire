// An enemy character the project authored becomes an enemy sheet, a row in its seat's encounter
// file and the tagging rows both need. The deck is the class deck; the relics are the ones an
// enemy sheet may carry.
import {
    ExpandGameTokens,
    OverlayError,
    OverlayMessageKeys,
    OverlayWords,
} from './project-overlay-config.mjs';
import {
    AppendCsvRows,
    CsvDocumentText,
    ParseCsvDocument,
} from './project-overlay-csv.mjs';
import {
    ReadOverlayFile,
    WriteOverlayFile,
} from './project-overlay-files.mjs';
import { AssignedDeckOf } from './project-overlay-deck.mjs';
import { ActEnemyRow } from './lib/enemy-act-row.mjs';
import {
    IsFeatureOn,
    NormalizeRegistry,
} from '../engine/core/features/featureState.js';
import { gameFeatures } from '../src/content/generated/gameFeatures.js';
import {
    ClassCardAttributeBonus,
    EnemyClassCardRow,
} from '../engine/kernel/classCardBonus.js';
import {
    EnemyTier,
    StudioEnemySheet,
} from './lib/studio-enemy-sheets.mjs';

const {
    jsonIndent,
    lineEnd,
} = OverlayWords;

function readRows(context, file)
{
    const text = ReadOverlayFile(context, file);
    return text === null
        ? []
        : JSON.parse(text);
}

// The deck assigned to the enemy in Studio, else the class's own opening list.
function classDeck(context, record, classRow, sheets, special)
{
    const { words } = sheets;
    const own = AssignedDeckOf(context.payload, record, sheets.projectDeck);
    if (own)
    {
        const copies = own[sheets.copiesField] ?? {};

        return own[words.customDeckCardsKey]
            .filter((card) => card !== special)
            .flatMap((card) => Array(copies[card] ?? 1).fill({ [words.cardKey]: card }));
    }
    const file = ExpandGameTokens(sheets.starterDeckFile, context.config.gameId);
    const decks = readRows(context, file)[words.deckKey] ?? {};
    return decks[classRow.id] ?? [];
}

// The project's own game file says whether the stock default weakness applies to its enemies.
function actWords(context, act)
{
    const gameFile = ExpandGameTokens(act.gameFile, context.config.gameId);
    const text = ReadOverlayFile(context, gameFile);
    if (text === null)
    {
        return act;
    }
    const registry = NormalizeRegistry(gameFeatures);
    const kept = IsFeatureOn(registry, JSON.parse(text), act.defaultWeaknessFeature);
    return kept
        ? act
        : {
            ...act,
            defaultWeaknesses: [],
        };
}

function addActRow(context, record, deck, sheets, special)
{
    const classCardKey = sheets.classCard.enemyKey;
    const words = sheets.enemy;
    const { act } = words;
    const gameId = context.config.gameId;
    const cardRows = readRows(context, ExpandGameTokens(act.cardsFile, gameId));
    const cards = deck
        .map((cardId) => cardRows.find((row) => row.id === cardId))
        .filter(Boolean);
    const rules = readRows(context, ExpandGameTokens(act.rulesFile, gameId));
    const art = record.presentation?.art || words.defaultArt;
    const file = ExpandGameTokens(act.file, gameId);
    const kept = readRows(context, file).filter((row) => row.id !== record.id);
    const row = ActEnemyRow(
        record,
        cards,
        rules,
        actWords(context, act),
        art,
        ClassCardAttributeBonus(
            EnemyClassCardRow({ [classCardKey]: special }),
            (cardId) => cardRows.find((card) => card.id === cardId),
        ),
    );
    WriteOverlayFile(context, file, JSON.stringify([...kept, row], null, jsonIndent) + lineEnd);
    return row;
}

function addEncounter(context, record, words)
{
    const { encounter } = words;
    const tier = EnemyTier(record, words);
    const placement = encounter.byTier[tier];
    const file = ExpandGameTokens(placement.file, context.config.gameId);
    const rows = readRows(context, file);
    const id = record.id + encounter.idSuffix;
    const row = {
        id,
        enemies: [record.id],
        weight: encounter.weight,
        pool: words.tierPools[tier],
        seat: placement.seat,
        floorBand: encounter.floorBand,
        targetBand: encounter.targetBand,
    };
    const kept = rows.filter((candidate) => candidate.id !== id);
    WriteOverlayFile(context, file, JSON.stringify([...kept, row], null, jsonIndent) + lineEnd);
    return id;
}

function addTagging(context, record, encounterId, words, actRow)
{
    const { tagging } = words;
    const file = ExpandGameTokens(tagging.file, context.config.gameId);
    const document = ParseCsvDocument(ReadOverlayFile(context, file));
    const columns = tagging.columns;
    const rowOf = (spec, objectId) => (
        {
            [columns.family]: spec.family,
            [columns.scope]: OverlayWords.csvWords.empty,
            [columns.objectId]: objectId,
            [columns.tagId]: spec.tag,
        }
    );
    const moveRows = Object.keys(actRow.moves).map((moveId) => (
        {
            ...rowOf(tagging.enemyMove, moveId),
            [columns.scope]: record.id,
        }
    ));
    AppendCsvRows(document, [
        rowOf(tagging.enemy, record.id),
        rowOf(tagging.encounter, encounterId),
        ...moveRows,
    ]);
    WriteOverlayFile(context, file, CsvDocumentText(document));
}

/**
 * Writes one authored enemy's sheet, its encounter and its tagging rows.
 * @param {object} context The assembly context.
 * @param {object} record The enemy character record.
 * @param {object} classRow The class row it plays (its deck is the enemy's deck).
 * @param {object} sheets The registry's characterSheets block, with the enemy block in `enemy`.
 * @param {object} parts gear (resolved slot rows), presentation and enemyTag.
 * @returns {void}
 */
export function ApplyEnemy(context, record, classRow, sheets, parts)
{
    const words = sheets.enemy;
    if (!classRow)
    {
        throw OverlayError(OverlayMessageKeys.enemyNoClass, { id: record.id });
    }
    const deck = classDeck(context, record, classRow, {
        words,
        starterDeckFile: sheets.starterDeckFile,
        copiesField: sheets.projectDeck.copiesField,
        projectDeck: sheets.projectDeck,
    }, parts.special).map((entry) => entry[words.cardKey]);
    const sheet = StudioEnemySheet(record, {
        words,
        gear: parts.gear,
        enemyTag: parts.enemyTag,
        attributePointsKey: sheets.attributePointsKey,
        classCardKey: sheets.classCard.enemyKey,
        special: parts.special,
        order: sheets.order,
        deck,
    });
    const file = ExpandGameTokens(sheets.sheetFile, context.config.gameId)
        .replace(sheets.idToken, record.id);
    WriteOverlayFile(context, file, JSON.stringify(sheet, null, jsonIndent) + lineEnd);
    const actRow = addActRow(context, record, deck, sheets, parts.special);
    addTagging(context, record, addEncounter(context, record, words), words, actRow);
}
