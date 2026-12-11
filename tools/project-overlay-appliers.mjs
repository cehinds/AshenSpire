// The overlay's appliers: each takes one payload group and edits the overlay's source copy.
// The registry names the applier of each group; this map is the closed set it may name.
import {
    existsSync,
    mkdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import {
    dirname,
    isAbsolute,
    join,
    posix,
} from 'node:path';
import {
    OverlayError,
    OverlayMessage,
    OverlayMessageKeys,
    OverlayWords,
} from './project-overlay-config.mjs';
import { AssertWritable } from './lib/overlayRoots.mjs';
import { FillMissing, ThreeWayMerge } from './lib/draftMerge.mjs';
import {
    ParseKeyedPath,
} from './score-studio/contentEditor/keyedPath.js';
import {
    ReadKeyedFileText,
    ResolveBalanceAlias,
    WriteKeyedFileText,
} from './lib/gameSettings.mjs';
import {
    IsStudioPackCardId,
    StudioPackCardsPath,
} from './score-studio/studioSaveFiles.js';
import { StudioCardChanges } from './score-studio/packCardChanges.js';
import {
    MergedPackCardsText,
    MergedResourceVariantsText,
    PackCardDataProblem,
    PackResourceVariantsPath,
} from './score-studio-pack-cards.mjs';
import {
    AuthoredPlayers,
    ClassRowOf,
    GearRows,
    PresentationOf,
    StudioPlayerSheet,
} from './lib/studio-player-sheets.mjs';
import { AuthoredEnemies } from './lib/studio-enemy-sheets.mjs';
import { ApplyEnemy } from './project-overlay-enemies.mjs';
import characterWords from './score-studio/studio/workspace/character/characterConfig.json' with { type: 'json' };
import { ExpandGameTokens } from './project-overlay-config.mjs';
import { ApplyCreationFromLoadout } from './project-overlay-creation.mjs';
import { BlankHiddenClassFields } from './project-overlay-hidden.mjs';
import {
    ApplyProjectDeck,
    ClassSpecialOf,
} from './project-overlay-deck.mjs';
import {
    ApplyRemovals,
    RenameRecordId,
} from './project-overlay-removals.mjs';
import {
    ReadOverlayFile,
    SourceFilePath,
    WriteOverlayFile,
} from './project-overlay-files.mjs';

const {
    draftSegments,
    encoding,
    jsonIndent,
    lineEnd,
    pathSeparator,
} = OverlayWords;
const CRLF = /\r\n/g;

function sameText(left, right)
{
    return String(left).replace(CRLF, lineEnd) === String(right).replace(CRLF, lineEnd);
}


function usableDraftPath(path)
{
    if (typeof path !== OverlayWords.types.string)
    {
        return false;
    }
    const climbs = path.split(pathSeparator).includes(draftSegments.parent);
    const hasBackslash = path.includes(draftSegments.backslash);
    return !climbs && !hasBackslash && !isAbsolute(path) && posix.normalize(path) === path;
}

function draftTarget(context, path)
{
    if (!usableDraftPath(path))
    {
        throw OverlayError(OverlayMessageKeys.draftBadPath, { path });
    }
    const aliased = ResolveBalanceAlias(path, context.sourceDir) ?? ParseKeyedPath(path);
    const root = context.config.allowedDraftRoots.find(
        (entry) => aliased.file.startsWith(entry.prefix),
    );
    if (!root)
    {
        throw OverlayError(OverlayMessageKeys.draftNotAllowed, { path });
    }
    const exists = existsSync(SourceFilePath(context, aliased.file));
    if (!exists && !root.allowCreate)
    {
        throw OverlayError(OverlayMessageKeys.draftCannotCreate, { path });
    }
    return {
        file: aliased.file,
        exists,
    };
}

function parsedJson(text)
{
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return undefined;
    }
}

// A draft made against an older game keeps what the game gained since (a new rules block).
function mergedDraftText(text, base, current)
{
    const upToDate = current === null || (base !== undefined && sameText(base, current));
    if (upToDate)
    {
        return text;
    }
    const draft = parsedJson(text);
    const own = parsedJson(current);
    if (draft === undefined || own === undefined)
    {
        return text;
    }
    const baseValue = base === undefined
        ? undefined
        : parsedJson(base);
    const merged = baseValue === undefined
        ? FillMissing(draft, own)
        : ThreeWayMerge(baseValue, draft, own);
    return JSON.stringify(merged, null, jsonIndent);
}

function applyOneDraft(context, path, text)
{
    const target = draftTarget(context, path);
    AssertWritable(context.roots, SourceFilePath(context, target.file));
    const base = context.payload.gameContentBases?.[path];
    const current = ReadKeyedFileText(context.sourceDir, path);
    if (base !== undefined && current !== null && !sameText(base, current))
    {
        context.warnings.push(OverlayMessage(OverlayMessageKeys.draftBaseMoved, { path }));
    }
    const written = mergedDraftText(text, base, current);
    if (!target.exists)
    {
        mkdirSync(dirname(SourceFilePath(context, target.file)), { recursive: true });
    }
    WriteKeyedFileText(context.sourceDir, path, written);
}

function applyFileDrafts(context)
{
    for (const [path, text] of Object.entries(context.payload.gameContent ?? {}))
    {
        applyOneDraft(context, path, text);
    }
}

function cardsInNamespace(context, cards)
{
    const kept = cards.filter((card) => IsStudioPackCardId(card.id));
    for (const card of cards.filter((candidate) => !IsStudioPackCardId(candidate.id)))
    {
        context.warnings.push(OverlayMessage(OverlayMessageKeys.cardNotInFile, { id: card.id }));
    }
    return kept;
}

function applyPackCards(context)
{
    const packText = ReadOverlayFile(context, StudioPackCardsPath);
    const packCards = JSON.parse(packText);
    const byId = new Map(packCards.map((card) => [card.id, card]));
    const cards = cardsInNamespace(context, context.payload.customCards ?? []);
    const data = {
        cards: StudioCardChanges(cards, (id) => byId.get(id) ?? null),
        removedCardIds: context.payload.removedCardIds ?? [],
    };
    const problem = PackCardDataProblem(data);
    if (problem)
    {
        throw OverlayError(OverlayMessageKeys.cardProblem, { message: problem });
    }
    const mergedText = MergedPackCardsText(packText, data);
    WriteOverlayFile(context, StudioPackCardsPath, mergedText);
    const variantsText = ReadOverlayFile(context, PackResourceVariantsPath);
    const mergedCards = JSON.parse(mergedText);
    WriteOverlayFile(
        context,
        PackResourceVariantsPath,
        MergedResourceVariantsText(variantsText, mergedCards, data),
    );
}

function applyReplaceKeys(context, group)
{
    const documents = new Map();
    for (const target of group.targets)
    {
        const value = context.payload[target.field];
        if (!Array.isArray(value))
        {
            continue;
        }
        const text = documents.get(target.file) ?? ReadOverlayFile(context, target.file);
        if (text === null)
        {
            throw OverlayError(OverlayMessageKeys.keyFileMissing, {
                key: target.key,
                path: target.file,
            });
        }
        const document = JSON.parse(text);
        document[target.key] = value;
        documents.set(target.file, JSON.stringify(document, null, jsonIndent) + lineEnd);
    }
    for (const [file, text] of documents)
    {
        WriteOverlayFile(context, file, text);
    }
}

function readRows(context, file)
{
    const text = ReadOverlayFile(context, file);
    return text === null
        ? []
        : JSON.parse(text);
}

// The game's class id is its character's id, so the class row and every place that names the
// class follow the character.
function adoptClassId(context, classRow, record)
{
    // The class the project's cards and decks name is its Studio class id, and becomes the
    // character's id like the cloned class row's does.
    const renamed = [classRow.id, record.classId]
        .filter((from) => from && from !== record.id);
    for (const from of new Set(renamed))
    {
        RenameRecordId(context, context.config.characterSheets.classKind, {
            from,
            to: record.id,
        });
    }
}

function writeSheet(context, record, classRow, parts)
{
    const words = context.config.characterSheets;
    const gameId = context.config.gameId;
    const { tagPrefixes } = characterWords;
    const gearFile = ExpandGameTokens(words.gearFile, gameId);
    const sheet = StudioPlayerSheet(record, classRow, {
        words,
        special: parts.special,
        deck: parts.deck,
        gearIds: new Set(readRows(context, gearFile).map((piece) => piece.id)),
        classTag: tagPrefixes.classPrefix + record.id,
        order: words.order,
    });
    const file = ExpandGameTokens(words.sheetFile, gameId).replace(words.idToken, record.id);
    WriteOverlayFile(context, file, JSON.stringify(sheet, null, jsonIndent) + lineEnd);
}

function applyCharacterSheets(context)
{
    const words = context.config.characterSheets;
    const gameId = context.config.gameId;
    const classesFile = ExpandGameTokens(words.classesFile, gameId);
    const players = AuthoredPlayers(
        context.payload.characterOverrides,
        characterWords.tagPrefixes.player,
    );
    for (const record of players)
    {
        const classRows = readRows(context, classesFile);
        const classRow = ClassRowOf(record, classRows, context.payload.customClasses);
        if (!classRow)
        {
            throw OverlayError(OverlayMessageKeys.characterNoClass, { id: record.id });
        }
        adoptClassId(context, classRow, record);
        ApplyCreationFromLoadout(context, record);
        const special = ClassSpecialOf(context, record, classRow);
        const deck = ApplyProjectDeck(context, record, special);
        const blanked = BlankHiddenClassFields(context, record);
        writeSheet(context, record, blanked ?? classRow, {
            special,
            deck,
        });
    }
    applyEnemies(context, classesFile);
}

function applyEnemies(context, classesFile)
{
    const words = context.config.characterSheets;
    const gearFile = ExpandGameTokens(words.gearFile, context.config.gameId);
    const gearIds = new Set(readRows(context, gearFile).map((piece) => piece.id));
    for (const record of AuthoredEnemies(context.payload.characterOverrides))
    {
        const classRows = readRows(context, classesFile);
        const classRow = ClassRowOf(record, classRows, context.payload.customClasses);
        ApplyEnemy(context, record, classRow, words, {
            gear: GearRows(record.loadout, words, gearIds),
            special: ClassSpecialOf(context, record, classRow),
            presentation: PresentationOf(record, words),
            enemyTag: characterWords.tagPrefixes.enemy,
        });
    }
}

/** The closed set of appliers a registry payload row may name. */
export const OverlayAppliers = Object.freeze({
    fileDrafts: applyFileDrafts,
    packCards: applyPackCards,
    replaceKeys: applyReplaceKeys,
    removals: ApplyRemovals,
    characterSheets: applyCharacterSheets,
});
