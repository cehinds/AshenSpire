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
import { ApplyRemovals } from './project-overlay-removals.mjs';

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

function sourcePath(context, repoPath)
{
    return join(context.sourceDir, ...repoPath.split(pathSeparator));
}

/**
 * Writes a whole file into the overlay copy; a path outside the overlay folders throws.
 * @param {object} context The assembly context.
 * @param {string} repoPath The repo-relative path.
 * @param {string} text The file's text.
 * @returns {void}
 */
export function WriteOverlayFile(
    context,
    repoPath,
    text,
)
{
    const target = AssertWritable(context.roots, sourcePath(context, repoPath));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text, encoding);
}

function readOverlayFile(context, repoPath)
{
    const target = sourcePath(context, repoPath);
    return existsSync(target)
        ? readFileSync(target, encoding)
        : null;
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
    const exists = existsSync(sourcePath(context, aliased.file));
    if (!exists && !root.allowCreate)
    {
        throw OverlayError(OverlayMessageKeys.draftCannotCreate, { path });
    }
    return {
        file: aliased.file,
        exists,
    };
}

function applyOneDraft(context, path, text)
{
    const target = draftTarget(context, path);
    AssertWritable(context.roots, sourcePath(context, target.file));
    const base = context.payload.gameContentBases?.[path];
    const current = ReadKeyedFileText(context.sourceDir, path);
    if (base !== undefined && current !== null && !sameText(base, current))
    {
        context.warnings.push(OverlayMessage(OverlayMessageKeys.draftBaseMoved, { path }));
    }
    if (!target.exists)
    {
        mkdirSync(dirname(sourcePath(context, target.file)), { recursive: true });
    }
    WriteKeyedFileText(context.sourceDir, path, text);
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
    const packText = readOverlayFile(context, StudioPackCardsPath);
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
    const variantsText = readOverlayFile(context, PackResourceVariantsPath);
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
        const text = documents.get(target.file) ?? readOverlayFile(context, target.file);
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

/** The closed set of appliers a registry payload row may name. */
export const OverlayAppliers = Object.freeze({
    fileDrafts: applyFileDrafts,
    packCards: applyPackCards,
    replaceKeys: applyReplaceKeys,
    removals: ApplyRemovals,
});
