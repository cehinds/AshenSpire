// tools/score-studio-save.mjs — local repo read/write helpers for Score Studio's files.
//
// Used by tools/serve.mjs on localhost only. Every path is checked to stay inside the repo root.

import {
    readFileSync,
    writeFileSync,
    existsSync,
    mkdirSync,
    readdirSync,
    rmSync,
    lstatSync,
    realpathSync,
} from 'node:fs';
import { resolve, relative, dirname, sep, isAbsolute } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ValidateScoringConfig } from '../src/model/activeScoring.js';
import {
    ValidateSubclassCatalog,
    SerializeSubclassCatalog,
} from '../src/model/subclassCatalogExport.js';
import { tryAcquire, lockEnv, busyMessage } from './lib/build-lock.mjs';
import { expansionStatuses } from '../src/content/combatStatusRules.js';
import { createHash } from 'node:crypto';
import { writeFileAtomic } from './lib/write-atomic.mjs';
import {
    StudioSaveFiles,
    StudioSaveFileNames,
    StudioSaveFormatVersion,
    StudioSaveData,
    StudioSaveDiskDocument,
    StudioSaveWireDocument,
    StudioSaveHeaderKeys,
    StableJson,
} from './score-studio/studioSaveFiles.js';
import {
    MergedPackCardsText,
    MergedResourceVariantsText,
    PackCardDataProblem,
    PackCardsSaveText,
    PackResourceVariantsPath,
    PackResourceVariantsWriteName,
    RebuildFromPackCards,
    RunPackCardsBuildStep,
} from './score-studio-pack-cards.mjs';
import { FillTemplate } from '../src/model/textTemplate.js';
import { ResolveContentEntries } from './lib/content-templates.mjs';

export const DEFAULT_SCORING_PATH = 'games/ashenspire/content/scoring.json';
export const DEFAULT_ART_LAYERS_PATH = 'games/ashenspire/content/cardArtLayers.json';
export const DEFAULT_ITEM_ART_LAYERS_PATH = 'games/ashenspire/content/itemArtLayers.json';
export const DEFAULT_CUSTOM_DECKS_PATH = 'games/ashenspire/content/studioDecks.json';

const subclassExportLabel = 'Subclass export';
const parentSegment = '..';
const missingFileCode = 'ENOENT';
const studioSaveLabel = 'Studio save';
const studioSaveRequestKeys = Object.freeze([
    'revision',
    'files',
]);
const absentFileMark = '<absent>';
const lineEnd = '\n';
const jsonIndent = 2;
const hashAlgorithm = 'sha256';
const hashEncoding = 'hex';
const textEncoding = 'utf8';
const httpBadRequest = 400;
const httpConflict = 409;
const weightsObjectKeys = Object.freeze([
    'assignments',
    'defaults',
]);
const studioSaveDataChecks = Object.freeze({
    [StudioSaveFileNames.Cards]: checkCardsData,
    [StudioSaveFileNames.ArtLayers]: checkArtLayersData,
    [StudioSaveFileNames.Templates]: checkTemplatesData,
    [StudioSaveFileNames.Decks]: checkDecksData,
    [StudioSaveFileNames.Weights]: checkWeightsData,
    [StudioSaveFileNames.Loadouts]: checkLoadoutsData,
});

export const StudioSaveStaleMessage = 'The Studio save files changed since this Studio loaded them'
    + ' (another tab, or a git pull). Reload to see them; your draft is kept.';

function resolveRepoPath(rootDir, relPath, fallback)
{
    const chosen = typeof relPath === 'string' && relPath.trim() ? relPath.trim() : fallback;
    const cleaned = chosen.replace(/\\/g, '/').replace(/^\/+/, '');
    const rootResolved = resolve(rootDir);
    const target = resolve(rootResolved, cleaned);
    const rel = relative(rootResolved, target);
    if (
        isAbsolute(rel) || rel === '' || rel === '..' || rel.startsWith(`..${sep}`)
        || target === rootResolved
    )
    {
        throw new Error(`Path "${chosen}" escapes the repository root.`);
    }
    if (!target.endsWith('.json'))
    {
        throw new Error(`Path "${chosen}" must be a .json file.`);
    }
    return { target, rel: rel.split(sep).join('/') };
}

const UPLOAD_DIR = 'assets/studio-uploads';
const UPLOAD_MIME_EXT = Object.freeze({
    'image/png': 'png',
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
    'image/gif': 'gif',
});
const DATA_URL_RE = /^data:(image\/(?:png|webp|jpeg|gif));base64,([A-Za-z0-9+/=\s]+)$/;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function safeSlug(raw, fallback)
{
    const cleaned = String(raw || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    return cleaned.slice(0, 48) || fallback;
}

export function saveStudioUploadedArt(rootDir, { characterId, slot, fileName, dataUrl } = {})
{
    const match = DATA_URL_RE.exec(String(dataUrl || ''));
    if (!match)
    {
        throw new Error('Uploaded art must be a base64 PNG, WebP, JPEG, or GIF data URL.');
    }
    const ext = UPLOAD_MIME_EXT[match[1]];
    const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES)
    {
        throw new Error('Uploaded art image is empty or exceeds the 4 MB limit.');
    }
    const charSlug = safeSlug(characterId, 'character');
    const slotSlug = safeSlug(slot, 'art');
    const baseSlug = safeSlug(String(fileName || '').replace(/\.[^.]+$/, ''), 'sprite');
    const rel = `${UPLOAD_DIR}/${charSlug}/${slotSlug}_${baseSlug}.${ext}`;
    const rootResolved = resolve(rootDir);
    const target = resolve(rootResolved, rel);
    const check = relative(rootResolved, target);
    if (isAbsolute(check) || check.startsWith(`..${sep}`) || check === '..')
    {
        throw new Error('Uploaded art path escapes the repository root.');
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    return {
        path: rel,
        bytes: bytes.length,
    };
}

export function readStudioConfig(
    rootDir,
    { scoringPath, artLayersPath, itemArtLayersPath, customDecksPath } = {},
)
{
    const sc = resolveRepoPath(rootDir, scoringPath, DEFAULT_SCORING_PATH);
    const al = resolveRepoPath(rootDir, artLayersPath, DEFAULT_ART_LAYERS_PATH);
    const il = resolveRepoPath(rootDir, itemArtLayersPath, DEFAULT_ITEM_ART_LAYERS_PATH);
    const cd = resolveRepoPath(rootDir, customDecksPath, DEFAULT_CUSTOM_DECKS_PATH);
    const scoringExists = existsSync(sc.target);
    const artLayersExists = existsSync(al.target);
    const itemArtLayersExists = existsSync(il.target);
    const customDecksExists = existsSync(cd.target);
    return {
        scoringPath: sc.rel,
        defaultScoringPath: DEFAULT_SCORING_PATH,
        scoringExists,
        scoring: scoringExists ? JSON.parse(readFileSync(sc.target, 'utf8')) : null,
        artLayersPath: al.rel,
        defaultArtLayersPath: DEFAULT_ART_LAYERS_PATH,
        artLayersExists,
        artLayers: artLayersExists ? JSON.parse(readFileSync(al.target, 'utf8')) : null,
        itemArtLayersPath: il.rel,
        defaultItemArtLayersPath: DEFAULT_ITEM_ART_LAYERS_PATH,
        itemArtLayersExists,
        itemArtLayers: itemArtLayersExists ? JSON.parse(readFileSync(il.target, 'utf8')) : null,
        customDecksPath: cd.rel,
        defaultCustomDecksPath: DEFAULT_CUSTOM_DECKS_PATH,
        customDecksExists,
        customDecks: customDecksExists ? JSON.parse(readFileSync(cd.target, 'utf8')) : null,
    };
}

export function saveStudioScoring(rootDir, { path: relPath, scoring, rebuild = true } = {})
{
    const errors = ValidateScoringConfig(scoring);
    if (errors.length)
    {
        throw new Error(`Invalid scoring configuration: ${errors.join(' ')}`);
    }
    const { target, rel } = resolveRepoPath(rootDir, relPath, DEFAULT_SCORING_PATH);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(scoring, null, 2) + '\n', 'utf8');

    const rebuilt = [];
    if (rebuild && rel === DEFAULT_SCORING_PATH)
    {
        for (
            const script of [
                'tools/content-build.mjs',
                'tools/combat-power-report.mjs',
                'tools/level-lists.mjs',
            ]
        )
        {
            const r = spawnSync(process.execPath, [resolve(rootDir, script)], {
                cwd: rootDir,
                encoding: 'utf8',
            });
            if (r.status !== 0)
            {
                throw new Error(
                    `Saved ${rel}, but ${script} failed: ${
                        (r.stderr || r.stdout || '').trim().slice(0, 400)
                    }`,
                );
            }
            rebuilt.push(script);
        }
    }
    return { path: rel, rebuilt };
}

export function saveStudioArtLayers(rootDir, { path: relPath, artLayers } = {})
{
    if (!artLayers || typeof artLayers !== 'object' || !Array.isArray(artLayers.layers))
    {
        throw new Error('Art layers config must be an object with a "layers" array.');
    }
    const { target, rel } = resolveRepoPath(rootDir, relPath, DEFAULT_ART_LAYERS_PATH);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(artLayers, null, 2) + '\n', 'utf8');
    return { path: rel, layerCount: artLayers.layers.length };
}

export function saveStudioItemArtLayers(
    rootDir,
    { path: relPath, itemArtLayers, rebuild = true } = {},
)
{
    if (!itemArtLayers || typeof itemArtLayers !== 'object' || !Array.isArray(itemArtLayers.layers))
    {
        throw new Error('Item art layers config must be an object with a "layers" array.');
    }
    const { target, rel } = resolveRepoPath(rootDir, relPath, DEFAULT_ITEM_ART_LAYERS_PATH);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(itemArtLayers, null, 2) + '\n', 'utf8');
    const rebuilt = [];
    if (rebuild && rel === DEFAULT_ITEM_ART_LAYERS_PATH)
    {
        const r = spawnSync(process.execPath, [resolve(rootDir, 'tools/content-build.mjs')], {
            cwd: rootDir,
            encoding: 'utf8',
        });
        if (r.status !== 0)
        {
            throw new Error(
                `Saved ${rel}, but tools/content-build.mjs failed: ${
                    (r.stderr || r.stdout || '').trim().slice(0, 400)
                }`,
            );
        }
        rebuilt.push('tools/content-build.mjs');
    }
    return { path: rel, layerCount: itemArtLayers.layers.length, rebuilt };
}

export function saveStudioDecks(rootDir, { path: relPath, bundle } = {})
{
    if (!bundle || typeof bundle !== 'object')
    {
        throw new Error('Studio deck/list bundle must be a JSON object.');
    }
    const { target, rel } = resolveRepoPath(rootDir, relPath, DEFAULT_CUSTOM_DECKS_PATH);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(bundle, null, 2) + '\n', 'utf8');
    return {
        path: rel,
        cardCount: Array.isArray(bundle.cards) ? bundle.cards.length : 0,
        itemCount: Array.isArray(bundle.items) ? bundle.items.length : 0,
        deckCount: Array.isArray(bundle.customDecks) ? bundle.customDecks.length : 0,
        classCount: Array.isArray(bundle.customClasses) ? bundle.customClasses.length : 0,
    };
}

export const SUBCLASS_CATALOG_PATH = 'games/ashenspire/content/subclassCatalog.json';
const SUBCLASS_CLASSES = ['reaver', 'rogue', 'starseer', 'herald'];
const SUBCLASS_BUILD_STEPS = [
    'tools/content-build.mjs',
    'tools/game-config.mjs',
    'tools/combat-power-report.mjs',
    'tools/level-lists.mjs',
];

// Read the tag tree's CSV without interpreting commas inside quoted labels.
function csvRows(text)
{
    const lines = text.split(/\r?\n/).filter(line =>
        line.trim() && !line.trimStart().startsWith('#')
    );
    const cells = line =>
    {
        const out = [];
        let value = '', quoted = false;
        for (let i = 0; i < line.length; i++)
        {
            const ch = line[i];
            if (ch === '"' && line[i + 1] === '"' && quoted)
            {
                value += '"';
                i++;
            }
            else if (ch === '"')
            {
                quoted = !quoted;
            }
            else if (ch === ',' && !quoted)
            {
                out.push(value);
                value = '';
            }
            else
            {
                value += ch;
            }
        }
        out.push(value);
        return out;
    };
    const header = cells(lines.shift() || '');
    return lines.map(line => Object.fromEntries(cells(line).map((value, i) => [header[i], value])));
}

/** Add a validated catalog to both content pipelines; a failed builder rolls every write back. */
export function saveStudioSubclassCatalog(rootDir, { catalog, rebuild = true } = {})
{
    const release = tryAcquire(rootDir, 'Subclass catalog export');
    if (typeof release !== 'function')
    {
        throw new Error(busyMessage(release.heldBy));
    }
    try
    {
        return saveSubclassCatalogLocked(rootDir, {
            catalog,
            rebuild,
            env: { ...process.env, ...lockEnv(release) },
        });
    }
    finally
    {
        release();
    }
}

function isInsideDirectory(baseDirectory, targetPath)
{
    const relativePath = relative(baseDirectory, targetPath);
    const isParent = relativePath === parentSegment;
    const startsAbove = relativePath.startsWith(`${parentSegment}${sep}`);
    return !isAbsolute(relativePath) && !isParent && !startsAbove;
}

// lstat must run before any existence check: existsSync follows a link,
// so a dangling link looks absent even though a later write follows it.
function linkStatOrNull(part)
{
    try
    {
        return lstatSync(part);
    }
    catch (error)
    {
        if (error.code === missingFileCode)
        {
            return null;
        }
        throw error;
    }
}

function requireSafePart(part, guard)
{
    const stat = linkStatOrNull(part);
    if (!stat)
    {
        return;
    }
    if (stat.isSymbolicLink())
    {
        throw new Error(`${guard.label} refuses symbolic-link path: ${guard.relativePath}`);
    }
    if (!isInsideDirectory(guard.realRoot, realpathSync(part)))
    {
        throw new Error(
            `${guard.label} path resolves outside the repository: ${guard.relativePath}`,
        );
    }
}

// A resolver for repository-relative paths that refuses an escape, a symbolic link on the path,
// or a part whose real path lies outside the repository. `label` starts every refusal.
export function guardedRepoPath(rootDir, label)
{
    const root = resolve(rootDir);
    const realRoot = realpathSync(root);
    return (relativePath) =>
    {
        const target = resolve(root, relativePath);
        if (!isInsideDirectory(root, target))
        {
            throw new Error(`${label} path escapes the repository: ${relativePath}`);
        }
        const guard = {
            realRoot,
            label,
            relativePath,
        };
        for (let part = target; part !== root; part = dirname(part))
        {
            requireSafePart(part, guard);
        }
        return target;
    };
}

function saveSubclassCatalogLocked(rootDir, { catalog, rebuild, env })
{
    const root = resolve(rootDir);
    const pathOf = guardedRepoPath(rootDir, subclassExportLabel);
    const read = rel => readFileSync(pathOf(rel), 'utf8');
    const json = rel => JSON.parse(read(rel));
    const initialErrors = ValidateSubclassCatalog(catalog);
    if (initialErrors.length)
    {
        throw new Error(`Invalid subclass catalog: ${initialErrors.slice(0, 12).join('; ')}`);
    }
    const nodes = csvRows(read('games/ashenspire/content/nodes.csv'));
    const nodeById = new Map(nodes.map(node => [node.id, node]));
    const familyNodes = csvRows(read('games/ashenspire/content/familyNodes.csv'));
    const allowedTags = family =>
    {
        const roots = new Set(
            familyNodes.filter(row => row.family === family).map(row => row.nodeId),
        );
        return new Set(
            nodes.filter(node =>
            {
                const seen = new Set();
                for (let id = node.id; id && !seen.has(id); id = nodeById.get(id)?.parentId)
                {
                    if (roots.has(id))
                    {
                        return true;
                    }
                    seen.add(id);
                }
                return false;
            }).map(node => node.id),
        );
    };
    const sourcePaths = readdirSync(pathOf('games/ashenspire/content/cards')).filter(name =>
        name.endsWith('.json')
    ).map(name => `games/ashenspire/content/cards/${name}`);
    const sourceCards = new Map(sourcePaths.map(path => [path, json(path)]));
    const corePath = 'games/ashenspire/packs/core/cards.json';
    const coreCards = json(corePath);
    const classesPath = 'games/ashenspire/content/classes.json', classes = json(classesPath);
    // Checks see the cards as the game does; the write below keeps the authored rows.
    const resolvedCore = ResolveContentEntries(corePath, coreCards, root);
    const allCards = [...sourceCards.values()].flat().concat(resolvedCore);
    const registries = {
        cards: new Set([...allCards, ...catalog.cards].map(card => card.id)),
        classes: new Set(classes.map(row => row.id)),
        scripts: new Set(),
        ...Object.fromEntries(
            ['statuses', 'stances', 'keywords'].map(
                kind => [kind, new Set(json(`games/ashenspire/content/${kind}.json`).map(row => row.id))],
            ),
        ),
    };
    // These statuses are joined by src/content/statuses.js, rather than authored in statuses.json.
    for (const status of expansionStatuses)
    {
        registries.statuses.add(status.id);
    }
    const baseStatusesPath = 'games/ashenspire/packs/base-cards/statuses.json';
    if (existsSync(pathOf(baseStatusesPath)))
    {
        for (const status of json(baseStatusesPath).statuses || [])
        {
            registries.statuses.add(status.id);
        }
    }
    const errors = ValidateSubclassCatalog(catalog, {
        registries,
        cardTags: allowedTags('card'),
        effectTags: allowedTags('effect'),
        nodeIds: new Set(nodeById.keys()),
        strictReferences: true,
    });
    if (errors.length)
    {
        throw new Error(`Invalid subclass catalog: ${errors.slice(0, 12).join('; ')}`);
    }
    const previous = existsSync(pathOf(SUBCLASS_CATALOG_PATH))
        ? json(SUBCLASS_CATALOG_PATH)
        : { cards: [], lists: [] };
    if (previous.cards.length && ValidateSubclassCatalog(previous).length)
    {
        throw new Error(
            'Existing subclass ownership catalog is invalid; refusing to overwrite content.',
        );
    }
    const owned = new Map(previous.cards.map(card => [card.id, card]));
    const incoming = new Map(catalog.cards.map(card => [card.id, card]));
    for (const card of catalog.cards)
    {
        if (allCards.some(row => row.id === card.id) && !owned.has(card.id))
        {
            throw new Error(`Card '${card.id}' collides with authored content; no files changed.`);
        }
        if (owned.has(card.id) && owned.get(card.id).class !== card.class)
        {
            throw new Error(`Card '${card.id}' cannot change its owning class.`);
        }
    }
    const merged = {
        ...catalog,
        cards: [...previous.cards.filter(card => !incoming.has(card.id)), ...catalog.cards],
        lists: [
            ...previous.lists.filter(list => !catalog.lists.some(row => row.id === list.id)),
            ...catalog.lists.map(list => ({
                ...list,
                cardIds: [
                    ...new Set([
                        ...(previous.lists.find(old => old.id === list.id)?.cardIds || []),
                        ...list.cardIds,
                    ]),
                ],
            })),
        ],
    };
    if (Array.isArray(previous.metadata) || Array.isArray(catalog.metadata))
    {
        merged.metadata = [
            ...(previous.metadata || []).filter(row => !incoming.has(row.cardId)),
            ...(catalog.metadata || []),
        ];
    }
    const mergedErrors = ValidateSubclassCatalog(merged);
    if (mergedErrors.length)
    {
        throw new Error(`Catalog merge failed: ${mergedErrors.slice(0, 8).join('; ')}`);
    }
    const writes = new Map();
    const putJson = (path, value) => writes.set(path, JSON.stringify(value, null, 2) + '\n');
    // Base content keeps card tags in tagging.csv and damage carriers in cardExposure.csv.
    for (const classId of SUBCLASS_CLASSES)
    {
        const path = `games/ashenspire/content/cards/${classId}Cards.json`, old = sourceCards.get(path);
        if (!Array.isArray(old))
        {
            throw new Error(`Missing canonical ${classId} card source`);
        }
        const additions = catalog.cards.filter(card => card.class === classId).map((
            { tags, damageSchool, exposureBuildupPerHit, ...raw },
        ) => raw);
        if (additions.length)
        {
            putJson(path, [...old.filter(card => !incoming.has(card.id)), ...additions]);
        }
    }
    const keepCsv = (path, keep, additions) =>
    {
        const text = read(path), eol = text.includes('\r\n') ? '\r\n' : '\n';
        const lines = text.split(/\r?\n/).filter(line =>
            !line || line.trimStart().startsWith('#') || keep(line.split(','))
        );
        while (lines.at(-1) === '')
        {
            lines.pop();
        }
        writes.set(path, [...lines, ...additions].join(eol) + eol);
    };
    keepCsv(
        'games/ashenspire/content/tagging.csv',
        cells => !(cells[0] === 'card' && incoming.has(cells[2])),
        catalog.cards.flatMap(card => card.tags.map(tag => `card,,${card.id},${tag}`)),
    );
    keepCsv(
        'games/ashenspire/content/cardExposure.csv',
        cells => !incoming.has(cells[0]),
        catalog.cards.filter(card => card.effects.some(effect => effect.op === 'damage')).map(
            card =>
                `${card.id},${card.damageSchool || 'physical'},${card.exposureBuildupPerHit || 0}`,
        ),
    );
    putJson(
        classesPath,
        classes.map(row => ({
            ...row,
            cardPool: [
                ...new Set([
                    ...(row.cardPool || []),
                    ...catalog.cards.filter(card => card.class === row.id).map(card => card.id),
                ]),
            ],
        })),
    );
    putJson(corePath, [...coreCards.filter(card => !incoming.has(card.id)), ...catalog.cards]);
    const variantsPath = 'games/ashenspire/packs/core/resourceVariants.json',
        variants = json(variantsPath);
    for (const card of catalog.cards)
    {
        variants[card.id] = Object.fromEntries(
            [
                ['none', false, false],
                ['sp', true, false],
                ['mp', false, true],
                ['sp,mp', true, true],
            ].map((
                [key, sp, mp],
            ) => [key, {
                cost: sp ? card.staminaCost : 0,
                staminaCost: sp ? card.staminaCost : 0,
                manaCost: mp ? card.manaCost : 0,
            }]),
        );
    }
    putJson(variantsPath, variants);
    writes.set(SUBCLASS_CATALOG_PATH, SerializeSubclassCatalog(merged));
    // Builders only write these generated trees and the profile lock; keep prior bytes exactly.
    const snapshots = new Map();
    const snapshotFile = rel =>
        snapshots.set(rel, existsSync(pathOf(rel)) ? readFileSync(pathOf(rel)) : null);
    const generatedTrees = ['src/content/generated', 'src/framework/data'];
    const filesUnder = rel =>
    {
        if (!existsSync(pathOf(rel)))
        {
            return [];
        }
        return readdirSync(pathOf(rel), { withFileTypes: true }).flatMap(entry =>
            entry.isDirectory() ? filesUnder(`${rel}/${entry.name}`) : [`${rel}/${entry.name}`]
        );
    };
    for (
        const rel of [
            ...writes.keys(),
            'games/ashenspire/game.lock.json',
            ...generatedTrees.flatMap(filesUnder),
        ]
    )
    {
        snapshotFile(rel);
    }
    const rebuilt = [];
    try
    {
        for (const [rel, text] of writes)
        {
            mkdirSync(dirname(pathOf(rel)), { recursive: true });
            writeFileSync(pathOf(rel), text, 'utf8');
        }
        if (rebuild)
        {
            for (const script of SUBCLASS_BUILD_STEPS)
            {
                const result = spawnSync(process.execPath, [
                    pathOf(script),
                    ...(script.endsWith('game-config.mjs') ? ['build'] : []),
                ], {
                    cwd: root,
                    env,
                    encoding: 'utf8',
                    windowsHide: true,
                    maxBuffer: 8 * 1024 * 1024,
                });
                if (result.status !== 0)
                {
                    throw new Error(
                        `${script} failed: ${
                            (result.stderr || result.stdout || result.error?.message || '').trim()
                                .slice(-1200)
                        }`,
                    );
                }
                rebuilt.push(script);
            }
        }
    }
    catch (error)
    {
        for (const rel of generatedTrees.flatMap(filesUnder))
        {
            if (!snapshots.has(rel))
            {
                rmSync(pathOf(rel));
            }
        }
        for (const [rel, bytes] of snapshots)
        {
            if (bytes === null)
            {
                if (existsSync(pathOf(rel)))
                {
                    rmSync(pathOf(rel));
                }
            }
            else
            {
                mkdirSync(dirname(pathOf(rel)), { recursive: true });
                writeFileSync(pathOf(rel), bytes);
            }
        }
        throw new Error(`Subclass export rolled back: ${error.message}`);
    }
    return {
        cardCount: catalog.cards.length,
        listCount: catalog.lists.length,
        paths: [...writes.keys()],
        rebuilt,
    };
}

// Studio Save: the Studio's own config, in the fixed StudioSaveFiles only.

class StudioSaveError extends Error
{
    constructor(message, statusCode = httpBadRequest)
    {
        super(message);
        this.statusCode = statusCode;
    }
}

function isoNow()
{
    return new Date().toISOString();
}

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function refuse(message)
{
    throw new StudioSaveError(`${studioSaveLabel} refused: ${message}`);
}

function requireExactKeys(
    value,
    allowedKeys,
    where,
)
{
    if (!isPlainObject(value))
    {
        refuse(`${where} must be a JSON object.`);
    }
    const extraKeys = Object.keys(value).filter((key) => !allowedKeys.includes(key));
    if (extraKeys.length)
    {
        refuse(`${where} has keys that are not allowed: ${extraKeys.join(', ')}.`);
    }
}

function requireArrayOf(
    value,
    isItem,
    message,
)
{
    if (!Array.isArray(value) || !value.every(isItem))
    {
        refuse(message);
    }
}

function requireLayerSet(value, where)
{
    if (!isPlainObject(value) || !Array.isArray(value.layers))
    {
        refuse(`${where} must be an object with a "layers" array.`);
    }
}

function checkCardsData(data)
{
    const problem = PackCardDataProblem(data);
    if (problem)
    {
        refuse(problem);
    }
}

function checkArtLayersData(data)
{
    requireLayerSet(data.cardArtLayers, 'cardArtLayers');
    requireLayerSet(data.itemArtLayers, 'itemArtLayers');
}

function checkTemplatesData(data)
{
    requireArrayOf(
        data.templates,
        isPlainObject,
        'templates must be an array of objects.',
    );
}

function checkDecksData(data)
{
    requireArrayOf(
        data.decks,
        isPlainObject,
        'decks must be an array of objects.',
    );
    if (data.classes !== undefined)
    {
        requireArrayOf(
            data.classes,
            isPlainObject,
            'classes must be an array of objects.',
        );
    }
}

function isLoadout(loadout)
{
    const hasText = isPlainObject(loadout)
        && typeof loadout.id === 'string'
        && typeof loadout.name === 'string';
    return hasText
        && Boolean(loadout.id)
        && Array.isArray(loadout.itemKeys)
        && loadout.itemKeys.every((key) => typeof key === 'string');
}

function checkLoadoutsData(data)
{
    requireArrayOf(
        data.loadouts,
        isLoadout,
        'loadouts must be an array of { id, name, itemKeys } with text item keys.',
    );
    const ids = data.loadouts.map((loadout) => loadout.id);
    if (new Set(ids).size !== ids.length)
    {
        refuse('loadouts must have unique ids.');
    }
}

function requireObjects(data, keys)
{
    for (const key of keys)
    {
        if (!isPlainObject(data[key]))
        {
            refuse(`${key} must be a JSON object.`);
        }
    }
}

function isScoringChange(change)
{
    const hasPath = isPlainObject(change) && Array.isArray(change.path) && change.path.length > 0;
    return hasPath && change.path.every((key) => typeof key === 'string');
}

function checkWeightsData(data)
{
    requireObjects(data, weightsObjectKeys);
    requireArrayOf(
        data.scoringChanges,
        isScoringChange,
        'scoringChanges must be an array of { path, value } with a non-empty key list.',
    );
    requireArrayOf(
        data.categories,
        isPlainObject,
        'categories must be an array of objects.',
    );
}

/** Checks one file's document as the Studio sent it and returns its data keys. */
function validateStudioSaveDocument(name, document)
{
    const spec = StudioSaveFiles[name];
    const allowedKeys = [
        ...StudioSaveHeaderKeys(name),
        ...spec.dataKeys,
    ];
    requireExactKeys(
        document,
        allowedKeys,
        name,
    );
    if (document.kind !== spec.kind)
    {
        refuse(`${name} must have kind "${spec.kind}".`);
    }
    if (document.formatVersion !== StudioSaveFormatVersion)
    {
        refuse(`${name} must have formatVersion ${StudioSaveFormatVersion}.`);
    }
    const optionalKeys = spec.optionalDataKeys ?? [];
    const missingKeys = spec.dataKeys
        .filter((key) => !optionalKeys.includes(key))
        .filter((key) => !(key in document));
    if (missingKeys.length)
    {
        refuse(`${name} is missing ${missingKeys.join(', ')}.`);
    }
    const data = StudioSaveData(name, document);
    studioSaveDataChecks[name](data);
    return data;
}

function studioSaveSerialize(
    name,
    data,
    savedAt,
)
{
    const document = StudioSaveDiskDocument(
        name,
        data,
        savedAt,
    );
    const json = JSON.stringify(
        document,
        null,
        jsonIndent,
    );
    return `${json}${lineEnd}`;
}

function studioSaveRevisionOf(bytesByName)
{
    const hash = createHash(hashAlgorithm);
    for (const name of Object.keys(StudioSaveFiles))
    {
        const bytes = bytesByName[name] ?? absentFileMark;
        hash.update(`${name}${lineEnd}${bytes}${lineEnd}`);
    }
    return hash.digest(hashEncoding);
}

function readStudioSaveBytes(pathOf)
{
    const bytesByName = {};
    for (const [name, spec] of Object.entries(StudioSaveFiles))
    {
        const target = pathOf(spec.path);
        bytesByName[name] = existsSync(target)
            ? readFileSync(target, textEncoding)
            : null;
    }
    return bytesByName;
}

function parseOrNull(bytes)
{
    return bytes === null
        ? null
        : JSON.parse(bytes);
}

function wireDocumentOrNull(name, bytes)
{
    const document = parseOrNull(bytes);
    return document === null
        ? null
        : StudioSaveWireDocument(name, document);
}

function restorePriorBytes(written, priorBytes)
{
    for (const write of written)
    {
        const prior = priorBytes[write.name];
        if (prior === null)
        {
            rmSync(write.target, { force: true });
        }
        else
        {
            writeFileAtomic(write.target, prior);
        }
    }
}

function validateStudioSaveRequest(body)
{
    requireExactKeys(
        body,
        studioSaveRequestKeys,
        'The request',
    );
    if (typeof body.revision !== 'string')
    {
        refuse('revision must be the revision the Studio loaded.');
    }
    requireExactKeys(
        body.files,
        Object.keys(StudioSaveFiles),
        'files',
    );
    const names = Object.keys(body.files);
    if (!names.length)
    {
        refuse('files is empty.');
    }
    const validatedEntries = names.map((name) =>
    {
        const document = body.files[name];
        return [name, validateStudioSaveDocument(name, document)];
    });
    return Object.fromEntries(validatedEntries);
}

function isUnchangedData(
    name,
    data,
    priorBytes,
)
{
    const prior = parseOrNull(priorBytes[name]);
    if (!prior)
    {
        return false;
    }
    return StableJson(StudioSaveData(name, prior)) === StableJson(data);
}

function studioFileBytes(
    name,
    data,
    plan,
)
{
    const dataUnchanged = isUnchangedData(
        name,
        data,
        plan.priorBytes,
    );
    if (dataUnchanged)
    {
        return null;
    }
    return studioSaveSerialize(
        name,
        data,
        plan.savedAt,
    );
}

function mergedPackCardsOrRefuse(prior, data)
{
    try
    {
        return MergedPackCardsText(prior, data);
    }
    catch (error)
    {
        return refuse(error.message);
    }
}

// The game's card file with the changes merged in, or null when that changes no byte.
function gameFileBytes(
    name,
    data,
    plan,
)
{
    const prior = plan.priorBytes[name];
    if (prior === null)
    {
        const path = StudioSaveFiles[name].path;
        refuse(FillTemplate(PackCardsSaveText.missingGameFile, { path }));
    }
    const merged = mergedPackCardsOrRefuse(prior, data);
    return merged === prior
        ? null
        : merged;
}

function planResourceVariantsWrite(
    mergedCardsText,
    data,
    plan,
)
{
    const target = plan.pathOf(PackResourceVariantsPath);
    if (!existsSync(target))
    {
        return null;
    }
    const prior = readFileSync(target, textEncoding);
    const merged = MergedResourceVariantsText(prior, JSON.parse(mergedCardsText), data);
    if (merged === prior)
    {
        return null;
    }
    plan.priorBytes[PackResourceVariantsWriteName] = prior;
    return {
        name: PackResourceVariantsWriteName,
        target,
        bytes: merged,
    };
}

/** Splits the sent files into the writes a Save owes and the names whose data is unchanged. */
function planStudioSaveWrites(dataByName, plan)
{
    const writes = [];
    const unchanged = [];
    for (const [name, data] of Object.entries(dataByName))
    {
        const spec = StudioSaveFiles[name];
        const bytesFor = spec.savesToGame
            ? gameFileBytes
            : studioFileBytes;
        const bytes = bytesFor(
            name,
            data,
            plan,
        );
        if (bytes === null)
        {
            unchanged.push(name);
            continue;
        }
        writes.push({
            name,
            target: plan.pathOf(spec.path),
            bytes,
        });
        if (spec.savesToGame)
        {
            const variantsWrite = planResourceVariantsWrite(
                bytes,
                data,
                plan,
            );
            if (variantsWrite)
            {
                writes.push(variantsWrite);
            }
        }
    }
    return {
        writes,
        unchanged,
    };
}

function writesGameFile(writes)
{
    return writes.some((write) => Boolean(StudioSaveFiles[write.name]?.savesToGame));
}

function defaultBuildStep(rootDir, env)
{
    return (step) =>
        RunPackCardsBuildStep(
            rootDir,
            step,
            env,
        );
}

// Rebuild what the game reads after its card file changed; the caller holds the build lock.
// A failed step puts the build outputs and every written file back.
function rebuildGame(save, env)
{
    const runStep = save.runBuildStep ?? defaultBuildStep(save.rootDir, env);
    try
    {
        return RebuildFromPackCards(save.pathOf, runStep);
    }
    catch (error)
    {
        restorePriorBytes(save.writes, save.priorBytes);
        const rolledBack = FillTemplate(PackCardsSaveText.rebuildRolledBack, {
            label: studioSaveLabel,
            message: error.message,
        });
        throw new StudioSaveError(rolledBack);
    }
}

// A card write takes the build lock before it writes, so no build reads a half-saved card file.
function writeAndRebuild(save)
{
    if (!writesGameFile(save.writes))
    {
        writeAllOrRestore(
            save.writes,
            save.priorBytes,
            save.writeFile,
        );
        return [];
    }
    const release = tryAcquire(save.rootDir, PackCardsSaveText.buildLockLabel);
    if (typeof release !== 'function')
    {
        throw new StudioSaveError(busyMessage(release.heldBy), httpConflict);
    }
    try
    {
        writeAllOrRestore(
            save.writes,
            save.priorBytes,
            save.writeFile,
        );
        return rebuildGame(save, {
            ...process.env,
            ...lockEnv(release),
        });
    }
    finally
    {
        release();
    }
}

function writeAllOrRestore(
    writes,
    priorBytes,
    writeFile,
)
{
    const written = [];
    try
    {
        for (const write of writes)
        {
            mkdirSync(dirname(write.target), { recursive: true });
            writeFile(write.target, write.bytes);
            written.push(write);
        }
    }
    catch (error)
    {
        restorePriorBytes(written, priorBytes);
        throw new StudioSaveError(
            `${studioSaveLabel} failed and was rolled back: ${error.message}`,
        );
    }
}

/** The saved Studio files: { revision, paths, files: { name: document or null } }. */
export function ReadStudioSave(rootDir)
{
    const pathOf = guardedRepoPath(rootDir, studioSaveLabel);
    const bytesByName = readStudioSaveBytes(pathOf);
    const files = {};
    const paths = {};
    for (const [name, spec] of Object.entries(StudioSaveFiles))
    {
        paths[name] = spec.path;
        files[name] = spec.savesToGame
            ? null
            : wireDocumentOrNull(name, bytesByName[name]);
    }
    return {
        revision: studioSaveRevisionOf(bytesByName),
        paths,
        files,
    };
}

// Writes the files a Studio Save sent, all or none, keeping the bytes of unchanged data.
// Card changes go into the game's card file, then the game is rebuilt.
// `writeFile`, `now` and `runBuildStep(step)` are test seams; the endpoint passes only the body.
export function SaveStudioSave(
    rootDir,
    body,
    {
        writeFile = writeFileAtomic,
        now = isoNow,
        runBuildStep = null,
    } = {},
)
{
    const dataByName = validateStudioSaveRequest(body);
    const pathOf = guardedRepoPath(rootDir, studioSaveLabel);
    const priorBytes = readStudioSaveBytes(pathOf);
    if (studioSaveRevisionOf(priorBytes) !== body.revision)
    {
        throw new StudioSaveError(StudioSaveStaleMessage, httpConflict);
    }
    const savedAt = now();
    const { writes, unchanged } = planStudioSaveWrites(dataByName, {
        priorBytes,
        pathOf,
        savedAt,
    });
    const rebuilt = writeAndRebuild({
        rootDir,
        writes,
        priorBytes,
        pathOf,
        writeFile,
        runBuildStep,
    });
    const current = ReadStudioSave(rootDir);
    return {
        revision: current.revision,
        paths: current.paths,
        savedAt: writes.length
            ? savedAt
            : null,
        written: writes
            .filter((write) => write.name in StudioSaveFiles)
            .map((write) => write.name),
        unchanged,
        rebuilt,
    };
}
